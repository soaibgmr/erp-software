-- Optional vehicle number on a bill (full registration or just the last digits), searchable in Invoices.
ALTER TABLE "invoices" ADD COLUMN "vehicle_number" VARCHAR(15);

-- pg_trgm is enabled by phase2_inventory; a trigram index serves "contains" searches like "4412".
CREATE INDEX "invoices_vehicle_number_trgm_idx" ON "invoices" USING GIN ("vehicle_number" gin_trgm_ops);
