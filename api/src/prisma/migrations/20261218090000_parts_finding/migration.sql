-- Phase 2: finding parts. Vehicle model details, extra part numbers per item, alternate parts.
-- CreateEnum
CREATE TYPE "vehicle_type" AS ENUM ('TWO_WHEELER', 'THREE_WHEELER', 'CAR', 'COMMERCIAL', 'TRACTOR');

-- CreateEnum
CREATE TYPE "fuel_type" AS ENUM ('PETROL', 'DIESEL', 'CNG', 'ELECTRIC', 'HYBRID', 'LPG');

-- CreateEnum
CREATE TYPE "part_number_kind" AS ENUM ('OEM', 'AFTERMARKET', 'SUPERSEDED', 'OTHER');

-- AlterTable
ALTER TABLE "vehicle_models" ADD COLUMN     "fuel_type" "fuel_type",
ADD COLUMN     "variant" VARCHAR(60),
ADD COLUMN     "vehicle_type" "vehicle_type",
ADD COLUMN     "year_from" INTEGER,
ADD COLUMN     "year_to" INTEGER;

-- CreateTable
CREATE TABLE "item_part_numbers" (
    "id" UUID NOT NULL,
    "business_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "kind" "part_number_kind" NOT NULL DEFAULT 'OEM',
    "number" VARCHAR(60) NOT NULL,
    "number_key" VARCHAR(60) NOT NULL,
    "brand_name" VARCHAR(80),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_part_numbers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "item_alternates" (
    "business_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "alternate_item_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_alternates_pkey" PRIMARY KEY ("item_id","alternate_item_id")
);

-- CreateIndex
CREATE INDEX "item_part_numbers_item_id_idx" ON "item_part_numbers"("item_id");

-- CreateIndex
CREATE INDEX "item_part_numbers_number_key_trgm_idx" ON "item_part_numbers" USING GIN ("number_key" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "item_alternates_alternate_item_id_idx" ON "item_alternates"("alternate_item_id");

-- AddForeignKey
ALTER TABLE "item_part_numbers" ADD CONSTRAINT "item_part_numbers_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_part_numbers" ADD CONSTRAINT "item_part_numbers_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_alternates" ADD CONSTRAINT "item_alternates_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_alternates" ADD CONSTRAINT "item_alternates_alternate_item_id_fkey" FOREIGN KEY ("alternate_item_id") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "item_alternates" ADD CONSTRAINT "item_alternates_business_id_fkey" FOREIGN KEY ("business_id") REFERENCES "businesses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

