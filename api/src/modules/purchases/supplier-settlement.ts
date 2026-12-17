import { allocateOldestFirst, fromPaise, financialYearStart } from "@erp-software/shared";
import type { Db } from "../../common/prisma-types";
import type { IPurchaseRepository } from "./interfaces/ipurchase.repository";
import type { AllocationData } from "./purchase.types";

export const money = (paise: number) => fromPaise(paise).toFixed(2);

// Indian financial year (April–March) of a bill date.
export const financialYearOf = (day: string, timeZone: string) =>
  financialYearStart(new Date(`${day}T12:00:00Z`), timeZone);

// Sets every unused payment and debit note of the supplier in this branch against its open bills,
// oldest first on both sides. Runs inside the caller's transaction, after lockSupplier.
export async function settleSupplier(
  repo: IPurchaseRepository,
  db: Db,
  args: { supplierId: string; branchId: string; userId: string; now: Date },
): Promise<string[]> {
  const sources = await repo.creditSources(db, args.supplierId, args.branchId);
  if (!sources.length) return [];
  const bills = await repo.openBills(db, args.supplierId, args.branchId);
  if (!bills.length) return [];

  const rows: AllocationData[] = [];
  let s = 0;
  for (const bill of bills) {
    let need = bill.outstandingPaise;
    while (need > 0 && s < sources.length) {
      const src = sources[s]!;
      const { allocations } = allocateOldestFirst(src.remainingPaise, [{ id: bill.id, outstandingPaise: need }]);
      const take = allocations[0]?.amountPaise ?? 0;
      if (take > 0) {
        rows.push({
          branchId: args.branchId,
          supplierId: args.supplierId,
          billId: bill.id,
          paymentId: src.paymentId,
          debitNoteId: src.debitNoteId,
          amount: money(take),
          createdById: args.userId,
        });
        src.remainingPaise -= take;
        need -= take;
      }
      if (src.remainingPaise <= 0) s++;
    }
    if (s >= sources.length) break;
  }
  await repo.insertAllocations(db, rows);
  const billIds = [...new Set(rows.map((r) => r.billId))];
  await repo.recomputeBills(db, billIds, args.now);
  return billIds;
}
