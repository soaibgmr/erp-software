-- Phase 7: GST e-invoice (IRN) and e-way bill details per invoice.
-- CreateEnum
CREATE TYPE "einvoice_status" AS ENUM ('GENERATED', 'CANCELLED');

-- CreateTable
CREATE TABLE "invoice_edocs" (
    "invoice_id" UUID NOT NULL,
    "provider" VARCHAR(20),
    "einvoice_status" "einvoice_status",
    "irn" VARCHAR(64),
    "ack_no" VARCHAR(20),
    "ack_date" TIMESTAMPTZ(3),
    "signed_qr" TEXT,
    "irn_cancelled_at" TIMESTAMPTZ(3),
    "irn_cancel_reason" VARCHAR(120),
    "transport_mode" VARCHAR(10),
    "distance_km" INTEGER,
    "transporter_id" VARCHAR(15),
    "transporter_name" VARCHAR(100),
    "vehicle_number" VARCHAR(20),
    "transport_doc_no" VARCHAR(15),
    "transport_doc_date" DATE,
    "ewb_no" VARCHAR(20),
    "ewb_date" TIMESTAMPTZ(3),
    "ewb_valid_until" TIMESTAMPTZ(3),
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "invoice_edocs_pkey" PRIMARY KEY ("invoice_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "invoice_edocs_irn_key" ON "invoice_edocs"("irn");

-- AddForeignKey
ALTER TABLE "invoice_edocs" ADD CONSTRAINT "invoice_edocs_invoice_id_fkey" FOREIGN KEY ("invoice_id") REFERENCES "invoices"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- E-invoice permission for the existing system roles (new shops get it from SYSTEM_ROLES).
UPDATE "roles" SET "permissions" = ARRAY(
  SELECT DISTINCT p FROM unnest("permissions" || ARRAY['einvoice.manage']::varchar[]) AS p
) WHERE "key" IN ('OWNER', 'BRANCH_MANAGER', 'ACCOUNTANT');
