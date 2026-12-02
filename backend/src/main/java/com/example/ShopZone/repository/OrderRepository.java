package com.example.ShopZone.repository;

import java.util.List;
import java.util.Optional;

import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import com.example.ShopZone.model.Order;

@Repository
public interface OrderRepository extends JpaRepository<Order, Long> {

    List<Order> findByUserIdOrderByOrderDateDesc(Long userId);

    List<Order> findAllByOrderByOrderDateDesc();

    List<Order> findByOrderStatusOrderByOrderDateDesc(String orderStatus);

    Optional<Order> findByUserIdAndId(Long userId, Long id);
}
