import type {
  SerialStockIn,
  WarrantyClaimCreate,
  WarrantyClaimReplace,
  WarrantyClaimSend,
} from "@erp-software/shared";
import type { AuthContext } from "../../../common/auth-context";
import type { Paginated } from "../../../common/pagination";
import type { Db } from "../../../common/prisma-types";
import type { ItemSerialsQuery, ListClaimsQuery, SaleSerial, SerialDto, WarrantyClaimDto } from "../warranty.types";

export interface IWarrantyService {
  lookup(auth: AuthContext, serial: string): Promise<SerialDto[]>;
  itemSerials(auth: AuthContext, itemId: string, query: ItemSerialsQuery): Promise<SerialDto[]>;
  // Units already on the shelf: their serials go into the branch's stock (the quantity is not changed).
  stockIn(auth: AuthContext, branchId: string, itemId: string, input: SerialStockIn): Promise<SerialDto[]>;

  // Inside the charge's transaction: marks the serials sold on the bill (creating unknown ones).
  recordSale(
    db: Db,
    auth: AuthContext,
    sale: { invoiceId: string; branchId: string; customerId: string; soldOn: string; serials: SaleSerial[] },
  ): Promise<void>;

  listClaims(auth: AuthContext, currentBranchId: string | undefined, query: ListClaimsQuery): Promise<Paginated<WarrantyClaimDto>>;
  getClaim(auth: AuthContext, id: string): Promise<WarrantyClaimDto>;
  createClaim(auth: AuthContext, branchId: string, input: WarrantyClaimCreate & { itemId?: string }): Promise<WarrantyClaimDto>;
  sendClaim(auth: AuthContext, id: string, input: WarrantyClaimSend): Promise<WarrantyClaimDto>;
  replaceClaim(auth: AuthContext, id: string, input: WarrantyClaimReplace): Promise<WarrantyClaimDto>;
  rejectClaim(auth: AuthContext, id: string, reason: string): Promise<WarrantyClaimDto>;
  closeClaim(auth: AuthContext, id: string, note: string | null): Promise<WarrantyClaimDto>;
}
