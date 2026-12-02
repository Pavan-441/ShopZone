package com.shopzone;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import java.util.Optional;

import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.InjectMocks;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import com.shopzone.dto.ProductDTO;
import com.shopzone.model.Product;
import com.shopzone.repository.ProductRepository;
import com.shopzone.service.ShopZoneService;

@ExtendWith(MockitoExtension.class)
class ProductUpdateServiceTest {

    @Mock
    private ProductRepository productRepository;

    @InjectMocks
    private ShopZoneService service;

    @Test
    void updatesAllEditableFields() {
        Product product = new Product();
        product.setId(3L);
        product.setName("Old");
        product.setPrice(10.0);
        when(productRepository.findById(3L)).thenReturn(Optional.of(product));

        ProductDTO dto = new ProductDTO();
        dto.setName("New name");
        dto.setDescription("New description");
        dto.setPrice(15.5);
        dto.setImageUrl("https://example.com/p.jpg");
        dto.setCategory("Snacks");

        assertEquals("Updated Successfully", service.updateProductById(3L, dto));
        assertEquals("New name", product.getName());
        assertEquals("New description", product.getDescription());
        assertEquals(15.5, product.getPrice());
        assertEquals("https://example.com/p.jpg", product.getImageUrl());
        assertEquals("Snacks", product.getCategory());
        verify(productRepository).save(product);
    }

    @Test
    void reportsMissingProduct() {
        when(productRepository.findById(99L)).thenReturn(Optional.empty());

        assertEquals("Product with ID 99 is not found.", service.updateProductById(99L, new ProductDTO()));
    }
}
