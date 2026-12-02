package com.example.ShopZone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.when;

import java.util.Arrays;
import java.util.List;
import java.util.Map;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;

import com.example.ShopZone.controller.ShopZoneController;
import com.example.ShopZone.model.Contact;
import com.example.ShopZone.service.ShopZoneService;
import com.example.dto.ContactDTO;

@ExtendWith(MockitoExtension.class)
public class ContactControllerTest {

    @Mock
    private ShopZoneService shopZoneService;

    @InjectMocks
    private ShopZoneController shopZoneController;

    @Test
    void testSubmitContact_Success() {
        ContactDTO dto = new ContactDTO();
        dto.setName("Jane");
        dto.setEmail("jane@example.com");
        dto.setSubject("Question");
        dto.setMessage("Help needed");

        when(shopZoneService.saveContact(any(ContactDTO.class))).thenReturn("Message sent successfully");

        ResponseEntity<?> response = shopZoneController.submitContact(dto);

        assertEquals(HttpStatus.OK, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrueMapContainsMessage(response.getBody(), "Message sent successfully");
    }

    @Test
    void testSubmitContact_Failure() {
        ContactDTO dto = new ContactDTO();
        dto.setName("Jane");
        dto.setEmail("jane@example.com");
        dto.setSubject("Question");
        dto.setMessage("Help needed");

        when(shopZoneService.saveContact(any(ContactDTO.class))).thenReturn("Failed to send message: DB error");

        ResponseEntity<?> response = shopZoneController.submitContact(dto);

        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrueMapContainsMessage(response.getBody(), "Failed to send message: DB error");
    }

    @Test
    void testSubmitContact_UnexpectedException() {
        ContactDTO dto = new ContactDTO();
        when(shopZoneService.saveContact(any(ContactDTO.class))).thenThrow(new RuntimeException("Crash"));

        ResponseEntity<?> response = shopZoneController.submitContact(dto);

        assertEquals(HttpStatus.INTERNAL_SERVER_ERROR, response.getStatusCode());
        assertNotNull(response.getBody());
        assertTrueMapContainsMessage(response.getBody(), "Error sending message: Crash");
    }

    @Test
    void testGetAllContacts() {
        Contact c = new Contact();
        c.setId(1L);
        c.setName("Jane");

        when(shopZoneService.getAllContacts()).thenReturn(Arrays.asList(c));

        List<Contact> result = shopZoneController.getAllContacts();

        assertEquals(1, result.size());
        assertEquals("Jane", result.get(0).getName());
    }

    @SuppressWarnings("unchecked")
    private void assertTrueMapContainsMessage(Object body, String expectedMessage) {
        assertTrue(body instanceof Map);
        Map<String, Object> map = (Map<String, Object>) body;
        assertEquals(expectedMessage, map.get("message"));
    }

    private void assertTrue(boolean condition) {
        org.junit.jupiter.api.Assertions.assertTrue(condition);
    }
}
