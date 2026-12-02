package com.shopzone.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class PaymentOrderDTO {

    private Long userId;
    private Object amount;
    private Long amountInSubunits;
    private String currency;
    private String gateway;
    private String razorpayOrderId;
    private String keyId;

    public Double getAmountAsDouble() {
        if (amount == null) {
            return 0.0;
        }
        if (amount instanceof Number) {
            return ((Number) amount).doubleValue();
        }
        try {
            return Double.parseDouble(amount.toString());
        } catch (NumberFormatException e) {
            return 0.0;
        }
    }
}
