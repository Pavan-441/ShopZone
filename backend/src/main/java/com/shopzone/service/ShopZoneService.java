package com.shopzone.service;

import java.util.ArrayList;
import java.util.List;
import java.util.Optional;
import java.util.stream.Collectors;

import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Service;
import org.springframework.web.bind.annotation.ControllerAdvice;

import com.shopzone.model.Cart;
import com.shopzone.model.CartItem;
import com.shopzone.model.Contact;
import com.shopzone.model.Product;
import com.shopzone.model.User;
import com.shopzone.repository.CartItemRepository;
import com.shopzone.repository.CartRepository;
import com.shopzone.repository.ContactRepository;
import com.shopzone.repository.ProductRepository;
import com.shopzone.repository.UserRepository;
import com.shopzone.dto.CartItemDTO;
import com.shopzone.dto.ContactDTO;
import com.shopzone.dto.ProductDTO;
import com.shopzone.dto.LoginDTO;
import com.shopzone.dto.RegisterDTO;
import com.shopzone.dto.UserResponseDTO;
import com.shopzone.dto.UserUpdateDTO;

import org.slf4j.Logger;
// import org.slf4j.LoggerFactory;

@Service
@ControllerAdvice
public class ShopZoneService {

    @Autowired
    UserRepository userrepo;

    @Autowired
    ProductRepository productrepo;

    @Autowired
    CartRepository cartrepo;

    @Autowired
    CartItemRepository cartitemrepo;

    @Autowired
    ContactRepository contactrepo;

    @Autowired
    private PasswordEncoder passwordEncoder;

    private static final Logger logger = LoggerFactory.getLogger(ShopZoneService.class);

    // Register service - add user to Users
    public String registerUser(RegisterDTO dto) {
        try {
            if (userrepo.findByEmail(dto.getEmail()).isPresent()) {
                return "User already exists with email " + dto.getEmail();
            }
            User user = new User();
            user.setName(dto.getName());
            user.setEmail(dto.getEmail());
            user.setPassword(passwordEncoder.encode(dto.getPassword()));

            Cart cart = new Cart();
            cart.setUser(user);
            user.setCart(cart);

            User savedUser = userrepo.save(user);

            if (savedUser != null) {
                return "Registered Successfully";
            } else {
                return "Error while registering user";
            }

        } catch (Exception e) {
            logger.error("Exception during registration: ", e);
            e.printStackTrace();
            return "Registration failed due to an internal error";
        }
    }

    // Login service - checks credentials and returns UserResponseDTO
    public UserResponseDTO loginUser(LoginDTO dto) {
        try {
            Optional<User> userOpt = userrepo.findByEmail(dto.getEmail());
            if (userOpt.isPresent()) {
                User user = userOpt.get();
                if (passwordEncoder.matches(dto.getPassword(), user.getPassword())) {
                    Cart cart = user.getCart();
                    if (cart == null) {
                        cart = cartrepo.findByUserId(user.getId()).orElse(null);
                        if (cart == null) {
                            cart = new Cart();
                            cart.setUser(user);
                            cart = cartrepo.save(cart);
                            user.setCart(cart);
                        }
                    }
                    Long cartId = cart.getId();
                    return new UserResponseDTO(
                            user.getId(),
                            user.getName(),
                            user.getEmail(),
                            "USER",
                            cartId,
                            "Login successful"
                    );
                }
            }
            return null;
        } catch (Exception e) {
            logger.error("Exception occurred in loginUser()", e);
            throw new RuntimeException("Error during login: " + e.getMessage(), e);
        }
    }

    public Optional<User> authenticateUser(LoginDTO dto) {
        Optional<User> userOpt = userrepo.findByEmail(dto.getEmail());
        if (userOpt.isPresent() && passwordEncoder.matches(dto.getPassword(), userOpt.get().getPassword())) {
            return userOpt;
        }
        return Optional.empty();
    }

    // User CRUD Operations
    // All CRUD Logics

    // For Get the user logic

