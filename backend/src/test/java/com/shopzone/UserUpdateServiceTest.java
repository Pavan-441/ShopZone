package com.shopzone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.security.crypto.password.PasswordEncoder;

import com.shopzone.dto.UserUpdateDTO;
import com.shopzone.model.User;
import com.shopzone.repository.UserRepository;
import com.shopzone.service.ShopZoneService;

@ExtendWith(MockitoExtension.class)
class UserUpdateServiceTest {

    @Mock
    private UserRepository userRepository;

    @Mock
    private PasswordEncoder passwordEncoder;

    @InjectMocks
    private ShopZoneService service;

    private User existing() {
        User u = new User();
        u.setId(5L);
        u.setName("Old Name");
        u.setEmail("old@example.com");
        u.setPassword("hashed-old");
        return u;
    }

    private UserUpdateDTO dto(String name, String email, String password) {
        UserUpdateDTO dto = new UserUpdateDTO();
        dto.setName(name);
        dto.setEmail(email);
        dto.setPassword(password);
        return dto;
    }

    @Test
    void updatesNameAndEmailWithoutTouchingPassword() {
        User user = existing();
        when(userRepository.findById(5L)).thenReturn(Optional.of(user));
        when(userRepository.findByEmail("new@example.com")).thenReturn(Optional.empty());

        String result = service.updateUserById(5L, dto(" New Name ", "new@example.com", null));

        assertEquals("Updated successfully", result);
        assertEquals("New Name", user.getName());
        assertEquals("new@example.com", user.getEmail());
        assertEquals("hashed-old", user.getPassword());
        verify(passwordEncoder, never()).encode(any());
        verify(userRepository).save(user);
    }

    @Test
    void encodesNewPasswordWhenProvided() {
        User user = existing();
        when(userRepository.findById(5L)).thenReturn(Optional.of(user));
        when(userRepository.findByEmail("old@example.com")).thenReturn(Optional.of(user));
        when(passwordEncoder.encode("secret123")).thenReturn("hashed-new");

        String result = service.updateUserById(5L, dto("Old Name", "old@example.com", "secret123"));

        assertEquals("Updated successfully", result);
        assertEquals("hashed-new", user.getPassword());
    }

    @Test
    void rejectsEmailOwnedByAnotherUser() {
        User user = existing();
        User other = existing();
        other.setId(9L);
        other.setEmail("taken@example.com");
        when(userRepository.findById(5L)).thenReturn(Optional.of(user));
        when(userRepository.findByEmail("taken@example.com")).thenReturn(Optional.of(other));

        String result = service.updateUserById(5L, dto("Old Name", "taken@example.com", null));

        assertEquals("Email already in use by another account", result);
        assertEquals("old@example.com", user.getEmail());
        verify(userRepository, never()).save(any());
    }

    @Test
    void reportsMissingUser() {
        when(userRepository.findById(42L)).thenReturn(Optional.empty());

        assertEquals("User with ID 42 not found", service.updateUserById(42L, dto("Some Name", "x@example.com", null)));
    }
}
