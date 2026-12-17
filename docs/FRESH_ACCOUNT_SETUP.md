# Fresh setup on new GitHub, Vercel and Supabase accounts (AI runbook)

> **Give this file to an AI coding agent** (Claude Code, Cursor, Copilot, …) together with the repository.
> It explains the project, what has to change, which values are needed, and the exact steps and checks
> to get **both the API (`api/`) and the UI (`ui/`)** running on new accounts, for **production** and **staging**.
>
> **Fresh start:** no data is copied. The new databases start empty; the tables are created by Prisma
> migrations and the platform admin by the seed. Shops register again.
> (To copy old data instead, see `docs/ACCOUNT_MIGRATION.md`.)

---

## 1. For the AI agent: read this first

### 1.1 Goal

Move the project to a new GitHub account, a new Vercel account and a new Supabase account, so that:

- Pushing to `main` migrates the **new live** database and deploys API + UI to **production**.
- Pushing to `dev` migrates the **new staging** database and deploys API + UI to **staging** (fixed alias URLs).
- The UI talks to the new API, the API talks to the new database, and a shop can register, be approved and make a bill.

### 1.2 Project facts you need

| Fact | Detail |
|---|---|
| Monorepo | npm workspaces: `api/` (Express 5 + Prisma 7 + PostgreSQL), `ui/` (React 19 + Vite SPA), `packages/shared/` (used by both; must be built first: `npm run build:shared`). Node >= 22.12. |
| API on Vercel | One serverless function `api/api/index.js`, which loads the esbuild bundle `api/dist/bundle/vercel.cjs`. Settings (install/build commands, region `bom1`, `maxDuration`) are in `api/vercel.json`. |
| UI on Vercel | Static Vite build. Settings and security headers (CSP) in `ui/vercel.json`. `VITE_*` variables are **baked in at build time**: change one → redeploy the UI. |
| Branches | `main` = production, `dev` = staging. |
| CI/CD | `.github/workflows/ci.yml`: `check` (typecheck, lint, test, build) → `migrate` (`prisma migrate deploy` with the environment's `DIRECT_URL`) → `deploy` (API first, then UI, via Vercel CLI). Staging deploys are Vercel *preview* deploys aliased to fixed URLs (`staging_alias` in the workflow). |
| Vercel Git deploys | **Off** in both `vercel.json` (`git.deploymentEnabled: false`). Every deploy comes from GitHub Actions. Do not turn this on. |
| Two Vercel projects, two environments each | Production env vars = live, **Preview** env vars = staging. |
| Database | Supabase is used only as hosted PostgreSQL (no Supabase Auth, RLS, Storage, Edge Functions). Region must be **Mumbai `ap-south-1`** (same as Vercel `bom1`). |
| Env loading (API, local machine) | `api/src/config/load-env.ts`: `api/.env.local` (local DB) wins; `api/.env` = live; `api/.env.staging` = staging (used when `APP_ENV=staging`). Env schema: `api/src/config/env.ts`. |
| `clientid` header | Every `/api/v1` request from the UI carries `clientid` = `VITE_CLIENT_ID`; the API rejects it unless it equals `CLIENT_ID`. `CLIENT_ID` is **required** when `NODE_ENV=production`. |

### 1.3 Rules

1. **Never create or change tables in the Supabase dashboard**, Supabase CLI or MCP `apply_migration`. Tables are created only by Prisma migrations in `api/src/prisma/migrations` (they also create the `pg_trgm` extension).
2. **Never commit secrets** or `.env*` files (they are git-ignored). Never write real secret values into this file, commit messages, PRs or logs.
3. Don't edit any `dist/` folder (build output).
4. **Ask the human** for any value in section 2 you don't have. Don't invent URLs, IDs or passwords. You may generate `JWT_SECRET` and `CLIENT_ID` yourself (command in section 2).
5. Steps are marked **[HUMAN]** (needs a browser login, dashboard clicks or creating a token) or **[AGENT]** (you can do it from the terminal). For [HUMAN] steps, tell the human exactly what to click and what to send back.
6. After every step run its **✅ Check**. If a check fails, stop, show the error and fix it before going on.
7. Do `staging` (`dev`) fully first. Only merge `dev` → `main` (production) after staging works and the human agrees.

---

## 2. Inputs (collect these before starting)

Keep these in a password manager, not in the repo.

| # | Value | Who / where | Used in |
|---|---|---|---|
| 1 | New GitHub repo URL | [HUMAN] step 3.2 | `git remote` |
| 2 | **Live** `DATABASE_URL`: Supabase **Transaction pooler**, port **6543** | [HUMAN] step 3.1 | Vercel API (Production) |
| 3 | **Live** `DIRECT_URL`: Supabase **Session pooler**, port **5432** | [HUMAN] step 3.1 | GitHub secret `production`, local `api/.env` |
| 4 | **Staging** `DATABASE_URL` (port 6543) | [HUMAN] step 3.1 | Vercel API (Preview) |
| 5 | **Staging** `DIRECT_URL` (port 5432) | [HUMAN] step 3.1 | GitHub secret `staging`, local `api/.env.staging` |
| 6 | Vercel Team ID → `VERCEL_ORG_ID` | [HUMAN] step 3.3 | GitHub secrets |
| 7 | Vercel API Project ID → `VERCEL_PROJECT_ID_API` | [HUMAN] step 3.3 | GitHub secrets |
| 8 | Vercel UI Project ID → `VERCEL_PROJECT_ID_UI` | [HUMAN] step 3.3 | GitHub secrets |
| 9 | Vercel token → `VERCEL_TOKEN` (scoped to the new team) | [HUMAN] step 3.3 | GitHub secrets |
| 10 | Production API URL, e.g. `https://<name>-api.vercel.app` | step 3.3 | UI `VITE_API_URL` |
| 11 | Production UI URL, e.g. `https://<name>-ui.vercel.app` | step 3.3 | API `CORS_ORIGIN`, `APP_URL` |
| 12 | Staging API alias, e.g. `<name>-api-staging.vercel.app` (must be a free name) | [HUMAN] chooses | `ci.yml`, UI `VITE_API_URL` (Preview) |
| 13 | Staging UI alias, e.g. `<name>-ui-staging.vercel.app` | [HUMAN] chooses | `ci.yml`, API `CORS_ORIGIN` (Preview) |
| 14 | `JWT_SECRET` live, `JWT_SECRET` staging (different, ≥ 32 chars) | [AGENT] generates | Vercel API |
| 15 | `CLIENT_ID` live, `CLIENT_ID` staging | [AGENT] generates | Vercel API + UI |
| 16 | Platform admin email + password (password ≥ 12 chars, not an example value like `change-me`) | [HUMAN] | seed (`SEED_PLATFORM_ADMIN_*`) |
| 17 | Optional: SMTP (`SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`), `PLATFORM_ADMIN_NOTIFY_EMAIL` | [HUMAN] | Vercel API |
| 18 | Optional: `SENTRY_DSN` (API), `VITE_SENTRY_DSN` (UI), `VITE_APP_NAME`, `VITE_CONTACT_EMAIL`, `APP_NAME` | [HUMAN] | Vercel |
| 19 | `BACKUP_PASSPHRASE` (live only, long random string). The human keeps a copy in the password manager: it is the only way to open the encrypted backup CI takes before each live migration (`docs/BACKUP_AND_RESTORE.md`) | [AGENT] generates | GitHub secret `production` |

Generate secrets (run once per value):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"   # JWT_SECRET
node -e "console.log(require('crypto').randomUUID())"                     # CLIENT_ID
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))" # BACKUP_PASSPHRASE
```

**Database URL format** (Supabase gives these under **Connect**; keep `sslmode=require`):

```text
DATABASE_URL=postgresql://postgres.<project-ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:6543/postgres?pgbouncer=true&sslmode=require
DIRECT_URL=postgresql://postgres.<project-ref>:<password>@aws-0-ap-south-1.pooler.supabase.com:5432/postgres?sslmode=require
```

URL-encode special characters in the password (`@` → `%40`, `#` → `%23`, `/` → `%2F`). Don't use the "Direct connection" host (`db.<ref>.supabase.co`): it is IPv6-only and GitHub runners and most PCs can't reach it.
If the old URLs used `sslmode=verify-full&sslrootcert=certs/supabase-ca.crt`, download the new project's certificate (Supabase → Project Settings → Database → SSL Configuration) and replace `api/certs/supabase-ca.crt` if it differs; otherwise just use `sslmode=require`.

