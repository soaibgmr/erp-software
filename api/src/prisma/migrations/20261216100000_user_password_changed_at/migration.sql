-- Access tokens issued before a password change or reset are refused (AuthMiddleware), as for platform admins.
ALTER TABLE "users" ADD COLUMN "password_changed_at" TIMESTAMPTZ(3);
