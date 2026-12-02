# ShopZone REST API HTTP Client Test Suite

This directory contains executable `.http` test files for verifying all REST API endpoints of the **ShopZone** Spring Boot backend.

These files are fully compatible and tested with:
- **VS Code** via the [REST Client extension (`humao.rest-client`)](https://marketplace.visualstudio.com/items?itemName=humao.rest-client)
- **IntelliJ IDEA** (Ultimate & Community) via the built-in [HTTP Client](https://www.jetbrains.com/help/idea/http-client-in-product-code-editor.html)

---

## 📁 File Structure

| File | Category | Endpoints Tested |
| :--- | :--- | :--- |
| [`01-health.http`](./01-health.http) | Health Check | `GET /connect` |
| [`02-auth.http`](./02-auth.http) | Authentication & Security | `POST /register`, `POST /login`, `POST /admin` |
| [`03-users.http`](./03-users.http) | User Management | `GET /users`, `GET /users/{id}`, `PUT /users/{id}`, `DELETE /users/{id}` |
| [`04-products.http`](./04-products.http) | Product Catalog | `POST /products`, `GET /products`, `GET /products/{id}`, `PUT /products/{id}`, `DELETE /products/{id}` |
| [`05-cart.http`](./05-cart.http) | Shopping Cart | `GET /cart`, `GET /cart/{id}`, `PUT /cart/{id}`, `DELETE /cart/{id}` |
| [`06-cart-items.http`](./06-cart-items.http) | Cart Item Operations | `POST /cartitems`, `GET /cartitems`, `GET /cartitems/user/{userId}`, `PUT /cartitem/{id}`, `DELETE /cartitem/{id}` |
| [`07-contact.http`](./07-contact.http) | Contact & Inquiries | `POST /contact`, `GET /contact` |
| [`08-orders.http`](./08-orders.http) | Order & Checkout System | `POST /orders`, `POST /orders/create-payment`, `GET /orders`, `GET /orders/user/{userId}`, `GET /orders/{id}`, `PUT /orders/{id}/status` |
| [`all-endpoints.http`](./all-endpoints.http) | Master End-to-End Suite | All 24 endpoints in a unified sequential flow |

---

## ⚙️ Configuration & Variables

Every `.http` file is preconfigured with top-level variables:

```http
@baseUrl = http://localhost:8080
@contentType = application/json
```

Resource-specific files define test IDs that can be customized to match your local database state:

```http
@existingUserId = 1
@deleteUserId = 2
@existingProductId = 1
@deleteProductId = 2
@existingCartId = 1
@deleteCartId = 2
@existingCartItemId = 1
@deleteCartItemId = 2
@nonExistentId = 99999
```

If your Spring Boot backend runs on a different port or host (e.g., Docker container or remote staging server), adjust `@baseUrl` at the top of the file.

---

## 🚀 How to Run the Tests

### In VS Code
1. Install the extension: **REST Client** by *Huachao Mao* (`humao.rest-client`).
2. Open any `.http` file in this directory.
3. Click the **"Send Request"** CodeLens link above any `GET`, `POST`, `PUT`, or `DELETE` request.
4. The response status, headers, and body will render in a split editor tab.

### In IntelliJ IDEA
1. Open any `.http` file.
2. Click the green **Run (▶)** icon in the left gutter next to any request.
3. View the response body, headers, timing, and HTTP status code in the **Services / Run** tool window.

---

## 📋 Complete Endpoint Inventory & Specifications

### 1. Health Check
- `GET /connect` - Server liveness probe. Returns `"API is running"` (Status: `200 OK`).

### 2. Authentication
- `POST /register` - Registers a new user and automatically creates an associated shopping cart.
  - Body: `{ "name": "...", "email": "...", "password": "..." }`
  - Validations: `name` (3-50 chars), `email` (valid email format), `password` (min 6 chars).
  - Status: `200 OK` on success or duplicate detection, `400 Bad Request` on validation failure.
- `POST /login` - Authenticates user credentials with BCrypt.
  - Body: `{ "email": "...", "password": "..." }`
  - Returns: `UserResponseDTO` with `userId`, `name`, `email`, `role`, `cartId`, and `message`.
  - Status: `200 OK` on success, `401 Unauthorized` on invalid credentials, `400 Bad Request` on validation failure.
- `POST /admin` - Authenticates administrator credentials configured via `ADMIN_EMAIL` / `ADMIN_PASSWORD` in `.env`.
  - Body: `{ "email": "<ADMIN_EMAIL>", "password": "<ADMIN_PASSWORD>" }`
  - Status: `200 OK` on success, `401 Unauthorized` on invalid credentials.

### 3. User Management
- `GET /users` - Returns JSON list of all users (password field is write-only and hidden).
- `GET /users/{id}` - Returns user by ID (`200 OK` or `404 Not Found`).
- `PUT /users/{id}` - Updates user name, email, and optionally encodes new password.
- `DELETE /users/{id}` - Deletes user by ID and cascades to associated cart data.

### 4. Product Catalog
- `POST /products` - Adds product (`name`, `description`, `price`, `imageUrl`, `category`).
- `GET /products` - Returns list of all products as `ProductDTO`.
- `GET /products/{id}` - Returns product details by ID (`200 OK` or `404 Not Found`).
- `PUT /products/{id}` - Updates product fields.
- `DELETE /products/{id}` - Deletes product by ID.

### 5. Cart Operations
- `GET /cart` - Returns list of all shopping carts with nested cart items.
- `GET /cart/{id}` - Returns cart by ID (`200 OK` or `404 Not Found`).
- `PUT /cart/{id}` - Updates cart data.
- `DELETE /cart/{id}` - Deletes cart by ID.

### 6. Cart Item Operations
- `POST /cartitems` - Adds item to cart or increments quantity if item already exists.
  - Body: `{ "userId": 1, "productId": 2, "quantity": 2 }`
  - Status: `200 OK` on success, `400 Bad Request` if user or product does not exist.
- `GET /cartitems` - Returns list of all cart items across all carts.
- `GET /cartitems/user/{userId}` - Returns list of cart items for a specific user ID.
- `PUT /cartitem/{id}` - Updates quantity for a specific cart item (`quantity >= 1`). Note: endpoint is singular `/cartitem/{id}`.
- `DELETE /cartitem/{id}` - Deletes specific cart item from cart. Note: endpoint is singular `/cartitem/{id}`.

### 7. Contact Inquiries
- `POST /contact` - Submits a customer inquiry.
  - Body: `{ "name": "...", "email": "...", "subject": "...", "message": "..." }`
  - Validations: `@NotBlank` on name, subject, message; `@Email` on email.
  - Status: `200 OK` on success, `400 Bad Request` on validation failure.
- `GET /contact` - Returns list of all contact inquiries with timestamps.

### 8. Order & Checkout System (`08-orders.http`)
- `POST /orders` - Places order from active cart, converts cart items into order items, and clears active cart.
  - Headers: `X-User-Id`, `X-User-Role`
  - Body: `{ "userId": 1, "shippingAddress": "...", "contactPhone": "...", "paymentMethod": "COD" | "PAYMENT_GATEWAY", "paymentDetails": { ... } }`
  - Status: `200 OK` or `201 Created` on success; `400 Bad Request` on empty cart, blank address, or invalid phone.
- `POST /orders/create-payment` - Initializes Payment Gateway order (Razorpay / Sandbox simulator).
  - Body: `{ "userId": 1, "amount": 27.0 }`
  - Status: `200 OK` with gateway order details.
- `GET /orders/user/{userId}` - Retrieves order history for the authenticated customer.
  - Headers: `X-User-Id`, `X-User-Role`
  - Status: `200 OK` on authorized access; `403 Forbidden` if caller attempts cross-customer retrieval without `ADMIN` role.
- `GET /orders/{id}` - Retrieves detailed information for a single order by ID.
  - Headers: `X-User-Id`, `X-User-Role`
  - Status: `200 OK` on authorized access; `403 Forbidden` on unauthorized cross-customer access; `404 Not Found` for missing orders.
- `GET /orders` - Admin endpoint returning all orders across all customers in the system.
  - Headers: `X-User-Role: ADMIN`
  - Status: `200 OK`.
- `PUT /orders/{id}/status` - Admin endpoint to transition fulfillment status (`PROCESSING`, `SHIPPED`, `DELIVERED`, `CANCELLED`).
  - Headers: `X-User-Role: ADMIN`
  - Body: `{ "status": "PROCESSING" }`
  - Status: `200 OK` on success; `403 Forbidden` for non-admin callers; `404 Not Found` for non-existent orders.
