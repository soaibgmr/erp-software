-- CreateEnum
CREATE TYPE "supplier_gst_type" AS ENUM ('REGULAR', 'COMPOSITION', 'UNREGISTERED');

-- CreateEnum
CREATE TYPE "purchase_bill_kind" AS ENUM ('BILL', 'OPENING_BALANCE');

-- CreateEnum
CREATE TYPE "purchase_bill_status" AS ENUM ('DRAFT', 'UNPAID', 'PARTIALLY_PAID', 'PAID', 'CANCELLED');

-- CreateEnum
CREATE TYPE "purchase_order_status" AS ENUM ('DRAFT', 'SENT', 'PARTLY_RECEIVED', 'RECEIVED', 'CLOSED', 'CANCELLED');

-- AlterEnum


ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'PURCHASE_BILL';
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'DEBIT_NOTE';
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'PURCHASE_ORDER';

-- AlterEnum
ALTER TYPE "stock_movement_type" ADD VALUE IF NOT EXISTS 'PURCHASE_CANCEL';


-- AlterTable
ALTER TABLE "items" ADD COLUMN     "avg_cost" DECIMAL(12,4),
ADD COLUMN     "last_purchase_rate" DECIMAL(12,2),
ADD COLUMN     "last_purchased_at" TIMESTAMPTZ(3);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "gst_type" "supplier_gst_type" NOT NULL DEFAULT 'REGULAR',
    "gstin" VARCHAR(15),
    "state_code" VARCHAR(2) NOT NULL,
    "contact_person" VARCHAR(100),
    "mobile" VARCHAR(10),
    "phone" VARCHAR(20),
    "email" VARCHAR(255),
    "address" VARCHAR(300),
    "city" VARCHAR(100),
    "pincode" VARCHAR(6),
    "payment_terms_days" INTEGER NOT NULL DEFAULT 30,
    "notes" VARCHAR(500),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_bills" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "kind" "purchase_bill_kind" NOT NULL DEFAULT 'BILL',
    "status" "purchase_bill_status" NOT NULL,
    "number" VARCHAR(30),
    "supplier_bill_no" VARCHAR(40) NOT NULL,
    "bill_date" DATE NOT NULL,
    "due_date" DATE NOT NULL,
    "financial_year" INTEGER NOT NULL,
    "supplier_name" VARCHAR(150) NOT NULL,
    "supplier_gstin" VARCHAR(15),
    "supplier_state" VARCHAR(2) NOT NULL,
    "supplier_gst_type" "supplier_gst_type" NOT NULL,
    "supply_type" "supply_type" NOT NULL,
    "itc_eligible" BOOLEAN NOT NULL DEFAULT true,
    "gross_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "discount_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "items_taxable" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "charges_taxable" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "taxable_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "cgst_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "sgst_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "igst_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "round_off" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "grand_total" DECIMAL(12,2) NOT NULL,
    "paid_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "debited_total" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "purchase_order_id" UUID,
    "note" VARCHAR(300),
    "created_by_id" UUID,
    "posted_at" TIMESTAMPTZ(3),
    "posted_by_id" UUID,
    "cancelled_at" TIMESTAMPTZ(3),
    "cancelled_by_id" UUID,
    "cancel_reason" VARCHAR(200),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_bills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_bill_lines" (
    "id" UUID NOT NULL,
    "bill_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "item_id" UUID NOT NULL,
    "sku" VARCHAR(40) NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "hsn_code" VARCHAR(8),
    "unit" VARCHAR(10) NOT NULL,
    "stock_unit" VARCHAR(10) NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "stock_qty" DECIMAL(12,3) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL,
    "discount_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "discount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "gst_rate" DECIMAL(5,2) NOT NULL,
    "taxable" DECIMAL(12,2) NOT NULL,
    "cgst" DECIMAL(12,2) NOT NULL,
    "sgst" DECIMAL(12,2) NOT NULL,
    "igst" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "landed_unit_cost" DECIMAL(12,4) NOT NULL,
    "returned_qty" DECIMAL(12,3) NOT NULL DEFAULT 0,
    "purchase_order_line_id" UUID,

    CONSTRAINT "purchase_bill_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_bill_charges" (
    "id" UUID NOT NULL,
    "bill_id" UUID NOT NULL,
    "label" VARCHAR(40) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "gst_rate" DECIMAL(5,2) NOT NULL,
    "cgst" DECIMAL(12,2) NOT NULL,
    "sgst" DECIMAL(12,2) NOT NULL,
    "igst" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "purchase_bill_charges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debit_notes" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "bill_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "note_date" DATE NOT NULL,
    "reason" VARCHAR(200) NOT NULL,
    "taxable" DECIMAL(12,2) NOT NULL,
    "cgst" DECIMAL(12,2) NOT NULL,
    "sgst" DECIMAL(12,2) NOT NULL,
    "igst" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "debit_notes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "debit_note_lines" (
    "id" UUID NOT NULL,
    "debit_note_id" UUID NOT NULL,
    "bill_line_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "unit_cost" DECIMAL(12,4) NOT NULL,
    "gst_rate" DECIMAL(5,2) NOT NULL,
    "taxable" DECIMAL(12,2) NOT NULL,
    "cgst" DECIMAL(12,2) NOT NULL,
    "sgst" DECIMAL(12,2) NOT NULL,
    "igst" DECIMAL(12,2) NOT NULL,
    "total" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "debit_note_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_payments" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "mode" VARCHAR(20) NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paid_on" DATE NOT NULL,
    "reference" VARCHAR(60),
    "cheque_date" DATE,
    "note" VARCHAR(200),
    "kind" VARCHAR(10),
    "reverses_payment_id" UUID,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_allocations" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "bill_id" UUID NOT NULL,
    "payment_id" UUID,
    "debit_note_id" UUID,
    "amount" DECIMAL(12,2) NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_orders" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "status" "purchase_order_status" NOT NULL DEFAULT 'DRAFT',
    "order_date" DATE NOT NULL,
    "expected_date" DATE,
    "note" VARCHAR(300),
    "sent_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "purchase_orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_order_lines" (
    "id" UUID NOT NULL,
    "purchase_order_id" UUID NOT NULL,
    "line_no" INTEGER NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "rate" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "received_qty" DECIMAL(12,3) NOT NULL DEFAULT 0,

    CONSTRAINT "purchase_order_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "suppliers_business_id_idx" ON "suppliers"("business_id");

-- CreateIndex
CREATE INDEX "suppliers_name_idx" ON "suppliers"("name");

-- CreateIndex
CREATE INDEX "suppliers_gstin_idx" ON "suppliers"("gstin");

-- CreateIndex
CREATE INDEX "purchase_bills_branch_id_bill_date_idx" ON "purchase_bills"("branch_id", "bill_date");

-- CreateIndex
CREATE INDEX "purchase_bills_supplier_id_status_idx" ON "purchase_bills"("supplier_id", "status");

-- CreateIndex
CREATE INDEX "purchase_bills_purchase_order_id_idx" ON "purchase_bills"("purchase_order_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_bills_branch_id_number_key" ON "purchase_bills"("branch_id", "number");

-- CreateIndex
CREATE INDEX "purchase_bill_lines_bill_id_idx" ON "purchase_bill_lines"("bill_id");

-- CreateIndex
CREATE INDEX "purchase_bill_lines_item_id_idx" ON "purchase_bill_lines"("item_id");

-- CreateIndex
CREATE INDEX "purchase_bill_lines_purchase_order_line_id_idx" ON "purchase_bill_lines"("purchase_order_line_id");

-- CreateIndex
CREATE INDEX "purchase_bill_charges_bill_id_idx" ON "purchase_bill_charges"("bill_id");

-- CreateIndex
CREATE INDEX "debit_notes_bill_id_idx" ON "debit_notes"("bill_id");

-- CreateIndex
CREATE INDEX "debit_notes_supplier_id_idx" ON "debit_notes"("supplier_id");

-- CreateIndex
CREATE INDEX "debit_notes_branch_id_note_date_idx" ON "debit_notes"("branch_id", "note_date");

-- CreateIndex
CREATE UNIQUE INDEX "debit_notes_branch_id_number_key" ON "debit_notes"("branch_id", "number");

-- CreateIndex
CREATE INDEX "debit_note_lines_debit_note_id_idx" ON "debit_note_lines"("debit_note_id");

-- CreateIndex
CREATE INDEX "debit_note_lines_bill_line_id_idx" ON "debit_note_lines"("bill_line_id");

-- CreateIndex
CREATE UNIQUE INDEX "supplier_payments_reverses_payment_id_key" ON "supplier_payments"("reverses_payment_id");

-- CreateIndex
CREATE INDEX "supplier_payments_supplier_id_branch_id_idx" ON "supplier_payments"("supplier_id", "branch_id");

-- CreateIndex
CREATE INDEX "supplier_payments_branch_id_paid_on_idx" ON "supplier_payments"("branch_id", "paid_on");

-- CreateIndex
CREATE INDEX "supplier_allocations_bill_id_idx" ON "supplier_allocations"("bill_id");

-- CreateIndex
CREATE INDEX "supplier_allocations_payment_id_idx" ON "supplier_allocations"("payment_id");

-- CreateIndex
CREATE INDEX "supplier_allocations_debit_note_id_idx" ON "supplier_allocations"("debit_note_id");

-- CreateIndex
CREATE INDEX "supplier_allocations_supplier_id_branch_id_idx" ON "supplier_allocations"("supplier_id", "branch_id");

-- CreateIndex
CREATE INDEX "purchase_orders_branch_id_status_idx" ON "purchase_orders"("branch_id", "status");

-- CreateIndex
CREATE INDEX "purchase_orders_supplier_id_idx" ON "purchase_orders"("supplier_id");

-- CreateIndex
CREATE UNIQUE INDEX "purchase_orders_branch_id_number_key" ON "purchase_orders"("branch_id", "number");

-- CreateIndex
CREATE INDEX "purchase_order_lines_purchase_order_id_idx" ON "purchase_order_lines"("purchase_order_id");

-- CreateIndex
CREATE INDEX "purchase_order_lines_item_id_idx" ON "purchase_order_lines"("item_id");

-- AddForeignKey
ALTER TABLE "suppliers" ADD CONSTRAINT "suppliers_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_bills" ADD CONSTRAINT "purchase_bills_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_bills" ADD CONSTRAINT "purchase_bills_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_bills" ADD CONSTRAINT "purchase_bills_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_bill_lines" ADD CONSTRAINT "purchase_bill_lines_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "purchase_bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_bill_lines" ADD CONSTRAINT "purchase_bill_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_bill_charges" ADD CONSTRAINT "purchase_bill_charges_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "purchase_bills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debit_notes" ADD CONSTRAINT "debit_notes_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debit_notes" ADD CONSTRAINT "debit_notes_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "purchase_bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "debit_note_lines" ADD CONSTRAINT "debit_note_lines_debit_note_id_fkey" FOREIGN KEY ("debit_note_id") REFERENCES "debit_notes"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_payments" ADD CONSTRAINT "supplier_payments_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_allocations" ADD CONSTRAINT "supplier_allocations_bill_id_fkey" FOREIGN KEY ("bill_id") REFERENCES "purchase_bills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_allocations" ADD CONSTRAINT "supplier_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "supplier_payments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_allocations" ADD CONSTRAINT "supplier_allocations_debit_note_id_fkey" FOREIGN KEY ("debit_note_id") REFERENCES "debit_notes"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_orders" ADD CONSTRAINT "purchase_orders_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_purchase_order_id_fkey" FOREIGN KEY ("purchase_order_id") REFERENCES "purchase_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_order_lines" ADD CONSTRAINT "purchase_order_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Purchasing is back (2026-12-16). Raw SQL that schema.prisma can't express: if `prisma migrate dev`
-- ever proposes dropping these indexes, delete those lines from the generated migration.

-- One active supplier per GSTIN in a business.
CREATE UNIQUE INDEX "suppliers_business_id_gstin_active_key"
  ON "suppliers" ("business_id", "gstin") WHERE "deleted_at" IS NULL AND "gstin" IS NOT NULL;

-- A supplier's bill number is entered once per financial year (drafts included, cancelled bills excluded).
CREATE UNIQUE INDEX "purchase_bills_supplier_bill_no_key"
  ON "purchase_bills" ("supplier_id", lower("supplier_bill_no"), "financial_year")
  WHERE "status" <> 'CANCELLED' AND "kind" = 'BILL';

-- New permissions for the system roles every business already has (new shops get them from SYSTEM_ROLES).
UPDATE "roles" SET "permissions" = ARRAY(
  SELECT DISTINCT p FROM unnest("permissions" || ARRAY['cost.view', 'supplier.view', 'supplier.manage', 'purchase.view', 'purchase.manage', 'supplier.pay']::varchar[]) AS p
) WHERE "key" IN ('OWNER', 'BRANCH_MANAGER');

UPDATE "roles" SET "permissions" = ARRAY(
  SELECT DISTINCT p FROM unnest("permissions" || ARRAY['cost.view', 'supplier.view', 'purchase.view', 'purchase.manage']::varchar[]) AS p
) WHERE "key" IN ('STOREKEEPER', 'STOCK_KEEPER');

UPDATE "roles" SET "permissions" = ARRAY(
  SELECT DISTINCT p FROM unnest("permissions" || ARRAY['cost.view', 'supplier.view', 'supplier.manage', 'purchase.view', 'supplier.pay']::varchar[]) AS p
) WHERE "key" = 'ACCOUNTANT';

UPDATE "roles" SET "description" = 'Items, stock adjustments, transfers and purchase entry.'
  WHERE "key" IN ('STOREKEEPER', 'STOCK_KEEPER') AND "description" = 'Items, stock adjustments and transfers.';
UPDATE "roles" SET "description" = 'Invoices, payments, customers'' and suppliers'' dues and GST reports.'
  WHERE "key" = 'ACCOUNTANT' AND "description" = 'Invoices, payments, customers'' dues and GST reports.';
