package com.example.ShopZone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;

import java.lang.reflect.Field;
import java.nio.charset.StandardCharsets;

import javax.crypto.Mac;
import javax.crypto.spec.SecretKeySpec;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;

import com.example.ShopZone.service.RazorpayPaymentService;
import com.example.dto.PaymentOrderDTO;
import com.example.dto.PaymentVerificationDTO;

public class RazorpayPaymentServiceTest {

    private RazorpayPaymentService paymentService;
    private final String secretKey = "test_secret_key_12345";

    @BeforeEach
    void setUp() throws Exception {
        paymentService = new RazorpayPaymentService();

        Field keyIdField = RazorpayPaymentService.class.getDeclaredField("keyId");
        keyIdField.setAccessible(true);
        keyIdField.set(paymentService, "rzp_test_123");

        Field keySecretField = RazorpayPaymentService.class.getDeclaredField("keySecret");
        keySecretField.setAccessible(true);
        keySecretField.set(paymentService, secretKey);

        Field currencyField = RazorpayPaymentService.class.getDeclaredField("defaultCurrency");
        currencyField.setAccessible(true);
        currencyField.set(paymentService, "INR");
    }

    @Test
    void testCreatePaymentOrder() {
        PaymentOrderDTO order = paymentService.createPaymentOrder(1L, 27.0, "INR");
        assertNotNull(order);
        assertEquals("RAZORPAY", order.getGateway());
        assertEquals("rzp_test_123", order.getKeyId());
        assertEquals(2700L, order.getAmount());
        assertEquals(2700L, order.getAmountInSubunits());
        assertEquals("INR", order.getCurrency());
        assertTrue(order.getRazorpayOrderId().startsWith("order_test_sim_"));
    }

    @Test
    void testVerifyPayment_SandboxSuccessToken() {
        PaymentVerificationDTO dto = new PaymentVerificationDTO("order_123", "pay_test_success_999", "any_sig");
        assertTrue(paymentService.verifyPayment(dto));
    }

    @Test
    void testVerifyPayment_SandboxFailToken() {
        PaymentVerificationDTO dto = new PaymentVerificationDTO("order_123", "pay_test_fail_999", "any_sig");
        assertFalse(paymentService.verifyPayment(dto));
    }

    @Test
    void testVerifyPayment_SimulatedSignature() {
        PaymentVerificationDTO dto = new PaymentVerificationDTO("order_123", "pay_live_real", "simulated_valid_signature_1001");
        assertTrue(paymentService.verifyPayment(dto));
    }

    @Test
    void testVerifyPayment_GenuineHmacSuccess() throws Exception {
        String orderId = "order_live_999";
        String paymentId = "pay_live_999";
        String data = orderId + "|" + paymentId;

        Mac sha256_HMAC = Mac.getInstance("HmacSHA256");
        SecretKeySpec secret_key = new SecretKeySpec(secretKey.getBytes(StandardCharsets.UTF_8), "HmacSHA256");
        sha256_HMAC.init(secret_key);
        byte[] hash = sha256_HMAC.doFinal(data.getBytes(StandardCharsets.UTF_8));

        StringBuilder hexString = new StringBuilder();
        for (byte b : hash) {
            String hex = Integer.toHexString(0xff & b);
            if (hex.length() == 1) {
                hexString.append('0');
            }
            hexString.append(hex);
        }
        String validSig = hexString.toString();

        PaymentVerificationDTO dto = new PaymentVerificationDTO(orderId, paymentId, validSig);
        assertTrue(paymentService.verifyPayment(dto));
    }

    @Test
    void testVerifyPayment_InvalidHmacSignature() {
        PaymentVerificationDTO dto = new PaymentVerificationDTO("order_live_999", "pay_live_999", "bad_signature");
        assertFalse(paymentService.verifyPayment(dto));
    }

    @Test
    void testVerifyPayment_NullDTO() {
        assertFalse(paymentService.verifyPayment(null));
    }
}