    public List<User> getAllUsers() {
        try {
            return userrepo.findAll();
        } catch (Exception e) {
            throw new RuntimeException("Failed to fetch users", e);
        }
    }

    // For Get the user by Id
    public User getAllUsersById(Long id) {
        try {
            return userrepo.findById(id).orElseGet(() -> {
                logger.warn("User with Id {} not found", id);
                return null;
            });
        } catch (Exception e) {
            // e.printStackTrace();
            logger.error("Exception occurred in getAllUsersById()", e);

            return null;
        }
    }

    // For updating the user by id
    public String updateUserById(Long id, UserUpdateDTO dto) {
        try {
            return userrepo.findById(id).map(existingUser -> {
                String email = dto.getEmail().trim();
                if (userrepo.findByEmail(email).filter(other -> !other.getId().equals(id)).isPresent()) {
                    return "Email already in use by another account";
                }
                existingUser.setName(dto.getName().trim());
                existingUser.setEmail(email);

                if (dto.getPassword() != null && !dto.getPassword().isEmpty()) {
                    String encodedPassword = passwordEncoder.encode(dto.getPassword());
                    existingUser.setPassword(encodedPassword);
                }

                userrepo.save(existingUser);
                return "Updated successfully";
            }).orElse("User with ID " + id + " not found");
        } catch (Exception e) {
            logger.error("Exception occurred in updateUsersById()", e);
            return "Error updating user: " + e.getMessage();
        }
    }

    // For deleting user by Id
    public String deleteUserById(Long id) {
        try {
            userrepo.deleteById(id);
            return "Deleted Successfully";
        } catch (Exception e) {
            logger.error("Exception occurred in deleting user by id", e);

            // e.printStackTrace();
            return null;
        }
    }

    // Product CRUD Operations
    // Create products
    public String postProducts(ProductDTO dto) {
        try {
            Product product = new Product();
            product.setName(dto.getName());
            product.setDescription(dto.getDescription());
            product.setPrice(dto.getPrice());
            product.setImageUrl(dto.getImageUrl());
            product.setCategory(dto.getCategory());
            productrepo.save(product);
            return "Product added successfully";
        } catch (Exception e) {
            return e.getMessage();
        }
    }

    // Get all the products from the table
    // public List<Product> getAllProducts() {
    // try {
    // return productrepo.findAll();
    // } catch (Exception e) {
    // e.printStackTrace();
    // return null;
    // }
    // }

    public List<ProductDTO> getAllProducts() {
        try {
            return productrepo.findAll().stream().map(p -> {
                ProductDTO dto = new ProductDTO();
                dto.setId(p.getId());
                dto.setName(p.getName());
                dto.setDescription(p.getDescription());
                dto.setPrice(p.getPrice());
                dto.setImageUrl(p.getImageUrl());
                dto.setCategory(p.getCategory());
                return dto;
            }).collect(Collectors.toList());
        } catch (Exception e) {
            e.printStackTrace();
            return null;
        }
    }

    // Get product by using id
    public Product getProductById(Long id) {
        try {
            return productrepo.findById(id).orElse(null);
        } catch (Exception e) {
            logger.error("Exception occurred in getProductById()", e);

            // e.printStackTrace();
            return null;
        }
    }

    // Update the product by using id
    public String updateProductById(Long id, ProductDTO dto) {
        try {
            return productrepo.findById(id).map(existingProduct -> {
                existingProduct.setName(dto.getName());
                existingProduct.setDescription(dto.getDescription());
                existingProduct.setPrice(dto.getPrice());
                existingProduct.setImageUrl(dto.getImageUrl());
                existingProduct.setCategory(dto.getCategory());

                productrepo.save(existingProduct);
                return "Updated Successfully";
            }).orElse("Product with ID " + id + " is not found.");
        } catch (Exception e) {
            e.printStackTrace();
            return "Error occured";
        }
    }

    // Delete the product by using id
    public String deleteProductById(Long id) {
        try {
            productrepo.deleteById(id);
            return "Deleted Successfully";
        } catch (Exception e) {
            return e.getMessage();
        }
    }

