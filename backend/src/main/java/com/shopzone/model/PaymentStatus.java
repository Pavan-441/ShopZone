package com.shopzone.model;

public enum PaymentStatus {
    PENDING,
    PAID,
    FAILED,
    REFUND_PENDING;

    public static boolean isValid(String status) {
        if (status == null) {
            return false;
        }
        for (PaymentStatus s : values()) {
            if (s.name().equalsIgnoreCase(status.trim())) {
                return true;
            }
        }
        return false;
    }
}
