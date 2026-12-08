package com.shopzone;

import static org.junit.jupiter.api.Assertions.assertFalse;
import static org.junit.jupiter.api.Assertions.assertThrows;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.List;
import java.util.Optional;

import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.shopzone.dto.AddressDTO;
import com.shopzone.exception.AccessDeniedException;
import com.shopzone.exception.BadRequestException;
import com.shopzone.model.Address;
import com.shopzone.model.User;
import com.shopzone.repository.AddressRepository;
import com.shopzone.repository.UserRepository;
import com.shopzone.service.AddressService;

@ExtendWith(MockitoExtension.class)
class AddressServiceTest {

    @Mock
    private AddressRepository addressRepository;

    @Mock
    private UserRepository userRepository;

    @InjectMocks
    private AddressService addressService;

    private User user;

    @BeforeEach
    void setUp() {
        user = new User();
        user.setId(1L);
    }

    private AddressDTO dto(boolean makeDefault) {
        AddressDTO dto = new AddressDTO();
        dto.setFullName(" Asha Rao ");
        dto.setPhone("9876543210");
        dto.setStreet("42 Test Lane");
        dto.setCity("Hyderabad");
        dto.setState("Telangana");
        dto.setPinCode("500081");
        dto.setMakeDefault(makeDefault);
        return dto;
    }

    private Address saved(long id, boolean isDefault) {
        Address a = new Address();
        a.setId(id);
        a.setUser(user);
        a.setDefaultAddress(isDefault);
        return a;
    }

    @Test
    void firstAddressBecomesDefault() {
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(addressRepository.countByUserId(1L)).thenReturn(0L);
        when(addressRepository.findByUserIdOrderByDefaultAddressDescIdAsc(1L)).thenReturn(List.of());
        when(addressRepository.save(any(Address.class))).thenAnswer(i -> i.getArgument(0));

        Address result = addressService.create(1L, dto(false), 1L, null);

        assertTrue(result.isDefaultAddress());
        assertTrue("Asha Rao".equals(result.getFullName()));
    }

    @Test
    void newDefaultClearsThePreviousOne() {
        Address old = saved(5L, true);
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(addressRepository.countByUserId(1L)).thenReturn(1L);
        when(addressRepository.findByUserIdOrderByDefaultAddressDescIdAsc(1L)).thenReturn(List.of(old));
        when(addressRepository.save(any(Address.class))).thenAnswer(i -> i.getArgument(0));

        Address result = addressService.create(1L, dto(true), 1L, null);

        assertTrue(result.isDefaultAddress());
        assertFalse(old.isDefaultAddress());
    }

    @Test
    void secondAddressIsNotDefaultUnlessAsked() {
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(addressRepository.countByUserId(1L)).thenReturn(1L);
        when(addressRepository.save(any(Address.class))).thenAnswer(i -> i.getArgument(0));

        assertFalse(addressService.create(1L, dto(false), 1L, null).isDefaultAddress());
    }

    @Test
    void enforcesTheAddressLimit() {
        when(userRepository.findById(1L)).thenReturn(Optional.of(user));
        when(addressRepository.countByUserId(1L)).thenReturn(10L);

        assertThrows(BadRequestException.class, () -> addressService.create(1L, dto(false), 1L, null));
        verify(addressRepository, never()).save(any());
    }

    @Test
    void deletingTheDefaultPromotesAnother() {
        Address def = saved(5L, true);
        Address other = saved(6L, false);
        when(addressRepository.findById(5L)).thenReturn(Optional.of(def));
        when(addressRepository.findByUserIdOrderByDefaultAddressDescIdAsc(1L)).thenReturn(List.of(other));

        addressService.delete(5L, 1L, null);

        verify(addressRepository).delete(def);
        assertTrue(other.isDefaultAddress());
    }

    @Test
    void otherUsersCannotSeeOrChangeAddresses() {
        when(addressRepository.findById(5L)).thenReturn(Optional.of(saved(5L, true)));

        assertThrows(AccessDeniedException.class, () -> addressService.list(1L, 2L, "CUSTOMER"));
        assertThrows(AccessDeniedException.class, () -> addressService.list(1L, null, null));
        assertThrows(AccessDeniedException.class, () -> addressService.delete(5L, 2L, null));
        verify(addressRepository, never()).delete(any());
    }
}
