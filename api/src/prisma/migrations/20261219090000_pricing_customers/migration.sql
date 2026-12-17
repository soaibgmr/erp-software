-- Phase 3: price levels, quantity prices, mechanic/dealer customers and referral commission.
-- CreateEnum
CREATE TYPE "price_level" AS ENUM ('RETAIL', 'MECHANIC', 'DEALER', 'WHOLESALE');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "customer_type" ADD VALUE IF NOT EXISTS 'MECHANIC';
ALTER TYPE "customer_type" ADD VALUE IF NOT EXISTS 'DEALER';

-- AlterTable
ALTER TABLE "customers" ADD COLUMN     "commission_percent" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "price_level" "price_level" NOT NULL DEFAULT 'RETAIL';

-- AlterTable
ALTER TABLE "invoices" ADD COLUMN     "referral_commission_percent" DECIMAL(5,2),
ADD COLUMN     "referred_by_id" UUID;

-- CreateTable
CREATE TABLE "item_level_prices" (
    "business_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "level" "price_level" NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "item_level_prices_pkey" PRIMARY KEY ("item_id","level")
);

-- CreateTable
CREATE TABLE "item_qty_breaks" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "min_qty" DECIMAL(12,3) NOT NULL,
    "price" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "item_qty_breaks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "item_qty_breaks_item_id_min_qty_key" ON "item_qty_breaks"("item_id", "min_qty");

-- CreateIndex
CREATE INDEX "invoices_referred_by_id_idx" ON "invoices"("referred_by_id");

-- AddForeignKey
ALTER TABLE "item_level_prices" ADD CONSTRAINT "item_level_prices_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_level_prices" ADD CONSTRAINT "item_level_prices_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_qty_breaks" ADD CONSTRAINT "item_qty_breaks_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_qty_breaks" ADD CONSTRAINT "item_qty_breaks_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "invoices" ADD CONSTRAINT "invoices_referred_by_id_fkey" FOREIGN KEY ("referred_by_id") REFERENCES "customers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Fleet and business customers start on the wholesale price level (no item has one yet, so no price changes today).
UPDATE "customers" SET "price_level" = 'WHOLESALE' WHERE "type" IN ('FLEET', 'B2B');
