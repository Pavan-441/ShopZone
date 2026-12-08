package com.shopzone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.shopzone.exception.AccessDeniedException;
import com.shopzone.exception.BadRequestException;
import com.shopzone.exception.ResourceNotFoundException;
import com.shopzone.model.Order;
import com.shopzone.model.User;
import com.shopzone.repository.OrderRepository;
import com.shopzone.service.OrderService;

@ExtendWith(MockitoExtension.class)
class OrderCancelServiceTest {

    @Mock
    private OrderRepository orderRepository;

    @InjectMocks
    private OrderService orderService;

    private Order order;

    @BeforeEach
    void setUp() {
        User owner = new User();
        owner.setId(1L);
        order = new Order();
        order.setId(50L);
        order.setUser(owner);
        order.setOrderStatus("PENDING");
        order.setPaymentMethod("COD");
        order.setPaymentStatus("PENDING");
    }

    private void found() {
        when(orderRepository.findById(50L)).thenReturn(Optional.of(order));
    }

    @Test
    void ownerCancelsCodOrderWithReason() {
        found();
        when(orderRepository.save(any(Order.class))).thenAnswer(i -> i.getArgument(0));

        Order result = orderService.cancelOrder(50L, 1L, "CUSTOMER", "  Ordered by mistake  ");

        assertEquals("CANCELLED", result.getOrderStatus());
        assertEquals("Ordered by mistake", result.getCancellationReason());
        assertEquals("PENDING", result.getPaymentStatus());
        assertNotNull(result.getCancelledAt());
    }

    @Test
    void paidOrderMovesToRefundPending() {
        order.setOrderStatus("PROCESSING");
        order.setPaymentMethod("RAZORPAY");
        order.setPaymentStatus("PAID");
        found();
        when(orderRepository.save(any(Order.class))).thenAnswer(i -> i.getArgument(0));

        Order result = orderService.cancelOrder(50L, 1L, null, null);

        assertEquals("REFUND_PENDING", result.getPaymentStatus());
        assertEquals("Cancelled by customer", result.getCancellationReason());
    }

    @Test
    void shippedOrderCannotBeCancelled() {
        order.setOrderStatus("SHIPPED");
        found();

        BadRequestException ex = assertThrows(BadRequestException.class, () -> orderService.cancelOrder(50L, 1L, null, "x"));
        assertEquals("This order has already shipped and can no longer be cancelled", ex.getMessage());
        verify(orderRepository, never()).save(any());
    }

    @Test
    void alreadyCancelledOrderIsRejected() {
        order.setOrderStatus("CANCELLED");
        found();

        assertThrows(BadRequestException.class, () -> orderService.cancelOrder(50L, 1L, null, null));
    }

    @Test
    void anotherCustomerCannotCancel() {
        found();

        assertThrows(AccessDeniedException.class, () -> orderService.cancelOrder(50L, 2L, "CUSTOMER", null));
        assertThrows(AccessDeniedException.class, () -> orderService.cancelOrder(50L, null, null, null));
        verify(orderRepository, never()).save(any());
    }

    @Test
    void missingOrderIsNotFound() {
        when(orderRepository.findById(99L)).thenReturn(Optional.empty());

        assertThrows(ResourceNotFoundException.class, () -> orderService.cancelOrder(99L, 1L, null, null));
    }

    @Test
    void adminStatusChangeToCancelledAlsoRecordsRefund() {
        order.setOrderStatus("PROCESSING");
        order.setPaymentStatus("PAID");
        found();
        when(orderRepository.save(any(Order.class))).thenAnswer(i -> i.getArgument(0));

        Order result = orderService.updateOrderStatus(50L, "CANCELLED", "ADMIN");

        assertEquals("CANCELLED", result.getOrderStatus());
        assertEquals("REFUND_PENDING", result.getPaymentStatus());
        assertEquals("Cancelled by the store", result.getCancellationReason());
        assertNotNull(result.getCancelledAt());
    }

    @Test
    void deliveredAndCancelledOrdersCannotBeChangedByAdmin() {
        found();

        order.setOrderStatus("DELIVERED");
        BadRequestException delivered = assertThrows(BadRequestException.class,
                () -> orderService.updateOrderStatus(50L, "PROCESSING", "ADMIN"));
        assertEquals("Order #50 is already delivered and can no longer be changed", delivered.getMessage());

        order.setOrderStatus("CANCELLED");
        assertThrows(BadRequestException.class, () -> orderService.updateOrderStatus(50L, "PENDING", "ADMIN"));
        verify(orderRepository, never()).save(any());
    }
}
