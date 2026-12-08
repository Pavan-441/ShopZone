package com.shopzone.service;

import java.util.List;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import com.shopzone.exception.AccessDeniedException;
import com.shopzone.exception.BadRequestException;
import com.shopzone.exception.ResourceNotFoundException;
import com.shopzone.dto.AddressDTO;
import com.shopzone.model.Address;
import com.shopzone.model.User;
import com.shopzone.repository.AddressRepository;
import com.shopzone.repository.UserRepository;

@Service
@Transactional
public class AddressService {

    static final int MAX_ADDRESSES = 10;

    @Autowired
    private AddressRepository addressRepository;

    @Autowired
    private UserRepository userRepository;

    @Transactional(readOnly = true)
    public List<Address> list(Long userId, Long callerUserId, String callerRole) {
        checkAccess(userId, callerUserId, callerRole);
        return addressRepository.findByUserIdOrderByDefaultAddressDescIdAsc(userId);
    }

    public Address create(Long userId, AddressDTO dto, Long callerUserId, String callerRole) {
        checkAccess(userId, callerUserId, callerRole);
        User user = userRepository.findById(userId)
                .orElseThrow(() -> new ResourceNotFoundException("User not found with id: " + userId));
        long existing = addressRepository.countByUserId(userId);
        if (existing >= MAX_ADDRESSES) {
            throw new BadRequestException("You can save up to " + MAX_ADDRESSES + " addresses");
        }

        Address address = new Address();
        address.setUser(user);
        apply(address, dto);
        // The first address is always the default.
        boolean makeDefault = existing == 0 || dto.isMakeDefault();
        if (makeDefault) {
            clearDefault(userId);
        }
        address.setDefaultAddress(makeDefault);
        return addressRepository.save(address);
    }

    public Address update(Long addressId, AddressDTO dto, Long callerUserId, String callerRole) {
        Address address = findOwned(addressId, callerUserId, callerRole);
        apply(address, dto);
        if (dto.isMakeDefault() && !address.isDefaultAddress()) {
            clearDefault(address.getUser().getId());
            address.setDefaultAddress(true);
        }
        return addressRepository.save(address);
    }

    public Address setDefault(Long addressId, Long callerUserId, String callerRole) {
        Address address = findOwned(addressId, callerUserId, callerRole);
        if (!address.isDefaultAddress()) {
            clearDefault(address.getUser().getId());
            address.setDefaultAddress(true);
        }
        return addressRepository.save(address);
    }

    public void delete(Long addressId, Long callerUserId, String callerRole) {
        Address address = findOwned(addressId, callerUserId, callerRole);
        Long userId = address.getUser().getId();
        boolean wasDefault = address.isDefaultAddress();
        addressRepository.delete(address);
        if (wasDefault) {
            addressRepository.findByUserIdOrderByDefaultAddressDescIdAsc(userId).stream()
                    .filter(a -> !a.getId().equals(addressId))
                    .findFirst()
                    .ifPresent(next -> {
                        next.setDefaultAddress(true);
                        addressRepository.save(next);
                    });
        }
    }

    private Address findOwned(Long addressId, Long callerUserId, String callerRole) {
        Address address = addressRepository.findById(addressId)
                .orElseThrow(() -> new ResourceNotFoundException("Address not found with id: " + addressId));
        checkAccess(address.getUser().getId(), callerUserId, callerRole);
        return address;
    }

    private void clearDefault(Long userId) {
        for (Address a : addressRepository.findByUserIdOrderByDefaultAddressDescIdAsc(userId)) {
            if (a.isDefaultAddress()) {
                a.setDefaultAddress(false);
                addressRepository.save(a);
            }
        }
    }

    private void apply(Address address, AddressDTO dto) {
        address.setFullName(dto.getFullName().trim());
        address.setPhone(dto.getPhone().trim());
        address.setStreet(dto.getStreet().trim());
        address.setCity(dto.getCity().trim());
        address.setState(dto.getState().trim());
        address.setPinCode(dto.getPinCode().trim());
    }

    private void checkAccess(Long ownerId, Long callerUserId, String callerRole) {
        boolean isAdmin = callerRole != null && callerRole.equalsIgnoreCase("ADMIN");
        if (!isAdmin && (callerUserId == null || !callerUserId.equals(ownerId))) {
            throw new AccessDeniedException("Access denied: You can only manage your own addresses");
        }
    }
}
