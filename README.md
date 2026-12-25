# ShopZone

Full-stack e-commerce & smart retail/wholesale platform: product catalog, guest/user cart, saved addresses, single-page checkout (Razorpay sandbox or Cash on Delivery), order tracking/cancellation, and an admin portal.

| Layer    | Stack                                        | Folder                         |
| -------- | -------------------------------------------- | ------------------------------ |
| Counter and admin | React 19, Vite, TypeScript          | [`shopzone-web/`](shopzone-web) |
| Online store | React 19, Vite, TypeScript               | [`online-ordering-system/`](online-ordering-system) |
| Mobile app (early) | Flutter                            | [`shopzone_app/`](shopzone_app) |
| Backend  | NestJS, Prisma ORM, JWT + RBAC               | [`shopzone-api/`](shopzone-api) |
| Database | MySQL 8 (`shopzone_db`)                      | —                              |

## Project structure

```text
.
├── shopzone-api/       NestJS REST API + Prisma schema & tests
├── shopzone-web/       Vite + React staff app: POS counter, store admin, Super Admin (port 5173)
├── online-ordering-system/  Vite + React online store for customers (port 5174)
├── shopzone_app/       Flutter app, mostly planned screens
└── docs/
    ├── low-level-design-plan.md  ERP + Omnichannel LLD & roadmap (M0-M7)
    ├── requirements.md           Order & checkout feature spec
    ├── test-plan.md              Test inventory and traceability
    └── pending-tasks.md          Known gaps, bugs, and roadmap
```

## Getting started

### Prerequisites

- Node.js 20+ and npm
- MySQL 8 with a database named `shopzone_db`

### Backend (`shopzone-api/`)

```bash
cd shopzone-api
cp .env.example .env   # set DATABASE_URL, JWT_SECRET, Razorpay keys, ADMIN_EMAIL/ADMIN_PASSWORD
npm install
npx prisma migrate deploy
npm run start:dev
```

The API runs on `http://localhost:8080`. Run tests with `npm test`.

### Frontend (`shopzone-web/`)

```bash
cd shopzone-web
cp .env.example .env   # VITE_API_BASE_URL=http://localhost:8080
npm install
npm run dev
```

The app runs on `http://localhost:5173`. Build with `npm run build`.
