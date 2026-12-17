-- Phase 6: stock audit (count sessions) and cash counted by notes at shift close.
-- CreateEnum
CREATE TYPE "stock_count_status" AS ENUM ('COUNTING', 'POSTED', 'CANCELLED');

-- AlterEnum
ALTER TYPE "document_type" ADD VALUE IF NOT EXISTS 'STOCK_COUNT';

-- AlterTable
ALTER TABLE "shifts" ADD COLUMN     "cash_notes" JSONB;

-- CreateTable
CREATE TABLE "stock_counts" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "number" VARCHAR(30) NOT NULL,
    "status" "stock_count_status" NOT NULL DEFAULT 'COUNTING',
    "category_id" UUID,
    "bin_prefix" VARCHAR(40),
    "note" VARCHAR(300),
    "adjustment_id" UUID,
    "created_by_id" UUID,
    "posted_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "posted_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "stock_counts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "stock_count_lines" (
    "id" UUID NOT NULL,
    "count_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "bin_location" VARCHAR(40),
    "expected_qty" DECIMAL(12,3) NOT NULL,
    "counted_qty" DECIMAL(12,3),
    "counted_at" TIMESTAMPTZ(3),

    CONSTRAINT "stock_count_lines_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "stock_counts_branch_id_status_idx" ON "stock_counts"("branch_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "stock_counts_branch_id_number_key" ON "stock_counts"("branch_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "stock_count_lines_count_id_item_id_key" ON "stock_count_lines"("count_id", "item_id");

-- AddForeignKey
ALTER TABLE "stock_counts" ADD CONSTRAINT "stock_counts_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_count_id_fkey" FOREIGN KEY ("count_id") REFERENCES "stock_counts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "stock_count_lines" ADD CONSTRAINT "stock_count_lines_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