---

## 3. Steps

### 3.1 Supabase [HUMAN]

1. New Supabase account → create an organization → create **two projects**, both in region **South Asia (Mumbai) `ap-south-1`**:
   - `<name>-live`
   - `<name>-staging`
2. Save each project's database password.
3. For each project: **Connect** → copy the **Transaction pooler** URL (port 6543) and the **Session pooler** URL (port 5432). These are inputs 2–5.
4. Do **not** create any tables.
5. Put the **live** project on the **Pro** plan and turn on **Point-in-Time Recovery** (Project Settings → Add-ons). This is the main backup of the shops' bills; the free plan has no usable backups. Staging can stay on the free plan.

✅ Check [AGENT]: both direct URLs connect:

```bash
cd api
DIRECT_URL="<live DIRECT_URL>"    npx prisma migrate status   # connects and lists migrations "not yet applied"
DIRECT_URL="<staging DIRECT_URL>" npx prisma migrate status   # same (a connection error means a wrong URL)
```

(Tip: set the value inline only in your shell; don't save it to a committed file.)

### 3.2 GitHub [HUMAN] + [AGENT]

1. [HUMAN] Create an **empty private** repository in the new account (no README, no .gitignore, no licence). Enable **Actions** (Settings → Actions → Allow all actions).
2. [AGENT] Point the local repo at it and push both branches:

   ```bash
   git remote set-url origin https://github.com/<new-account>/<repo>.git
   git push -u origin main
   git push -u origin dev
   ```

   The first CI runs will fail at `migrate`/`deploy` until steps 3.3–3.6 are done. That is expected.

✅ Check: `git remote -v` shows the new URL; the new repo shows `main` and `dev`.

### 3.3 Vercel projects [HUMAN]

1. New Vercel account → create a **team**. Use the **Pro** plan (the app is commercial; Hobby is non-commercial only).
2. **Add New → Project → Import** the new GitHub repo, **API project**:
   - Name: e.g. `<name>-api` · **Root Directory: `api`** · Framework Preset: **Other** · leave build/install commands empty (`api/vercel.json` sets them).
3. Import the same repo again, **UI project**:
   - Name: e.g. `<name>-ui` · **Root Directory: `ui`** · Framework Preset: **Vite**.
4. In **both** projects → Settings:
   - Build and Deployment → Root Directory → **"Include files outside of the Root Directory in the Build Step": ON** (needed for `packages/shared`).
   - Build and Deployment → **Node.js Version: 22.x** or newer.
   - **Deployment Protection → Vercel Authentication: OFF** (otherwise the staging UI can't call the staging API).
5. Send the agent: Team ID (Team → Settings → General), both Project IDs (Project → Settings → General), a **token** (Account Settings → Tokens, scope = the new team), and the two production URLs.

✅ Check [AGENT]:

```bash
npx vercel@latest whoami --token=<VERCEL_TOKEN>          # prints the new account
npx vercel@latest project ls --token=<VERCEL_TOKEN> --scope=<team-slug>   # lists both projects
```

### 3.4 Vercel environment variables [AGENT or HUMAN]

Add in each project → Settings → Environment Variables, or with the CLI from the linked folder (`vercel link` first, see 3.6):

```bash
cd api && printf '%s' "<value>" | vercel env add DATABASE_URL production
cd api && printf '%s' "<value>" | vercel env add DATABASE_URL preview
```

**API project (`api`)**

| Variable | Production (live) | Preview (staging) |
|---|---|---|
| `NODE_ENV` | `production` | `production` |
| `DATABASE_URL` | input 2 (live, 6543) | input 4 (staging, 6543) |
| `DB_POOL_MAX` | `2` | `2` |
| `JWT_SECRET` | input 14 (live) | input 14 (staging) |
| `JWT_EXPIRES_IN` | `15m` | `15m` |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | `7` |
| `CLIENT_ID` | input 15 (live) | input 15 (staging) |
| `CORS_ORIGIN` | production UI URL (input 11) | `https://` + staging UI alias (input 13) |
| `APP_URL` | production UI URL | staging UI URL |
| `APP_TIMEZONE` | `Asia/Kolkata` | `Asia/Kolkata` |
| `APP_NAME` | product name | product name |
| `LOG_LEVEL` | `info` | `info` |
| `SWAGGER_ENABLED` | `false` (or `true` to keep `/docs`) | `true` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | optional (without `SMTP_HOST` emails only go to the log) | optional |
| `PLATFORM_ADMIN_NOTIFY_EMAIL` | optional | optional |
| `SENTRY_DSN`, `SENTRY_ENVIRONMENT` | optional, `production` | optional, `preview` |

`DIRECT_URL` is not needed on Vercel (only migrations use it, and CI has its own). `CORS_ORIGIN` must be the exact origin: `https://…`, no trailing slash, no path.

**UI project (`ui`)**: redeploy after any change.

| Variable | Production | Preview |
|---|---|---|
| `VITE_API_URL` | production API URL + `/api/v1` (e.g. `https://<name>-api.vercel.app/api/v1`) | `https://<staging API alias>/api/v1` |
| `VITE_CLIENT_ID` | **= API `CLIENT_ID` (live)** | **= API `CLIENT_ID` (staging)** |
| `VITE_APP_NAME` | product name (optional) | same |
| `VITE_CONTACT_EMAIL` | optional | optional |
| `VITE_SENTRY_DSN` | optional | optional |

✅ Check: `vercel env ls` in `api/` and `ui/` shows every variable for both Production and Preview; `VITE_CLIENT_ID` = `CLIENT_ID` for each environment.

### 3.5 GitHub environments and secrets [AGENT or HUMAN]

New repo → Settings → **Environments**:

| Environment | Deployment branch rule | Secrets |
|---|---|---|
| `production` | Selected branches → `main` | `DIRECT_URL` = **live** session pooler (input 3), `VERCEL_TOKEN`, `VERCEL_ORG_ID`, `VERCEL_PROJECT_ID_API`, `VERCEL_PROJECT_ID_UI`, `BACKUP_PASSPHRASE` (input 19) |
| `staging` | Selected branches → `dev` | `DIRECT_URL` = **staging** session pooler (input 5), same four Vercel values |

The names must be exactly these (`.github/workflows/ci.yml` reads them). With the `gh` CLI (logged in to the new account):

```bash
gh secret set DIRECT_URL            --env staging    --body "<staging DIRECT_URL>"
gh secret set VERCEL_TOKEN          --env staging    --body "<token>"
gh secret set VERCEL_ORG_ID         --env staging    --body "<team id>"
gh secret set VERCEL_PROJECT_ID_API --env staging    --body "<api project id>"
gh secret set VERCEL_PROJECT_ID_UI  --env staging    --body "<ui project id>"
# repeat with --env production and the LIVE DIRECT_URL, then:
gh secret set BACKUP_PASSPHRASE     --env production --body "<input 19>"
```

(Create the environments first in the web UI, or with `gh api -X PUT repos/<owner>/<repo>/environments/staging`.)

✅ Check: `gh secret list --env staging` lists the five names; `gh secret list --env production` lists those five plus `BACKUP_PASSPHRASE`. Without it CI still migrates live, but only with a warning and no backup.

### 3.6 Code and local files [AGENT]

Work on the `dev` branch.

1. **`.github/workflows/ci.yml`**: in the `deploy` job matrix, set both `staging_alias` values to inputs 12 and 13, and update the two staging URLs in the comment at the top of the file.
2. **`CLAUDE.md`**: replace the old staging URLs (`erp-software-ui-staging.vercel.app`, `erp-software-api-staging.vercel.app`) and the Vercel project names (`erp-software-api`, `erp-software-ui`) with the new ones.
3. **`ui/vercel.json`**: no change while the API is on `*.vercel.app` (CSP `connect-src` already allows `https://*.vercel.app`). If the API ever gets a custom domain, add it to `connect-src`.
4. **Re-link the Vercel CLI** (the `.vercel` folders, git-ignored, point to the old projects):

   ```bash
   rm -rf api/.vercel ui/.vercel
   vercel login                  # the NEW account
   (cd api && vercel link)       # new team → API project
   (cd ui && vercel link)        # new team → UI project
   ```

5. **Local env files** (git-ignored, never commit):
   - `api/.env` (live, used by `npm run live …`): `NODE_ENV=production`, new live `DATABASE_URL` + `DIRECT_URL`, live `JWT_SECRET`, `CLIENT_ID`, `SEED_PLATFORM_ADMIN_EMAIL`, `SEED_PLATFORM_ADMIN_PASSWORD`.
   - `api/.env.staging`: same keys with the **staging** values.
   - `api/.env.local` (your local PostgreSQL): unchanged.
   - `ui/.env`: unchanged for local work (`VITE_API_URL=http://localhost:8000/api/v1`).
   Use `api/.env.example` / `ui/.env.example` as the template.
6. Run the checks and commit:

   ```bash
   npm install
   npm run typecheck && npm run lint && npm test
   git add .github/workflows/ci.yml CLAUDE.md
   git commit -m "chore: move to new GitHub, Vercel and Supabase accounts"
   ```

✅ Check: `git show --stat HEAD` shows only `ci.yml` and `CLAUDE.md`; `git status` shows no `.env*` files staged.

### 3.7 Create the tables and the platform admin [AGENT]

CI runs `prisma migrate deploy` on every push, but the **seed** (platform admin) is manual. Running migrate locally first is harmless and lets you seed right away:

```bash
npm run build:shared

# staging
npm run db:deploy:staging -w @erp-software/api
npm run db:seed:staging  -w @erp-software/api

# live
npm run db:deploy:live -w @erp-software/api
npm run live -w @erp-software/api -- npx prisma db seed
```

The seed creates the platform admin from `SEED_PLATFORM_ADMIN_EMAIL` / `SEED_PLATFORM_ADMIN_PASSWORD`. With `NODE_ENV=production` it never creates the demo shop.

✅ Check:

```bash
npm run staging -w @erp-software/api -- npx prisma migrate status   # "Database schema is up to date!"
npm run live    -w @erp-software/api -- npx prisma migrate status   # "Database schema is up to date!"
```

### 3.8 Deploy and test staging, then production [AGENT] + [HUMAN]

1. `git push origin dev`, then watch: `gh run watch` (jobs `check` → `migrate` → `deploy (api)` → `deploy (ui)`, all green).
2. Test staging:

   ```bash
   curl -s https://<staging API alias>/api/v1/health      # success: true, timezone "Asia/Kolkata"
   curl -s https://<staging API alias>/api/v1/health/db   # database OK
   ```

3. [HUMAN] Open `https://<staging UI alias>`:
   - `/` shows the public landing page.
   - Sign in at `/login` with the platform admin email/password → `/admin` opens.
   - Register a test shop (sign-up), approve it in `/admin`, sign in as its owner (the app opens at `/dashboard`), add an item and a customer, open a shift, make a bill and press **Complete and print**.
4. When staging works and the human agrees, ship to production:

   ```bash
   git checkout main && git pull && git merge dev && git push origin main
   gh run watch
   ```

5. Repeat checks 2–3 on the production URLs. Then the human tells the shops the new address; everyone registers again (fresh start, no old data).

✅ Check: both environments pass health, health/db, admin login and a test bill.

---

## 4. Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| Browser console: CORS error | API `CORS_ORIGIN` ≠ the UI origin | Set it to the exact UI URL (`https://…`, no trailing slash) for that environment, redeploy the API. |
| Every request fails with a client id / `clientid` error | `VITE_CLIENT_ID` ≠ `CLIENT_ID` | Make them equal for that environment, redeploy **both**. |
| UI still calls the old or localhost API | `VITE_*` are baked in at build time | Fix `VITE_API_URL` for that environment, redeploy the UI. |
| API function crashes: "Invalid environment configuration" | Missing/invalid var (`DATABASE_URL`, `JWT_SECRET` < 32 chars, `CLIENT_ID` missing in production) | See Vercel function logs; fix the var in `api/src/config/env.ts` terms. |
| `migrate` job fails: can't reach database | Wrong `DIRECT_URL` secret, direct (IPv6) host used, or password not URL-encoded | Use the **session pooler** (5432) URL in the environment secret. |
| `/health/db` fails, `/health` works | Wrong `DATABASE_URL` on Vercel, or missing `pgbouncer=true` with the 6543 pooler | Use the transaction pooler URL with `?pgbouncer=true&sslmode=require`. |
| Build fails: can't find `@erp-software/shared` | "Include files outside of the Root Directory" is off | Turn it on in both projects. |
| `vercel alias set` fails | Alias name already taken | Choose another name, update `ci.yml` and `CORS_ORIGIN`/`VITE_API_URL` (Preview). |
| `deploy` job: project not found / forbidden | Token not scoped to the new team, or wrong `VERCEL_ORG_ID`/project IDs | Recreate the token for the team; recheck secrets. |
| Staging UI gets 401 page from Vercel | Deployment Protection is on | Turn off Vercel Authentication in both projects. |
| Shop owner gets `BUSINESS_PENDING` | New shops start pending | Approve the shop in `/admin`. |
| Seed refuses the password | < 12 chars or an example value | Use a strong password in `SEED_PLATFORM_ADMIN_PASSWORD`. |

---

## 5. Final report (agent → human)

When done, report:

- [ ] New repo URL; `main` and `dev` pushed
- [ ] Supabase live + staging: migrations applied, platform admin seeded
- [ ] Vercel: both projects, env vars for Production and Preview
- [ ] GitHub: `staging` environment with five secrets, `production` with six (incl. `BACKUP_PASSPHRASE`)
- [ ] Supabase live on Pro with Point-in-Time Recovery on
- [ ] `ci.yml` and `CLAUDE.md` updated and committed
- [ ] Staging: CI green, health + health/db OK, admin login OK, test bill OK
- [ ] Production: same
- [ ] Production and staging URLs (API + UI)

## 6. After the switch: old accounts [HUMAN]

Once the new production has run fine for a week or two:

- Old Vercel: delete the old projects and old tokens.
- Old Supabase: pause, later delete, the old projects (take a final `pg_dump` first if you might ever need the old data).
- Old GitHub repo: remove its environment secrets and **Archive** it.
- Rotate anything that was shared with the old setup (SMTP password, Sentry DSN).
