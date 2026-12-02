package com.shopzone.dto;

import lombok.AllArgsConstructor;
import lombok.Data;
import lombok.NoArgsConstructor;

@Data
@AllArgsConstructor
@NoArgsConstructor
public class UserResponseDTO {
    private Long id;
    private Long userId;
    private String name;
    private String email;
    private String role;
    private Long cartId;
    private String message;

    public UserResponseDTO(Long id, String name, String email, String role, Long cartId, String message) {
        this.id = id;
        this.userId = id;
        this.name = name;
        this.email = email;
        this.role = role;
        this.cartId = cartId;
        this.message = message;
    }

    public Long getId() {
        return id;
    }

    public void setId(Long id) {
        this.id = id;
        this.userId = id;
    }

    public Long getUserId() {
        return userId != null ? userId : id;
    }

    public void setUserId(Long userId) {
        this.userId = userId;
        if (this.id == null) {
            this.id = userId;
        }
    }

    public String getName() {
        return name;
    }

    public void setName(String name) {
        this.name = name;
    }

    public String getEmail() {
        return email;
    }

    public void setEmail(String email) {
        this.email = email;
    }

    public String getRole() {
        return role;
    }

    public void setRole(String role) {
        this.role = role;
    }

    public Long getCartId() {
        return cartId;
    }

    public void setCartId(Long cartId) {
        this.cartId = cartId;
    }

    public String getMessage() {
        return message;
    }

    public void setMessage(String message) {
        this.message = message;
    }
}
