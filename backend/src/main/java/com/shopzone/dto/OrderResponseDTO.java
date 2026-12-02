package com.shopzone.dto;

import java.time.LocalDateTime;
import java.util.List;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class OrderResponseDTO {

    private Long id;
    private Long userId;
    private String userName;
    private String userEmail;
    private LocalDateTime orderDate;
    private Double totalAmount;
    private String orderStatus;
    private String shippingAddress;
    private String contactPhone;
    private String paymentMethod;
    private String paymentStatus;
    private String paymentId;
    private String razorpayOrderId;
    private List<OrderItemResponseDTO> orderItems;
}
