import type { Paginated } from "../../../common/pagination";
import type { Db } from "../../../common/prisma-types";
import type { ListShiftsQuery, ShiftRow } from "../shift.types";

export interface IShiftRepository {
  findOpen(branchId: string, userId: string): Promise<ShiftRow | null>;
  findById(id: string): Promise<ShiftRow | null>;
  create(data: { branchId: string; userId: string; counter: string; openingCash: string }): Promise<ShiftRow>;
  // OPEN → CLOSED; false when it was already closed.
  close(
    id: string,
    data: {
      counted: Record<string, string>;
      expected: Record<string, string>;
      cashNotes: Record<string, number> | null;
      note: string | null;
    },
    db?: Db,
  ): Promise<boolean>;
  // Locks the shift row for the caller's transaction; true while it is OPEN. `share` (charges) lets
  // charges run side by side but makes a close wait for them; a close takes the row exclusively.
  lock(db: Db, id: string, mode: "share" | "update"): Promise<boolean>;
  // Net payments per method taken in the shift, in paise.
  paymentTotals(shiftId: string, db?: Db): Promise<{ mode: string; amountPaise: number }[]>;
  invoiceStats(
    shiftId: string,
    db?: Db,
  ): Promise<{ count: number; totalPaise: number; cancelledCount: number; creditPaise: number }>;
  list(branchId: string, query: ListShiftsQuery): Promise<Paginated<ShiftRow>>;
}
