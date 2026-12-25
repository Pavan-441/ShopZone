<p align="center">
  <a href="http://nestjs.com/" target="blank"><img src="https://nestjs.com/img/logo-small.svg" width="120" alt="Nest Logo" /></a>
</p>

[circleci-image]: https://img.shields.io/circleci/build/github/nestjs/nest/master?token=abc123def456
[circleci-url]: https://circleci.com/gh/nestjs/nest

  <p align="center">A progressive <a href="http://nodejs.org" target="_blank">Node.js</a> framework for building efficient and scalable server-side applications.</p>
    <p align="center">
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/v/@nestjs/core.svg" alt="NPM Version" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/l/@nestjs/core.svg" alt="Package License" /></a>
<a href="https://www.npmjs.com/~nestjscore" target="_blank"><img src="https://img.shields.io/npm/dm/@nestjs/common.svg" alt="NPM Downloads" /></a>
<a href="https://circleci.com/gh/nestjs/nest" target="_blank"><img src="https://img.shields.io/circleci/build/github/nestjs/nest/master" alt="CircleCI" /></a>
<a href="https://discord.gg/G7Qnnhy" target="_blank"><img src="https://img.shields.io/badge/discord-online-brightgreen.svg" alt="Discord"/></a>
<a href="https://opencollective.com/nest#backer" target="_blank"><img src="https://opencollective.com/nest/backers/badge.svg" alt="Backers on Open Collective" /></a>
<a href="https://opencollective.com/nest#sponsor" target="_blank"><img src="https://opencollective.com/nest/sponsors/badge.svg" alt="Sponsors on Open Collective" /></a>
  <a href="https://paypal.me/kamilmysliwiec" target="_blank"><img src="https://img.shields.io/badge/Donate-PayPal-ff3f59.svg" alt="Donate us"/></a>
    <a href="https://opencollective.com/nest#sponsor"  target="_blank"><img src="https://img.shields.io/badge/Support%20us-Open%20Collective-41B883.svg" alt="Support us"></a>
  <a href="https://twitter.com/nestframework" target="_blank"><img src="https://img.shields.io/twitter/follow/nestframework.svg?style=social&label=Follow" alt="Follow us on Twitter"></a>
