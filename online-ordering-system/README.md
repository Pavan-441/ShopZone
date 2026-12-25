# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some Oxlint rules.

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Oxc](https://oxc.rs)
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/)

## React Compiler

The React Compiler is not enabled on this template because of its impact on dev & build performances. To add it, see [this documentation](https://react.dev/learn/react-compiler/installation).

## Expanding the Oxlint configuration

If you are developing a production application, we recommend enabling type-aware lint rules by installing `tsrs` and editing `.oxlintrc.json`:

```json
{
  "$schema": "./node_modules/oxlint/configuration_schema.json",
  "plugins": ["react", "typescript", "oxc"],
  "options": {
    "typeAware": true
  },
  "rules": {
    "react/rules-of-hooks": "error",
    "react/only-export-components": ["warn", { "allowConstantExport": true }]
  }
}
```

See the [Oxlint rules documentation](https://oxc.rs/docs/guide/usage/linter/rules) for the full list of rules and categories.

## Which store a visitor sees

Every store shares this one app, one API and one database. A store's shop is at `/s/<address>`. The address (`slug`) is set
when the store is created and does not change when the store is renamed. An unknown address shows an error, never another store.

The plain address `/` opens the first store, unless the visitor came with `?store=2` (remembered for later visits) or the
build sets `VITE_STORE_ID`. A signed-in customer always uses the store of their own account, and the same email can be a
separate account in each store.

- **Branding:** the name in the header, footer, browser tab and messages is the store's own, from `GET /settings`. Never write
  "ShopZone" in a page. Stores cannot upload a logo yet, so all but the first get a tile with their initial. Only ways to pay
  that the store really has are shown. Both live in `src/core/storeBrand.ts`.
- **Closed shops:** with the store's "Online Storefront" module off, the shopping pages show a notice (`ShopClosedPage`), while
  sign-in and past orders keep working. A suspended or expired store keeps its pages and gets a banner. The API refuses orders
  and sign-ups in both cases.
- **Hosting:** send every path to `index.html`, add this site's address to the API's `FRONTEND_ORIGIN`, and set
  `VITE_STOREFRONT_URL` in the staff app. On an address such as `myshop.example.app` the first part is read as a store's
  address, so share the `/s/...` links there.

## Printing the 80mm receipt

POS > Print > "80mm Thermal" opens the receipt, and Print sends only the receipt to the printer (nothing else on the screen).
The page is sized 80mm wide and exactly as tall as the receipt, so the roll feeds one receipt and the cutter fires after the
blank margin at the bottom. In the browser's print dialog choose the thermal printer, set **Margins: None** and **Scale: 100%**,
and leave "Headers and footers" off. A4 invoices are unaffected.

The receipt shows amounts without a currency symbol (many thermal fonts cannot print it), a GST summary per rate, the UPI id
and a short verification code. Layout lives in `src/admin/ThermalReceipt.tsx` and `.css`; the number and date formatting and
the GST split are plain functions in `src/admin/receiptFormat.ts`.