    // Cart CRUD Operations

    // Get all carts from the table
    
    public List<Cart> getAllCart() {
        try {
            return cartrepo.findAll();
        } catch (Exception e) {
            e.printStackTrace();
            return null;
        }
    }

    // Get cart from the table by using id
    public Cart getCartById(Long id) {
        try {
            return cartrepo.findById(id).orElse(null);
        } catch (Exception e) {
            logger.error("Exception occured in getCartById()", e);
            e.printStackTrace();
            return null;
        }
    }

    // Update the cart by id
    public String updateCartById(Long id, Cart updatedCart) {
        try {
            return cartrepo.findById(id).map(existingCart -> {
                existingCart.setCartItems(updatedCart.getCartItems());
                existingCart.setUser(updatedCart.getUser());

                cartrepo.save(existingCart);
                return "Updated Successfully";
            }).orElse("Cart not found");
        } catch (Exception e) {
            logger.error("Exception occured in updateCartById()", e);
            // e.printStackTrace();
            return null;
        }
    }

    // Delete cart by id
    public String deleteCartById(Long id) {
        try {
            cartrepo.deleteById(id);
            return "Deleted Successfully";
        } catch (Exception e) {
            logger.error("Exception occured in deleteCartById()", e);
            return e.getMessage();
        }

    }

    // CartItem CRUD Operations

    // Create cart item
    // public String postCartItem(CartItemDTO dto) {
    // try {
    // Cart cart = cartrepo.findById(dto.getCartId()).orElse(null);
    // Product product = productrepo.findById(dto.getProductId()).orElse(null);

    // if (cart == null) {
    // return "Cart not found with id: " + dto.getCartId();
    // }
    // if (product == null) {
    // return "Product not found with id: " + dto.getProductId();
    // }

    // CartItem existingCartItem = cart.getCartItems() != null
    // ? cart.getCartItems().stream()
    // .filter(item -> item.getProducts().getId().equals(dto.getProductId()))
    // .findFirst()
    // .orElse(null)
    // : null;

    // if (existingCartItem != null) {
    // existingCartItem.setQuantity(existingCartItem.getQuantity() +
    // dto.getQuantity());
    // cartitemrepo.save(existingCartItem);
    // return "CartItem quantity updated successfully";
    // } else {
    // CartItem cartItem = new CartItem();
    // cartItem.setCart(cart);
    // cartItem.setProducts(product);
    // cartItem.setQuantity(dto.getQuantity());

    // if (cart.getCartItems() == null) {
    // cart.setCartItems(new ArrayList<>());
    // }
    // cart.getCartItems().add(cartItem);

    // if (product.getCartItems() == null) {
    // product.setCartItems(new ArrayList<>());
    // }
    // product.getCartItems().add(cartItem);

    // cartitemrepo.save(cartItem);
    // return "CartItem added successfully";
    // }
    // } catch (Exception e) {
    // logger.error("Exception occurred in postCartItem()", e);
    // return e.getMessage();
    // }
    // }

    public String postCartItem(CartItemDTO dto) {
        try {
            User user = userrepo.findById(dto.getUserId()).orElse(null);
            if (user == null) {
                return "User not found";
            }

            Cart cart = user.getCart();
            if (cart == null) {
                cart = cartrepo.findByUserId(user.getId()).orElse(null);
                if (cart == null) {
                    cart = new Cart();
                    cart.setUser(user);
                    cart = cartrepo.save(cart);
                    user.setCart(cart);
                }
            }

            Product product = productrepo.findById(dto.getProductId()).orElse(null);
            if (product == null) {
                return "Product not found with id: " + dto.getProductId();
            }

            // Check if the item already exists in cart
            CartItem existingCartItem = cart.getCartItems() != null
                    ? cart.getCartItems().stream()
                            .filter(item -> item.getProducts().getId().equals(dto.getProductId()))
                            .findFirst()
                            .orElse(null)
                    : null;

            if (existingCartItem != null) {
                existingCartItem.setQuantity(existingCartItem.getQuantity() + dto.getQuantity());
                cartitemrepo.save(existingCartItem);
                return "Quantity updated successfully";
            } else {
                CartItem cartItem = new CartItem();
                cartItem.setCart(cart);
                cartItem.setProducts(product);
                cartItem.setQuantity(dto.getQuantity());

                if (cart.getCartItems() == null)
                    cart.setCartItems(new ArrayList<>());
                cart.getCartItems().add(cartItem);

                if (product.getCartItems() == null)
                    product.setCartItems(new ArrayList<>());
                product.getCartItems().add(cartItem);

                cartitemrepo.save(cartItem);
                return "Product added to cart successfully";
            }

        } catch (Exception e) {
            logger.error("Exception in postCartItem()", e);
            return e.getMessage();
        }
    }