</p>
  <!--[![Backers on Open Collective](https://opencollective.com/nest/backers/badge.svg)](https://opencollective.com/nest#backer)
  [![Sponsors on Open Collective](https://opencollective.com/nest/sponsors/badge.svg)](https://opencollective.com/nest#sponsor)-->

## Description

[Nest](https://github.com/nestjs/nest) framework TypeScript starter repository.

## Project setup

```bash
$ npm install
```

## Compile and run the project

```bash
# development
$ npm run start

# watch mode
$ npm run start:dev

# production mode
$ npm run start:prod
```

## Run tests

```bash
# unit tests
$ npm run test

# e2e tests
$ npm run test:e2e

# test coverage
$ npm run test:cov
```

## Deployment

When you're ready to deploy your NestJS application to production, there are some key steps you can take to ensure it runs as efficiently as possible. Check out the [deployment documentation](https://docs.nestjs.com/deployment) for more information.

If you are looking for a cloud-based platform to deploy your NestJS application, check out [Mau](https://mau.nestjs.com), our official platform for deploying NestJS applications on AWS. Mau makes deployment straightforward and fast, requiring just a few simple steps:

```bash
$ npm install -g @nestjs/mau
$ mau deploy
```

With Mau, you can deploy your application in just a few clicks, allowing you to focus on building features rather than managing infrastructure.

## Resources

Check out a few resources that may come in handy when working with NestJS:

- Visit the [NestJS Documentation](https://docs.nestjs.com) to learn more about the framework.
- For questions and support, please visit our [Discord channel](https://discord.gg/G7Qnnhy).
- To dive deeper and get more hands-on experience, check out our official video [courses](https://courses.nestjs.com/).
- Deploy your application to AWS with the help of [NestJS Mau](https://mau.nestjs.com) in just a few clicks.
- Visualize your application graph and interact with the NestJS application in real-time using [NestJS Devtools](https://devtools.nestjs.com).
- Need help with your project (part-time to full-time)? Check out our official [enterprise support](https://enterprise.nestjs.com).
- To stay in the loop and get updates, follow us on [X](https://x.com/nestframework) and [LinkedIn](https://linkedin.com/company/nestjs).
- Looking for a job, or have a job to offer? Check out our official [Jobs board](https://jobs.nestjs.com).

## Support

Nest is an MIT-licensed open source project. It can grow thanks to the sponsors and support by the amazing backers. If you'd like to join them, please [read more here](https://docs.nestjs.com/support).

## Stay in touch

- Author - [Kamil Myśliwiec](https://twitter.com/kammysliwiec)
- Website - [https://nestjs.com](https://nestjs.com/)
- Twitter - [@nestframework](https://twitter.com/nestframework)

## License

Nest is [MIT licensed](https://github.com/nestjs/nest/blob/master/LICENSE).

## Stores and data isolation

Every store keeps its data in the same database. Each row belongs to one store through a `store_id` column (or, for rows
like order lines and cart items, through the row that owns them), and one store can never read or change another store's
rows. Stores are created by the platform owner with `POST /tenants`.

**Which store a request works in**
- A signed-in person works in the store of their own account. A header cannot change that.
- The platform owner (an ADMIN of store 1) may name any store with the `x-store-id` header to support it. That store must
  exist. Every CHANGE made this way is written to that store's audit log (`PLATFORM_SUPPORT_CHANGE`) before it runs, and
  also to the server log; reading another store's data is not recorded. Note that "platform owner" means any ADMIN account of
  store 1, so every admin you create in store 1 can open every store.
- A visitor who is not signed in (the public storefront) names the store with `x-store-id`; without it, store 1.
- `GET /settings` is public and returns only the store's name, contact details, GSTIN, UPI id, shop address (`slug`) and
  whether it sells online (an allow-list in `settings.service.ts`, so a new column stays private until it is listed). `GET /settings/manage` is for signed-in staff:
  the module switches for every role, and the plan, rent and invoice counter for an ADMIN only. Internal code reads the whole
  row with `SettingsService.get`, which no route returns.
- Sign-up and customer login use the same header (the storefront sends it; see the web README). **The same email can have a separate account in every store**, so a
  customer signs in to the store they are browsing. Staff may sign in from a shared page: their store is found from the
  email and password.

**How it is enforced** (`src/prisma/`, `src/common/store-*.ts`)
- `PrismaService` is the database client every service uses. It adds the request's store to every query and refuses any
  write that names another store. A call made with no store set is refused, so a forgotten filter cannot read every store.
- `PlatformPrismaService` has no filter. It is used only where work is not tied to one store: logging in and registering,
  loading the signed-in user, creating and renewing stores (`/tenants`), the public invoice check, payment-id lookups
  (payment ids are unique across stores), and start-up maintenance. Say why wherever you inject it.
- Every table must have a rule in `SCOPE_RULES` (`src/prisma/store-scope.ts`). The app refuses to start if one is missing,
  so a new table cannot be added without deciding how it is isolated.
- An id that arrives in a request body and is stored on another record (the customer on a POS bill, the product on a
  purchase order, ...) must be checked against the current store first: use `assertRecordsInStore`
  (`src/common/store-refs.ts`). The scoped client filters queries and fills in `store_id`, but it does not look inside the
  data being written.
- Raw SQL is not rewritten by the scoped client. The raw queries (row locks for stock, POS bills, orders, khata and
  addresses, and the document counters) all filter on `store_id` themselves; do the same in any new one.
- A transaction that MySQL aborts in a deadlock is run again (`src/prisma/deadlock-retry.ts`), so the callback of
  `$transaction` may run more than once. Do nothing outside `tx` in it (mail, a payment call), except an audit entry after
  its last change.
- Order, purchase-order, purchase-bill, POS-bill and return numbers, SKUs, barcodes, coupon codes and emails are unique
  within a store, not across stores. Payment ids and Razorpay order ids stay unique across all stores.

The cases in `testing/http/core/store-isolation.http` check these rules over HTTP.

## Database changes (migrations)

The schema is applied with migrations in `prisma/migrations`, never with `db push`:

- **New database:** `npx prisma migrate deploy` creates every table.
- **Database made earlier with `db push`:** it already matches `0_init`, so record that once with
  `npx prisma migrate resolve --applied 0_init`, then run `npx prisma migrate deploy`.
- **Changing the schema:** edit `schema.prisma`, then create a migration with
  `npx prisma migrate dev --create-only --name <what-changed>`, read the SQL it wrote, and apply it with
  `npx prisma migrate deploy`. Commit the migration folder with the schema change.
- `npx prisma migrate status` shows whether a database is behind.

Prisma always reports `addresses.is_default` as different (MySQL writes its `false` default as `b'0'`); the column is
correct and the difference can be ignored.

## Upgrading a database from before the migrations

These notes are for databases older than `0_init`. Before applying a version that adds unique indexes to
`orders.payment_id` and `orders.razorpay_order_id`, check the live data for duplicates, because the change fails
(and blocks the deploy) if any exist:

```sql
SELECT payment_id, COUNT(*) AS n FROM orders WHERE payment_id IS NOT NULL GROUP BY payment_id HAVING n > 1;
SELECT razorpay_order_id, COUNT(*) AS n FROM orders WHERE razorpay_order_id IS NOT NULL GROUP BY razorpay_order_id HAVING n > 1;
```

Both queries should return no rows. For a duplicate, keep the real payment's id and give each extra order a unique
one (for example `LEGACY-<order id>`) before applying it. Back up the database first.

**Moving to per-store data isolation.** The same upgrade adds `store_id` to `purchase_orders`, `purchase_bills` and
`stock_movements` and turns the unique indexes on emails, SKUs, barcodes, coupon codes and document numbers into
per-store ones. After applying that version, run `prisma/backfill-store-ids.sql` once so rows that already belong to stores
other than the first are not left counted as store 1's (the new column defaults to 1). Its closing queries must all
return 0.

## Rules for money, stock and sign-in

- **Balances and stock** change only through `postCustomerLedger` (`src/common/customer-ledger.ts`) and
  `InventoryService.moveStock`: one atomic update plus its ledger or movement line. Never read a balance, add to it and
  write it back.
- **A status change** (void, review, cancel, completing a held bill) must win a row lock or a conditional update first, so
  two people acting at once cannot both do it.
- **POS bills** get a GST number only when they complete; a held bill is `HOLD-...`. Header figures are always worked out
  from the lines. Payments store what was applied (`amount`) and the cash handed over (`tenderedAmount`).
- **Offers:** the best single scheme or clearance price per line (`src/promos/line-offers.ts`) is used by the online quote,
  online orders and POS bills. The POS screen shows it through `POST /pos/quote`.
- **Khata** exists only at the counter and has no credit limit. Cashiers record receipts, capped at what is owed; only a
  Manager or Admin can adjust a balance.
- **Sign-in:** `JWT_SECRET` must be your own (see `.env.example`). Tries are counted before the password or PIN is checked.
  Changing a password signs that account out everywhere (`token_version`).
- **E-invoice and e-way numbers** come from the government portal and are typed in; the API never makes them.
- **Opening stock** is never invented at start-up. `node prisma/backfill-opening-stock.js --store <id> --qty <n>` lists what
  a one-off backfill would do; add `--apply` to write it.
- **Store addresses** (`/s/<slug>`) match the `slug` column only. An unknown address is a 404. A link to a store's shop must be
  built from its `slug` too, never from its name: the owner can change the name, and the address does not follow.
- **Online shop switch:** while a store's `onlineStore` module is off, or the store is suspended or expired, quotes, orders and
  sign-ups are refused with a 403 (`isShopOpen` in `common/store-status.ts`). Customers can still sign in and see or cancel
  past orders, and the counter is not affected. Staff need the module to open online orders, so orders still open when it is
  switched off wait until it is on again.

## Switching products off, and showing them online

A product has two switches, both on by default. The rules are in `src/products/product-view.ts` (`productsIn`, `scopeFor`).

- `products.enabled`: `PUT /products/:id/enabled` with `{ "enabled": false }` takes a product out of every list it could be
  sold or ordered from (counter, storefront, purchases, low stock, reorder suggestions) without deleting it. Its stock,
  bills and reports stay. Staff get these products with `GET /products?include=switched-off`. A bill that already holds one
  (held, corrected or exchanged) can still be finished. `active = false` is something else: that product was deleted.
- `products.show_online`: `PUT /products/:id/online` with `{ "showOnline": false }` hides it from the storefront only; create
  and update accept `showOnline` too. The storefront sends `?channel=online`, so staff who sign in there also see the shop as
  customers do.

A cart holding a product that is hidden, switched off or deleted is refused a quote, an online payment and a COD order with
409. An order the customer has already paid for by Razorpay or UPI is still accepted, so no payment is left without an order.

## Counter rates

A bill without a saved customer is a cash sale: it starts at MRP, whatever the quantity, and MRP includes GST even when the
product's own price is "GST extra" (`taxInclusive: false`). A saved customer pays the selling or wholesale price, taxed the
way the product says. The counter screen (`shopzone-web/src/admin/pos/billing.ts`) and `PosPricingService` apply the same
rules, because a bill whose two totals differ cannot be completed.

## Product pictures

Pictures are uploaded, not linked: `PUT /products/:id/image` with `{ "dataBase64": "..." }` (JPEG, PNG or WebP, at most
100 KB once decoded; the type is read from the file's own bytes and SVG is refused). They are stored in the
`product_images` table, one per product, and the product's `imageUrl` becomes `/products/:id/image?v=<version>`, which
anyone can load (the storefront's `<img>` cannot send a login or a store header; a product id is unique across stores).
`DELETE /products/:id/image` removes it. `imageUrl` sent to create or update a product is ignored.

The admin screen shrinks any photo in the browser before uploading, so staff can pick an ordinary phone photo.
Pictures saved earlier as web addresses keep working until a picture is uploaded for that product.

## Email

Password-reset codes are sent by email. Each store's emails come from its **location email** when the Super Admin has
saved that mailbox (Tenants, Edit store, Location mailbox: server, port and app password; the password is stored
encrypted with `MAIL_SECRET_KEY` and never returned). Stores without a saved mailbox use the platform account from
`SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` and `MAIL_FROM`; the email shows the store's name and replies go to
the location email. **Send test email** in the same dialog checks that a store's mail works.

No paid provider is needed: Gmail with an app password (smtp.gmail.com, port 465) or the free tier of Brevo, Resend or
Mailjet is enough for reset codes. With nothing configured, `OTP_WEBHOOK_URL` is used if set; otherwise development
servers print the code in the log and production logs that it was not delivered.
