import type { AuthContext } from "../../../common/auth-context";
import type { CustomerFile, CustomerLedgerDto, CustomerLedgerQuery } from "../customer.types";

export interface ICustomerLedgerService {
  ledger(auth: AuthContext, id: string, currentBranchId: string | undefined, query: CustomerLedgerQuery): Promise<CustomerLedgerDto>;
  ledgerFile(
    auth: AuthContext,
    id: string,
    currentBranchId: string | undefined,
    query: CustomerLedgerQuery,
  ): Promise<CustomerFile>;
}
