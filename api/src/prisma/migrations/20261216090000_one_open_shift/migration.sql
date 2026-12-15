-- One open shift per user per branch. The app checks before opening, but a double click could get
-- two inserts past that check, and payments would then split between two drawers.
-- A partial unique index, which schema.prisma can't express: if `prisma migrate dev` ever proposes
-- dropping "shifts_one_open_per_user_key", delete those lines from the generated migration.
-- If live already has duplicate open shifts, the index is skipped with a notice instead of failing the
-- deploy; close the extra shifts (Shifts screen) and create the index by hand with the statement below.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM shifts WHERE status = 'OPEN' GROUP BY branch_id, user_id HAVING COUNT(*) > 1
  ) THEN
    RAISE NOTICE 'shifts_one_open_per_user_key not created: some users have more than one open shift';
  ELSE
    CREATE UNIQUE INDEX "shifts_one_open_per_user_key" ON "shifts" ("branch_id", "user_id") WHERE "status" = 'OPEN';
  END IF;
END $$;
