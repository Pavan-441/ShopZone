package com.example.ShopZone.service;

import com.example.dto.PaymentOrderDTO;
import com.example.dto.PaymentVerificationDTO;

public interface PaymentGatewayService {

    PaymentOrderDTO createPaymentOrder(Long userId, Double amount, String currency);

    boolean verifyPayment(PaymentVerificationDTO verificationDTO);
}
