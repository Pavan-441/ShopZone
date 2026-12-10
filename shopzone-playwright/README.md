# ShopZone Playwright E2E & Negative Test Suite

End-to-end and negative test suite for **ShopZone** (`shopzone-web` + `shopzone-api`), using the globally linked `playwright` CLI.

## Structure
- `config/env.ts` — Loads `API_BASE_URL` (`http://localhost:8080`), `WEB_BASE_URL` (`http://localhost:5173`), and admin credentials from `../shopzone-api/.env`.
- `src/api/ShopZoneApi.ts` — Typed REST helper for setup, cleanup, and negative API assertions.
- `src/fixtures/index.ts` — Shared Playwright fixtures (`api`, `loginAsAdminUi`, `loginAsCustomerUi`).
- `tests/` — Comprehensive positive & negative test specs:
  - `auth-security.spec.ts`
  - `storefront-e2e.spec.ts`
  - `pos-e2e.spec.ts`
  - `inventory-purchases.spec.ts`
  - `erp-admin.spec.ts`

## Running Tests
Ensure MySQL, `shopzone-api` (`8080`), and `shopzone-web` (`5173`) are running, then:
```bash
npm run list
npm test
```
