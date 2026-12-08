# ShopZone

Full-stack e-commerce & smart retail/wholesale platform: product catalog, guest/user cart, saved addresses, single-page checkout (Razorpay sandbox or Cash on Delivery), order tracking/cancellation, and an admin portal.

| Layer    | Stack                                        | Folder                         |
| -------- | -------------------------------------------- | ------------------------------ |
| Frontend | React 19, Vite, TypeScript                   | [`shopzone-web/`](shopzone-web) |
| Backend  | NestJS, Prisma ORM, JWT + RBAC               | [`shopzone-api/`](shopzone-api) |
| Database | MySQL 8 (`shopzone_db`)                      | —                              |

## Project structure

```text
.
├── shopzone-api/       NestJS REST API + Prisma schema & tests
├── shopzone-web/       Vite + React + TypeScript storefront & admin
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
npx prisma db push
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
