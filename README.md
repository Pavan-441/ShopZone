# ShopZone

Full-stack e-commerce app: product catalog, cart, checkout (Razorpay sandbox or Cash on Delivery), order history, and an admin portal.

| Layer    | Stack                                   | Folder                 |
| -------- | --------------------------------------- | ---------------------- |
| Frontend | Angular 20 (standalone, SSR)            | [`frontend/`](frontend) |
| Backend  | Spring Boot 3.5, Java 17, Spring Data JPA | [`backend/`](backend)   |
| Database | MySQL 8                                 | —                      |

## Project structure

```
.
├── backend/            Spring Boot REST API
│   ├── src/            Application code and tests
│   ├── requests/       .http files for manual API testing
│   └── .env.example    Environment variable template
├── frontend/           Angular app
└── docs/
    ├── requirements.md   Order & checkout feature spec
    ├── test-plan.md      Test inventory and traceability
    └── pending-tasks.md  Known gaps, bugs, and roadmap
```

## Pages

| Area | Routes |
| --- | --- |
| Shopping | `/` home, `/products` search & filters, `/products/:id` details |
| Checkout | `/cart`, `/checkout`, `/orders`, `/orders/:id` tracking |
| Account | `/login`, `/signup`, `/account`, `/wishlist` |
| Info | `/help`, `/contact`, `/about`, `/terms`, `/privacy` |
| Admin | `/admin/login`, `/admin` dashboard, `/admin/orders`, `/admin/products`, `/admin/customers`, `/admin/messages` |

Frontend code lives in `frontend/src/app/`: `core/` (services, models, guards), `layout/` (header, footer), `shared/` (product card), `pages/` and `admin/`.

## Getting started

### Prerequisites

- Java 17+
- Node.js 20+ and npm
- MySQL 8 with a database named `shopzone_db`

### Backend

```bash
cd backend
cp .env.example .env   # then fill in your DB password, Razorpay test keys, admin credentials
./mvnw spring-boot:run # Windows: .\mvnw.cmd spring-boot:run
```

The API runs on `http://localhost:8080`. Run tests with `./mvnw test`.

### Frontend

```bash
cd frontend
npm install
npm start
```

The app runs on `http://localhost:4200`.

## Known limitations

Authentication is not yet enforced server-side, and there is no inventory tracking. See [docs/pending-tasks.md](docs/pending-tasks.md) before deploying anywhere public.
