package com.shopzone.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.NotNull;
import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class OrderRequestDTO {

    @NotNull(message = "User ID is required")
    private Long userId;

    @NotBlank(message = "Shipping address is required")
    private String shippingAddress;

    @NotBlank(message = "Contact phone is required")
    private String contactPhone;

    @NotBlank(message = "Payment method is required")
    private String paymentMethod; // COD, RAZORPAY, PAYMENT_GATEWAY

    private String paymentStatus;

    private String paymentId;

    private String razorpayOrderId;

    private String razorpaySignature;

    private PaymentDetailsDTO paymentDetails;

    @Data
    @AllArgsConstructor
    @NoArgsConstructor
    public static class PaymentDetailsDTO {
        private String gateway;
        private String razorpayOrderId;
        private String razorpayPaymentId;
        private String razorpaySignature;
    }

    public String getEffectivePaymentId() {
        if (paymentDetails != null && paymentDetails.getRazorpayPaymentId() != null && !paymentDetails.getRazorpayPaymentId().isBlank()) {
            return paymentDetails.getRazorpayPaymentId();
        }
        return paymentId;
    }

    public String getEffectiveRazorpayOrderId() {
        if (paymentDetails != null && paymentDetails.getRazorpayOrderId() != null && !paymentDetails.getRazorpayOrderId().isBlank()) {
            return paymentDetails.getRazorpayOrderId();
        }
        return razorpayOrderId;
    }

    public String getEffectiveRazorpaySignature() {
        if (paymentDetails != null && paymentDetails.getRazorpaySignature() != null && !paymentDetails.getRazorpaySignature().isBlank()) {
            return paymentDetails.getRazorpaySignature();
        }
        return razorpaySignature;
    }
}
