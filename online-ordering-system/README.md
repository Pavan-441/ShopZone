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

## Which store this storefront belongs to

All stores share one API and database, and the API learns which store a visitor means from the `x-store-id` header. A
visitor who is not signed in must therefore say it, and a customer can only sign in to the store they are browsing (the same
email can be a separate account in each store).

The storefront takes its store, in order, from a `?store=2` link (remembered for later visits), from what it remembered, then
from `VITE_STORE_ID` in the build. With none of these it is the first store. Give each store's customers a link or a
deployment that sets one of them. Signed-in staff and customers always use the store of their own account, and the admin
panel has no store switcher: only the API lets the platform owner open another store (see the API README).

## Printing the 80mm receipt

POS > Print > "80mm Thermal" opens the receipt, and Print sends only the receipt to the printer (nothing else on the screen).
The page is sized 80mm wide and exactly as tall as the receipt, so the roll feeds one receipt and the cutter fires after the
blank margin at the bottom. In the browser's print dialog choose the thermal printer, set **Margins: None** and **Scale: 100%**,
and leave "Headers and footers" off. A4 invoices are unaffected.

The receipt shows amounts without a currency symbol (many thermal fonts cannot print it), a GST summary per rate, the UPI id
and a short verification code. Layout lives in `src/admin/ThermalReceipt.tsx` and `.css`; the number and date formatting and
the GST split are plain functions in `src/admin/receiptFormat.ts`.
