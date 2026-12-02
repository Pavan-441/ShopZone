package com.example.ShopZone.model;

public enum PaymentStatus {
    PENDING,
    PAID,
    FAILED;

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
