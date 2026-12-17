# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Overview

ERP Software: POS billing, customers' dues, inventory and GST reports for multi-branch automobile parts shops in India. Workshop/job cards were deliberately removed; don't add them back without asking. **Purchasing is back** (owner's decision, 2026-12-16; it had been removed on 2026-11-10): suppliers, purchase bills, debit notes, supplier payments and ledger, purchase orders, average cost and the purchase/ITC/profit reports (`features/purchases`, API modules `suppliers`, `purchases`, `purchase-orders`). The **Order list** (Inventory → Order list: items added when they run out, or by hand; print / Excel) feeds purchase orders through **Create purchase order**. **E-invoice (IRN) and e-way bill** (`api/src/modules/e-invoice`, UI `features/einvoice`) go through a GST provider interface (`IGspProvider`, picked by `EINVOICE_PROVIDER`: `none` or `sandbox`, which makes TEST IRNs only); a real GSP is a new provider class. The shop turns it on with `einvoiceEnabled` (Settings → Billing & tax) and needs `einvoice.manage`. Work is planned in seven phases; each phase gets a short plan and the owner's OK before coding. An npm-workspaces monorepo:

| Folder | What |
|---|---|
| `api/` | Express 5 + Prisma 7 + PostgreSQL REST API. **Read `api/CLAUDE.md` before touching the API**: it documents the module layout, DI rules, request pipeline, stock ledger and POS/invoice flows in detail. |
| `ui/` | React 19 + Vite + Tailwind 4 SPA (TanStack Query, React Hook Form, react-router). |
| `packages/shared/` | `@erp-software/shared`: zod schemas, permission catalog, GST/pricing engine, money/quantity helpers, Indian formatting. Used by both api and ui. |
| `docs/` | `PRD.md`, `DEVELOPMENT_PLAN.md`, `DESIGN_PATTERNS.md` (where each pattern applies), `DESIGN_SYSTEM.md` (tokens, components, print layout), `BACKUP_AND_RESTORE.md` (backups, restore, expand/contract migrations). Parts of DESIGN_PATTERNS describe planned work (job cards, outbox worker, Zustand); check the code before assuming something exists. |

## Commands

Run from the repo root (Node >= 22.12):

```bash
npm install
npm run build:shared      # REQUIRED first: api and ui import @erp-software/shared from its dist/
npm run dev:api           # http://localhost:8000, Swagger at /docs
npm run dev:ui            # http://localhost:5173
npm run typecheck         # builds shared, then tsc in every workspace
npm run lint              # oxlint (config: .oxlintrc.json)
npm test                  # builds shared, then vitest in every workspace (no database needed)
npm run build
npm run format            # prettier
```

Single workspace / single test:

```bash
npm test -w @erp-software/api                                    # or @erp-software/ui, @erp-software/shared
cd api && npx vitest run src/modules/phase3.service.test.ts    # one file
cd api && npx vitest run -t "sells on credit"                  # tests matching a name
```

**Env files (API):** `api/.env.local` = your machine (local PostgreSQL), `api/.env` = live (Supabase, `NODE_ENV=production`). `api/.env.staging` = staging (a separate Supabase project), loaded only with `APP_ENV=staging`: `npm run db:deploy:staging -w @erp-software/api`, `db:seed:staging`, or `npm run staging -w @erp-software/api -- <command>`. `src/config/load-env.ts` loads `.env.local` first, so it wins locally; real environment variables beat both. To run a command against live from your machine, use `npm run live -w @erp-software/api -- <command>` (e.g. `npm run db:deploy:live -w @erp-software/api`), which sets `APP_ENV=live` and skips `.env.local`.

**Supabase (live and staging):** only used as a hosted PostgreSQL; staging is its own Supabase project in the same region as live. Tables are changed **only** through Prisma migrations (`npm run db:deploy:live -w @erp-software/api`), never the Supabase dashboard, Supabase CLI migrations or MCP `apply_migration`, so live always matches `api/src/prisma/migrations`. The app does its own auth (JWT) and permission checks in the API; it does not use Supabase Auth, RLS, Storage or Edge Functions. The installed `.claude/skills/supabase*` skills are general Supabase guidance; this rule wins where they differ.

Database (API workspace): `npm run db:migrate -w @erp-software/api`, `db:generate`, `db:seed`, `db:deploy`, `db:studio`. First run: copy `api/.env.example` → `api/.env` and `ui/.env.example` → `ui/.env`. `VITE_CLIENT_ID` must equal the API's `CLIENT_ID`, because every `/api/v1` request carries a `clientid` header.

**Deploy (Vercel, from GitHub `main`):** two Vercel projects on one repo, `erp-software-api` (Root Directory `api`) and `erp-software-ui` (Root Directory `ui`), both with "Include source files outside of the Root Directory" on. Settings live in `api/vercel.json` and `ui/vercel.json` (install and build run from the repo root, shared is built first). The API runs as one function, `api/api/index.js`, which loads `api/dist/bundle/vercel.cjs`: `npm run bundle -w @erp-software/api` uses esbuild to turn the tsc output (`src/vercel.ts` → app) into one CommonJS file, because Vercel's Node runtime cannot `require()` ES-module-only packages (inversify, shared). Prisma and `pg` stay external; Swagger UI at `/docs` loads its JS/CSS from jsDelivr (`src/docs/docs.routes.ts`), because the function only ships files that code `require()`s. To reproduce Vercel locally: `node --no-experimental-require-module -e "require('./api/index.js')"` from `api/`. `src/server.ts` is only for local/long-running hosts. Env vars are set in the Vercel dashboard, not files: API uses the Supabase transaction pooler (port 6543) with `DB_POOL_MAX=2` and `CORS_ORIGIN` = the UI URL; UI needs `VITE_API_URL` and `VITE_CLIENT_ID` (inlined at build time, so redeploy after changing them). Error monitoring is optional: `SENTRY_DSN` (API, `src/config/monitoring.ts`, reports only 500s) and `VITE_SENTRY_DSN` (UI, `lib/monitoring.ts`, reports screen crashes from `RouteError`); both send no headers, bodies or personal data. The API runs in `bom1` (Mumbai), next to the Supabase databases (live and staging, both `ap-south-1`) and close to the shops in India; keep the API and the databases in the same region, or every query pays a cross-region round trip. Vercel never runs migrations; the CI/CD workflow below does, before deploying (`npm run db:deploy:live -w @erp-software/api` still works for a manual run).

**Two environments:** `main` = **production**, `dev` = **staging** (https://erp-software-ui-staging.vercel.app, API https://erp-software-api-staging.vercel.app). Staging uses the same two Vercel projects: it is their **Preview** environment, so staging settings are the Preview-scoped env vars (own `DATABASE_URL`/`DIRECT_URL` to the staging Supabase project, own JWT secrets, `CORS_ORIGIN`/`APP_URL` = the staging UI URL; UI `VITE_API_URL` = the staging API URL). Vercel Authentication (deployment protection) is off on both projects so the staging UI can call the staging API. Ship by merging `dev` → `main`.

**CI/CD** (`.github/workflows/ci.yml`): every PR and every push to `main` or `dev` runs `npm ci`, `typecheck`, `lint`, `test`, `build`. A push to `main` that passes then runs `prisma migrate deploy` against live and deploys the API, then the UI, with `vercel deploy --prod`; a push to `dev` does the same against the staging database with a preview `vercel deploy` and `vercel alias set` to the fixed staging URLs. Each job picks the GitHub environment from the branch (`production` or `staging`), and each environment has its own secrets (`DIRECT_URL`, `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_API`, `VERCEL_PROJECT_ID_UI`), so `dev` can never migrate live. `ui/vercel.json` sets the UI's security headers; its CSP `connect-src` allows `https://*.vercel.app` (the API) and `https://*.sentry.io`, so **add the API's domain there if it ever moves to a custom domain**. Vercel's own Git deploys are off for every branch (`git.deploymentEnabled: false` in both `vercel.json`), so every deployment comes from CI and migrations always run first.

**After editing `packages/shared/src`, rebuild it** (`npm run build:shared`). The api and ui resolve the package's `dist/`, so they keep seeing the old code until it is rebuilt. `dist/` folders in every workspace are build output; never edit them.

## Multi-company (multi-tenant)

The product is sold to many shops; each company's data is fully separate (decided 2026-11-10).
- **`Business` is the tenant.** Every table that isn't tied to a branch carries `business_id` (users, roles, settings, customers, items, barcodes, catalog masters, labour services, audit logs, outbox). Branch-scoped tables (invoices, payments, stock, shifts, credit notes, number series) are separated through their branch, because a branch belongs to one business.
- **Every repository method on company data takes `businessId` as its first argument** and filters by it; services pass `auth.businessId`. A missing filter is then a compile error, so keep new methods in that shape. Raw SQL on items or customers without a branch filter must add `business_id = …`.
- `AuthContext.branchIds` of an **owner** holds every branch of *their* business (filled in `AuthMiddleware`), so `canAccessBranch` never crosses companies.
- **Sign-up:** `POST /auth/register` creates a `PENDING` business with its own copy of the system roles, a `MAIN` branch and the owner (`provisionBusiness`, shared with the seed). Users of a shop that isn't `ACTIVE` get 403 `BUSINESS_PENDING` / `BUSINESS_SUSPENDED` / `BUSINESS_REJECTED`, checked on every request.
- **Two kinds of login:** shop users (mobile number or email + password; mobile and email are unique across all shops) and the **platform admin** (`platform_admins` table, `/api/v1/platform/*`, UI at `/admin`; there is one login page, `/login`, whose "Username" box takes a mobile number or email and falls back to the platform login for an email that isn't a shop account), who approves, rejects and suspends shops and never sees shop data. The console (`features/platform`) has Shops (status count cards from `GET /platform/summary`, a details panel per shop), Demo requests and Account (`/admin/account`: change password, which signs out the admin's other devices). Platform tokens carry `aud: "platform"`; each side rejects the other's tokens.
- **Email** goes through one shared service, `IMailService` (`TYPES.MailService`, `api/src/modules/mail`), with templates in `mail.templates.ts`. SMTP via the `SMTP_*` env vars; without `SMTP_HOST`, emails are written to the API log (locally, that is how you open verify and reset links). Use it for future emails too (invoices, receipts, reminders).

## Cross-workspace architecture

- **One source of truth in shared.** The same zod schemas validate API requests (`validate()` middleware) and UI forms (`zodResolver`). `priceCart` (`pricing.ts`) prices the POS cart in the browser and the invoice on the server, so the totals always match. Permissions (`permissions.ts`), status enums and their labels (`INVOICE_STATUS_LABELS`, `PAYMENT_METHOD_LABELS`, …), document number series (`documents.ts`) and report definitions (`REPORTS`) all live there. Change them in shared and both sides follow.
- **Money and quantities.** Calculations use integer paise (`money.ts`) and integer thousandths for quantity (`quantity.ts`). The API sends money as 2-decimal strings and quantity as 3-decimal strings. Format only for display, with `formatINR`.
- **API contract.** Every response is an envelope: `{ success, data, meta? }` or `{ success: false, error: { code, message, details? } }`. `ui/src/lib/api-client.ts` unwraps it, adds the `clientid`, Bearer token and `x-branch-id` headers, turns errors into `ApiError` (whose `fieldErrors` map server field errors onto forms), and rotates the refresh token once on a 401. UI DTO types are hand-written in `ui/src/lib/types.ts`; update them when an API DTO changes.
- **Branch scope.** Most data belongs to a branch (and every branch to one business). The UI sends the selected branch as `x-branch-id` (from `useAuth().branch`). Branch-scoped query keys include the branch id.
- **Time zone.** Day boundaries, financial year (April–March), due dates and report periods use `APP_TIMEZONE` (default `Asia/Kolkata`; helpers in `api/src/utils/time.ts`). The UI reads it from `GET /api/v1/health`.

## UI structure (`ui/src`)

- `app/`: router (print routes render outside the app shell), `AppShell`, `auth.tsx` (`useAuth`, `can(permission)` for permission-aware UI), `hotkeys.ts` (`useHotkey`), command palette, nav.
- `features/<module>/`: each feature owns its `api.ts` (TanStack Query hooks plus query-key factories such as `salesKeys`; mutations invalidate the related keys), its pages and its components. `features/pos` is the billing screen (cart in `cart.ts`, payment dialog in `Dialogs.tsx`, keyboard shortcuts in `shortcuts.ts`). `features/print` holds the A4/A5/thermal print views. `features/dev` is the component gallery at `/dev/components` (registered only in `vite dev`, left out of production builds).
- `components/ui/`: design-system primitives (`Button`, `Field`, `Modal`, `DataTable`, `States`, `Toast`, …). Use the tokens from `DESIGN_SYSTEM.md` and `styles/`, not hex values. Yellow (`accent`) is reserved for the one money action on a screen.
- **Public landing page** (`features/home/LandingPage.tsx`) renders at `/` for everyone, signed in or not (a public route in `router.tsx`); signed in, its header shows **Open app** (`useAppHome()` in `features/home/app-home.ts`: `/dashboard` for shop users, `/admin` for the platform admin). The app itself starts at `/dashboard`; log in and sign-up send signed-in users there (or to `/admin`). Its "Book a quick demo" form (`DemoRequestSection.tsx`) posts to the public `POST /platform/demo-requests`; the platform admin sees requests at `/admin/demo-requests` and gets an email at `PLATFORM_ADMIN_NOTIFY_EMAIL`. Only claim features the app really has.
- **User manual** at `/help` (`features/help/`): the content is data in `help-content.ts`, using the exact on-screen labels. Update it when a screen, label or rule changes.
- Product name and public contact come from `lib/brand.ts` (`VITE_APP_NAME`, `VITE_CONTACT_EMAIL`).
- Import alias: `@/` → `ui/src`.
- **react-doctor** (`npx react-doctor@latest`, config `ui/doctor.config.json`) should report no issues. Three rules are off on purpose: the two complexity/size rules (splitting the big pages is deferred) and `auth-token-in-web-storage` (both logins keep their token in localStorage by design). Keep component files exporting only components; put helpers and constants in a sibling `.ts` file (Fast Refresh). Suppress a false positive with `// react-doctor-disable-next-line <rule>` plus a one-line reason.

## Cost visibility

`cost.view` gates every cost figure (purchase price, average cost, last purchase rate, margin, profit). The API strips those fields with `hideCost(auth, data)` (`api/src/common/cost-visibility.ts`) in the item and stock controllers, reports with `permission` set in `REPORTS` are refused without it, and the UI hides them with `can("cost.view")` (item cost fields are optional in `ui/src/lib/types.ts`). Any new response carrying cost must go through `hideCost`.

## UI wording

Users are shop owners and counter staff, not accountants. Prefer plain business words in labels and messages:
- An unpaid balance is **"Dues"** or **"Pay later"**, not "credit". The customer limits are **"Maximum dues allowed"**, **"Days to clear dues"** and **"Can still owe"**. The code and API still use `credit*` names (`CREDIT` payment mode, `creditLimit`, `credit.override`); only the visible text changed.
- Cash handed over is **"Cash received"**, not "tendered".
- What the shop owes suppliers is **"You owe"** / **"Supplier dues"**; a debit note is shown as a **return** ("Return goods"), with its DN number.
- **"Credit note"** stays as is: it is the GST document name.
