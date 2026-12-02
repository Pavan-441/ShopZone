package com.shopzone.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.shopzone.model.Product;

public interface ProductRepository extends JpaRepository<Product, Long>{

}
