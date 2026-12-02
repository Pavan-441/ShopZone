package com.shopzone.repository;

import org.springframework.data.jpa.repository.JpaRepository;

import com.shopzone.model.Products;

public interface ProductRepository extends JpaRepository<Products, Long>{

}
