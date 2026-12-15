# Backup and restore

The live database (Supabase, `ap-south-1`) holds every shop's invoices, payments and stock ledger. Losing it, or a migration that damages it, can't be fixed from the code. This page covers what protects it and how to restore it.

## What protects the data

| Layer | What | Where |
|---|---|---|
| **1. Supabase backups** (main protection) | Daily backups; with the PITR add-on, restore to any second | Supabase dashboard → live project → Database → Backups. **Needs the Pro plan; the free plan has none.** |
| **2. Pre-migration dump** | CI takes an encrypted `pg_dump` of live right before `prisma migrate deploy`, only when migrations are pending, and keeps it for 14 days | GitHub → Actions → the run → Artifacts → `pre-migrate-<commit>` |
| **3. Manual dump** | Before any risky manual operation | Your machine (see below). Never commit it: `backups/` is git-ignored. |

### One-time setup

1. Supabase live project: move to **Pro** and turn on **Point in Time Recovery** (7 days is enough to start).
2. GitHub → Settings → Environments → `production` → add the secret **`BACKUP_PASSPHRASE`**: a long random string. Also keep it in the team's password manager, because without it the CI dumps can't be opened. If the secret is missing, CI warns and migrates without a dump.

## Restore

### A. With Supabase (preferred)

Supabase dashboard → live project → Database → Backups → pick the backup or the point in time → Restore. The project is unavailable for a few minutes. After the restore:

1. Check `select * from _prisma_migrations order by finished_at desc limit 5;`. If the restore went back past a migration, the next CI run applies it again.
2. Smoke-test: sign in, open the POS, charge a test bill on a test shop, and open Reports.

### B. From a CI pre-migration dump

```bash
# 1. Download the artifact from the GitHub Actions run and unzip it, giving pre-migrate.dump.enc
# 2. Decrypt (asks for BACKUP_PASSPHRASE)
openssl enc -d -aes-256-cbc -pbkdf2 -in pre-migrate.dump.enc -out pre-migrate.dump
# 3. Restore into STAGING first and check it there. DIRECT_URL = staging's direct (port 5432) URL
docker run --rm -i -e DIRECT_URL postgres:17 \
  pg_restore --clean --if-exists --no-owner --no-privileges -d "$DIRECT_URL" < pre-migrate.dump
# 4. Only after checking: the same command with live's DIRECT_URL, during a quiet hour (shops closed)
```

Before restoring live, put the shops in a known state: ask them to stop billing, or restore outside shop hours. Every bill charged after the dump was taken is lost by a full restore. If only one table is damaged, restore only that table with `pg_restore -t <table>` instead.

### C. Manual dump (before risky manual work)

```bash
docker run --rm -e DIRECT_URL postgres:17 sh -c 'pg_dump --format=custom --no-owner --no-privileges "$DIRECT_URL"' > backups/live-$(date +%F).dump
```

## Restore drill

Every quarter, restore the latest live backup into the **staging** project with method A or B, and run the smoke test. A backup that has never been restored is not a backup. Record the date here:

| Date | Method | Result |
|---|---|---|
| | | |

## Migrations that can't be undone

A rollback in Vercel puts back the old code, not the old schema. So migrations follow **expand → contract**:

1. **Expand:** add new columns or tables (nullable or with defaults). The old code keeps working.
2. Deploy the code that uses them.
3. **Contract:** drop old columns in a *later* release, once nothing reads them.

Never rename or drop a column in the same release that stops using it.