    // Get all cartItems from the table
    public List<CartItem> getAllCartItems() {
        try {
            return cartitemrepo.findAll();
        } catch (Exception e) {
            logger.error("Exception occured in getAllCartItems()", e);
            // e.printStackTrace();
            return null;
        }
    }

    // Get cart items by id
    // public CartItem getCartItemById(Long id) {
    //     try {
    //         return cartitemrepo.findById(id).orElse(null);
    //     } catch (Exception e) {
    //         logger.error("Exception occured in getCartItemById()", e);
    //         return null;
    //     }
    // }
    
    public List<CartItem> getCartItemsByUserId(Long userId) {
        User user = userrepo.findById(userId).orElse(null);
        if (user == null) {
            return new ArrayList<>();
        }
        Cart cart = user.getCart();
        if (cart == null) {
            cart = cartrepo.findByUserId(userId).orElse(null);
        }
        if (cart == null) {
            return new ArrayList<>();
        }
        Long cartId = cart.getId();
        return cartitemrepo.findByCartId(cartId);
    }

    // update cart items by id
    public String updateCartItemById(Long id, int quantity) {
        try {
            return cartitemrepo.findById(id).map(existingCartItem -> {
                existingCartItem.setQuantity(quantity);

                cartitemrepo.save(existingCartItem);
                return "CartItem quantity updated Successfully";
            }).orElse("CartItem not found");
        } catch (Exception e) {
            logger.error("Exception occured in updateCartItemById()", e);
            // e.printStackTrace();
            System.err.println("Exception occurred in updateCartItemById(): " + e.getMessage());
            return e.getMessage();
        }
    }

    // Delete cart items by id
    public String deleteCartItemById(Long id) {
        try {
            cartitemrepo.deleteById(id);
            return "Deleted Successfully";
        } catch (Exception e) {
            logger.error("Exception occured in deleteCartItemById()", e);
            return e.getMessage();
        }

    }

    // Contact / Inquiry CRUD Operations
    public String saveContact(ContactDTO dto) {
        if (dto == null) {
            return "Failed to send message: Contact details cannot be null";
        }
        try {
            Contact contact = new Contact();
            contact.setName(dto.getName());
            contact.setEmail(dto.getEmail());
            contact.setSubject(dto.getSubject());
            contact.setMessage(dto.getMessage());
            contactrepo.save(contact);
            return "Message sent successfully";
        } catch (Exception e) {
            logger.error("Exception occurred in saveContact()", e);
            return "Failed to send message: " + e.getMessage();
        }
    }

    public List<Contact> getAllContacts() {
        try {
            return contactrepo.findAll();
        } catch (Exception e) {
            logger.error("Exception occurred in getAllContacts()", e);
            return new ArrayList<>();
        }
    }

    // public List<CartItem> getCartItemsByUserId(Long userId) {
    //     User user = userrepo.findById(userId).orElse(null);
    //     if (user == null || user.getCart() == null) {
    //         return new ArrayList<>();
    //     }
    //     Long cartId = user.getCart().getId();
    //     return cartitemrepo.findByCartId(cartId);
    // }

}

