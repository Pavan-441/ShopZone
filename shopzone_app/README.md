# ShopZone Business app (Flutter)

One Flutter codebase for:

- **Android and iOS phones**: owner dashboard, mobile billing, stock check, receiving goods, khata, approvals.
- **Flutter web on Windows PCs**: the counter (Edge or Chrome in kiosk mode) and, from Phase 5, the back office and super admin.

Tablets are not a target. There are two layouts: phone (under 1024 px, centred at 600 px on narrow web windows) and
desktop (1024 px and up). The customer storefront stays in React (`../online-ordering-system`) and the backend is
NestJS (`../shopzone-api`).

## Run

```bash
flutter pub get
flutter run -d chrome --dart-define=API_BASE_URL=http://localhost:8080
flutter run -d <android-or-ios-device> --dart-define=API_BASE_URL=http://<your-pc-ip>:8080
flutter test
```

On the web, routes use real paths (`/pos`, `/reports`), so the server that hosts `build/web` must rewrite unknown
paths to `index.html`.

## Structure

```text
lib/
  main.dart, app.dart, router.dart   entry, theme, every planned route
  core/        money (paise, Indian grouping), theme tokens from the design spec, env
  data/api/    Dio client; replaced by the client generated from the API's OpenAPI spec
  ui/layouts/  phone and desktop shells, navigation items
  ui/widgets/  shared widgets (ledger total, placeholder for screens not built yet)
  features/    one folder per feature as screens are built
```

Planned next, by phase (see the platform plan):

| Phase | Adds |
| --- | --- |
| 1 | Generated API client, activation, PIN lock, CI for Android, iOS and web |
| 2 | Counter billing, payment, receipts (`printing` for PDF), shifts, HID scanner |
| 3 | Phone features, push (`firebase_messaging`), camera scanning (`mobile_scanner`), BLE printing |
| 4 | Offline: `drift` (native SQLite and sqlite3.wasm), outbox, a custom service worker |
| 5 | Back office and super admin on Flutter web |

Those packages are added in their phase, not now, to keep the build small.

## Rules carried over from the design spec

- Money is an `int` of paise (`Paise`), never a `double`. Format with `formatRupees`.
- One saffron (primary) button per area. Status chips always pair a colour with a word.
- Touch targets: 48 px on phones, 44 px on desktop.
- Counter shortcuts avoid browser keys: F1, F3, F5, F6, F7, F11, F12, Ctrl+P and Ctrl+R.
