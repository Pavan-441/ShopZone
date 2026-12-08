package com.shopzone.controller;

import java.util.List;
import java.util.Map;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.PathVariable;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.PutMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestHeader;
import org.springframework.web.bind.annotation.RestController;

import com.shopzone.exception.AccessDeniedException;
import com.shopzone.exception.BadRequestException;
import com.shopzone.exception.ResourceNotFoundException;
import com.shopzone.dto.AddressDTO;
import com.shopzone.model.Address;
import com.shopzone.service.AddressService;

import jakarta.validation.Valid;

@RestController
public class AddressController {

    @Autowired
    private AddressService addressService;

    @GetMapping("/users/{userId}/addresses")
    public List<Address> list(
            @PathVariable Long userId,
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole) {
        return addressService.list(userId, callerUserId, callerRole);
    }

    @PostMapping("/users/{userId}/addresses")
    public ResponseEntity<Address> create(
            @PathVariable Long userId,
            @RequestBody @Valid AddressDTO dto,
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole) {
        return ResponseEntity.status(HttpStatus.CREATED).body(addressService.create(userId, dto, callerUserId, callerRole));
    }

    @PutMapping("/addresses/{addressId}")
    public Address update(
            @PathVariable Long addressId,
            @RequestBody @Valid AddressDTO dto,
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole) {
        return addressService.update(addressId, dto, callerUserId, callerRole);
    }

    @PutMapping("/addresses/{addressId}/default")
    public Address setDefault(
            @PathVariable Long addressId,
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole) {
        return addressService.setDefault(addressId, callerUserId, callerRole);
    }

    @DeleteMapping("/addresses/{addressId}")
    public ResponseEntity<Void> delete(
            @PathVariable Long addressId,
            @RequestHeader(value = "X-User-Id", required = false) Long callerUserId,
            @RequestHeader(value = "X-User-Role", required = false) String callerRole) {
        addressService.delete(addressId, callerUserId, callerRole);
        return ResponseEntity.noContent().build();
    }

    @ExceptionHandler(BadRequestException.class)
    public ResponseEntity<Map<String, String>> badRequest(BadRequestException ex) {
        return ResponseEntity.badRequest().body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<Map<String, String>> notFound(ResourceNotFoundException ex) {
        return ResponseEntity.status(HttpStatus.NOT_FOUND).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<Map<String, String>> forbidden(AccessDeniedException ex) {
        return ResponseEntity.status(HttpStatus.FORBIDDEN).body(Map.of("message", ex.getMessage()));
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<Map<String, String>> invalid(MethodArgumentNotValidException ex) {
        String message = ex.getBindingResult().getFieldErrors().stream()
                .map(e -> e.getDefaultMessage())
                .findFirst()
                .orElse("Invalid address");
        return ResponseEntity.badRequest().body(Map.of("message", message));
    }
}
