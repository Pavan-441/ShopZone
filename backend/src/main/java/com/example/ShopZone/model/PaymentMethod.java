package com.example.ShopZone.model;

public enum PaymentMethod {
    COD,
    RAZORPAY,
    STRIPE;

    public static boolean isGateway(String method) {
        if (method == null) {
            return false;
        }
        String m = method.trim().toUpperCase();
        return m.equals("RAZORPAY") || m.equals("STRIPE") || m.equals("PAYMENT_GATEWAY") || m.equals("GATEWAY");
    }

    public static boolean isCOD(String method) {
        if (method == null) {
            return true; // Default fallback is COD
        }
        String m = method.trim().toUpperCase();
        return m.equals("COD") || m.equals("CASH_ON_DELIVERY");
    }
}
