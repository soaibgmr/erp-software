import type { EdocRow, EdocWrite } from "../edoc.types";

export interface IEdocRepository {
  find(invoiceId: string): Promise<EdocRow | null>;
  upsert(invoiceId: string, data: EdocWrite): Promise<EdocRow>;
  // Marks the IRN cancelled only while it is GENERATED; false when someone else got there first.
  markIrnCancelled(
    invoiceId: string,
    data: { cancelledAt: Date; reason: string; updatedById: string },
  ): Promise<boolean>;
  // True while the bill has never had an IRN (a cancelled one can't be made again for the same number).
  canGenerate(invoiceId: string): Promise<boolean>;
}
