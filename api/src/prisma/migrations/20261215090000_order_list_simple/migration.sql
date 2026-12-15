-- Order list is back as a plain list per branch: no suppliers or purchase orders (removed in remove_purchasing).

-- CreateEnum
CREATE TYPE "order_list_source" AS ENUM ('AUTO', 'MANUAL');

-- CreateTable
CREATE TABLE "order_list_items" (
    "id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "item_id" UUID NOT NULL,
    "quantity" DECIMAL(12,3) NOT NULL,
    "note" VARCHAR(200),
    "source" "order_list_source" NOT NULL,
    "added_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "order_list_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "order_list_items_branch_id_created_at_idx" ON "order_list_items"("branch_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "order_list_items_branch_id_item_id_key" ON "order_list_items"("branch_id", "item_id");

-- AddForeignKey
ALTER TABLE "order_list_items" ADD CONSTRAINT "order_list_items_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "order_list_items" ADD CONSTRAINT "order_list_items_item_id_fkey" FOREIGN KEY ("item_id") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Backfill: active items already at or below their minimum (available = on hand − reserved; minimum 0 = out of stock).
INSERT INTO "order_list_items" ("id", "branch_id", "item_id", "quantity", "source", "created_at", "updated_at")
SELECT gen_random_uuid(), bs.branch_id, bs.item_id,
       GREATEST(bs.reorder_qty, bs.min_level - (bs.on_hand - bs.reserved), 1), 'AUTO', now(), now()
  FROM "branch_stock" bs
  JOIN "items" i ON i.id = bs.item_id AND i.deleted_at IS NULL AND i.is_active
  JOIN "branches" b ON b.id = bs.branch_id AND b.deleted_at IS NULL
 WHERE bs.on_hand - bs.reserved <= bs.min_level
ON CONFLICT ("branch_id", "item_id") DO NOTHING;
