-- Wire and other length items can be stocked in feet, and sold in metres or feet.
ALTER TYPE "item_unit" ADD VALUE 'FT' AFTER 'MTR';

-- The item's own unit when a line was sold in another one (stocked in MTR, sold in FT); null = same as unit.
ALTER TABLE "invoice_lines" ADD COLUMN "stock_unit" VARCHAR(10);
