package com.shopzone.service;

import com.shopzone.dto.PaymentOrderDTO;
import com.shopzone.dto.PaymentVerificationDTO;

public interface PaymentGatewayService {

    PaymentOrderDTO createPaymentOrder(Long userId, Double amount, String currency);

    boolean verifyPayment(PaymentVerificationDTO verificationDTO);
}
