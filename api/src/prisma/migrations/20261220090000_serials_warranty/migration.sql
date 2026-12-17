-- Phase 4: serial numbers, warranty claims, old-part exchange and scrap items.
-- CreateEnum
CREATE TYPE "serial_status" AS ENUM ('IN_STOCK', 'SOLD', 'IN_CLAIM', 'REPLACED', 'RETURNED', 'SCRAPPED');

-- CreateEnum
CREATE TYPE "warranty_claim_status" AS ENUM ('OPEN', 'SENT_TO_SUPPLIER', 'REPLACED', 'REJECTED', 'CLOSED');

-- AlterEnum
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'WARRANTY_CLAIM';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "stock_movement_type" ADD VALUE IF NOT EXISTS 'EXCHANGE_IN';
ALTER TYPE "stock_movement_type" ADD VALUE IF NOT EXISTS 'EXCHANGE_CANCEL';
ALTER TYPE "stock_movement_type" ADD VALUE IF NOT EXISTS 'WARRANTY_REPLACEMENT';

-- AlterTable
ALTER TABLE "items" ADD COLUMN     "is_scrap" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "track_serials" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "warranty_months" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "item_serials" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "serial" VARCHAR(40) NOT NULL,
    "status" "serial_status" NOT NULL,
    "branch_id" UUID,
    "invoice_id" UUID,
    "invoice_line_id" UUID,
    "customer_id" UUID,
    "sold_at" TIMESTAMPTZ(3),
    "warranty_until" DATE,
    "replaces_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "item_serials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "invoice_exchanges" (
    "id" UUID NOT NULL,
    "invoice_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "description" VARCHAR(200) NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "value" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "invoice_exchanges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "warranty_claims" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "status" "warranty_claim_status" NOT NULL DEFAULT 'OPEN',
    "serial_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "customer_id" UUID,
    "invoice_id" UUID,
    "complaint" VARCHAR(500) NOT NULL,
    "in_warranty" BOOLEAN NOT NULL,
    "out_of_warranty_reason" VARCHAR(200),
    "supplier_id" UUID,
    "sent_at" TIMESTAMPTZ(3),
    "replacement_serial_id" UUID,
    "resolution" VARCHAR(300),
    "resolved_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "warranty_claims_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "item_serials_business_id_serial_idx" ON "item_serials"("business_id", "serial");

-- CreateIndex
CREATE INDEX "item_serials_invoice_id_idx" ON "item_serials"("invoice_id");

-- CreateIndex
CREATE INDEX "item_serials_customer_id_idx" ON "item_serials"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "item_serials_business_id_item_id_serial_key" ON "item_serials"("business_id", "item_id", "serial");

-- CreateIndex
CREATE INDEX "invoice_exchanges_invoice_id_idx" ON "invoice_exchanges"("invoice_id");

-- CreateIndex
CREATE INDEX "warranty_claims_business_id_status_idx" ON "warranty_claims"("business_id", "status");

-- CreateIndex
CREATE INDEX "warranty_claims_serial_id_idx" ON "warranty_claims"("serial_id");

-- CreateIndex
CREATE UNIQUE INDEX "warranty_claims_branch_id_number_key" ON "warranty_claims"("branch_id", "number");

-- AddForeignKey
ALTER TABLE "item_serials" ADD CONSTRAINT "item_serials_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_serials" ADD CONSTRAINT "item_serials_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_serials" ADD CONSTRAINT "item_serials_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_exchanges" ADD CONSTRAINT "invoice_exchanges_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoice_exchanges" ADD CONSTRAINT "invoice_exchanges_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_serial_id_fkey" FOREIGN KEY ("serial_id") REFERENCES "item_serials"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warranty_claims" ADD CONSTRAINT "warranty_claims_replacement_serial_id_fkey" FOREIGN KEY ("replacement_serial_id") REFERENCES "item_serials"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Warranty permissions for the existing system roles (new shops get them from SYSTEM_ROLES).
UPDATE "roles" SET "permissions" = ARRAY(
  SELECT DISTINCT p FROM unnest("permissions" || ARRAY['warranty.view', 'warranty.manage']::varchar[]) AS p
) WHERE "key" IN ('OWNER', 'BRANCH_MANAGER', 'COUNTER', 'STOREKEEPER', 'STOCK_KEEPER');
