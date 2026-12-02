package com.example.ShopZone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.junit.jupiter.api.Assertions.assertTrue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Arrays;
import java.util.List;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.example.ShopZone.model.Contact;
import com.example.ShopZone.repository.ContactRepository;
import com.example.ShopZone.service.ShopZoneService;
import com.example.dto.ContactDTO;

@ExtendWith(MockitoExtension.class)
public class ContactServiceTest {

    @Mock
    private ContactRepository contactRepository;

    @InjectMocks
    private ShopZoneService shopZoneService;

    @Test
    void testSaveContact_Success() {
        ContactDTO dto = new ContactDTO();
        dto.setName("John Doe");
        dto.setEmail("john@example.com");
        dto.setSubject("Product Inquiry");
        dto.setMessage("Is this product available?");

        Contact savedContact = new Contact();
        savedContact.setId(1L);
        savedContact.setName(dto.getName());
        savedContact.setEmail(dto.getEmail());
        savedContact.setSubject(dto.getSubject());
        savedContact.setMessage(dto.getMessage());

        when(contactRepository.save(any(Contact.class))).thenReturn(savedContact);

        String result = shopZoneService.saveContact(dto);

        assertEquals("Message sent successfully", result);
        verify(contactRepository).save(any(Contact.class));
    }

    @Test
    void testSaveContact_Exception() {
        ContactDTO dto = new ContactDTO();
        dto.setName("John Doe");
        dto.setEmail("john@example.com");
        dto.setSubject("Product Inquiry");
        dto.setMessage("Is this product available?");

        when(contactRepository.save(any(Contact.class))).thenThrow(new RuntimeException("DB error"));

        String result = shopZoneService.saveContact(dto);

        assertTrue(result.startsWith("Failed to send message:"));
    }

    @Test
    void testSaveContact_NullDTO() {
        String result = shopZoneService.saveContact(null);
        assertTrue(result.startsWith("Failed to send message:"));
    }

    @Test
    void testGetAllContacts() {
        Contact c1 = new Contact();
        c1.setId(1L);
        c1.setName("Alice");

        Contact c2 = new Contact();
        c2.setId(2L);
        c2.setName("Bob");

        when(contactRepository.findAll()).thenReturn(Arrays.asList(c1, c2));

        List<Contact> contacts = shopZoneService.getAllContacts();

        assertNotNull(contacts);
        assertEquals(2, contacts.size());
        assertEquals("Alice", contacts.get(0).getName());
    }
}
