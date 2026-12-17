// Response shapes from the API (see the OpenAPI document at /docs).
import type {
  BusinessStatus,
  CustomerType,
  DocumentType,
  FuelType,
  HsnSacKind,
  InvoiceKind,
  InvoiceStatus,
  ItemUnit,
  OrderListSource,
  PartNumberKind,
  PaymentMethod,
  Permission,
  PriceLevel,
  PurchaseBillKind,
  PurchaseBillStatus,
  PurchaseOrderStatus,
  StockAdjustmentReason,
  StockAdjustmentStatus,
  StockMovementType,
  SerialStatus,
  WarrantyClaimStatus,
  StockStatus,
  StockStatus as StockStatusType,
  StockTransferStatus,
  SupplierGstType,
  VehicleType,
  SupplierPaymentMethod,
  SupplyType,
  UserStatus,
  StockCountStatus,
  TransportMode,
} from "@erp-software/shared";

export interface BranchSummary {
  id: string;
  code: string;
  name: string;
}

export interface User {
  id: string;
  firstName: string;
  lastName: string;
  // Login id, unique across every shop.
  mobile: string | null;
  email: string | null;
  emailVerifiedAt: string | null;
  phone: string | null;
  status: UserStatus;
  lastLoginAt: string | null;
  role: { id: string; key: string | null; name: string };
  branches: BranchSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface Me {
  user: User;
  business: { id: string; name: string; status: BusinessStatus };
  isOwner: boolean;
  permissions: Permission[];
  branches: (BranchSummary & { stateCode: string; city: string | null })[];
}

export interface Role {
  id: string;
  key: string | null;
  name: string;
  description: string | null;
  permissions: Permission[];
  isSystem: boolean;
  userCount: number;
}

export interface PermissionGroup {
  group: string;
  permissions: { code: Permission; label: string }[];
}

export interface Branch {
  id: string;
  code: string;
  name: string;
  address: string | null;
  city: string | null;
  pincode: string | null;
  stateCode: string;
  gstin: string | null;
  phone: string | null;
  isActive: boolean;
}

export interface Business {
  id: string;
  legalName: string;
  tradeName: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  stateCode: string;
  gstin: string | null;
  phone: string | null;
  email: string | null;
  website: string | null;
  bankName: string | null;
  bankAccountNo: string | null;
  bankIfsc: string | null;
  upiId: string | null;
  updatedAt: string;
}

export interface Customer {
  id: string;
  type: CustomerType;
  name: string;
  mobile: string;
  alternatePhone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  stateCode: string | null;
  gstin: string | null;
  creditLimit: string;
  creditDays: number;
  // Which item price the customer pays; mechanics earn commission on bills they refer.
  priceLevel: PriceLevel;
  commissionPercent: string;
  notes: string | null;
  createdAt: string;
  updatedAt: string;
}

export type CustomerLedgerKind = "INVOICE" | "OPENING_BALANCE" | "PAYMENT" | "PAYMENT_REVERSAL" | "REFUND" | "CREDIT_NOTE";

// GET /customers/:id/ledger: the customer's statement. Debit raises dues, credit lowers them.
export interface CustomerLedger {
  customer: { id: string; name: string; mobile: string; gstin: string | null; address: string | null };
  from: string | null;
  to: string;
  scope: { branchIds: string[]; label: string };
  opening: string;
  entries: {
    date: string;
    kind: CustomerLedgerKind;
    id: string;
    invoiceId: string;
    number: string | null;
    reference: string | null;
    branchId: string;
    description: string;
    debit: string;
    credit: string;
    balance: string;
  }[];
  totals: { debit: string; credit: string };
  closing: string;
}

// GET /invoices/vehicle-history
export interface VehicleHistoryBill {
  id: string;
  number: string;
  invoiceDate: string;
  branch: { id: string; code: string; name: string };
  vehicleNumber: string;
  customerId: string | null;
  customerName: string | null;
  customerMobile: string | null;
  status: InvoiceStatus;
  grandTotal: string;
  lines: { description: string; sku: string | null; quantity: string; unit: string; total: string }[];
}

// Prices per price level (only levels that have one) and quantity prices, in the item's unit.
export type ItemLevelPrices = Partial<Record<"MECHANIC" | "DEALER" | "WHOLESALE", string>>;
export interface ItemQtyBreak {
  minQty: string;
  price: string;
}

export interface DocumentSequence {
  branchId: string;
  docType: DocumentType;
  label: string;
  financialYear: number;
  financialYearLabel: string;
  prefix: string;
  padding: number;
  nextNumber: number;
  preview: string;
  inUse: boolean;
}

export interface AuditLog {
  id: string;
  action: string;
  entity: string;
  entityId: string | null;
  branchId: string | null;
  before: unknown;
  after: unknown;
  ip: string | null;
  createdAt: string;
  actor: { id: string; firstName: string; lastName: string } | null;
}

// ---------- Phase 2: catalog, items, stock ----------
// Money: Decimal strings with 2 places. Quantities: Decimal strings with 3 places ("12.000").

export interface Category {
  id: string;
  name: string;
  description: string | null;
  itemCount: number;
}

export interface Brand {
  id: string;
  name: string;
  itemCount: number;
}

export interface HsnSac {
  id: string;
  code: string;
  kind: HsnSacKind;
  description: string;
  gstRate: number;
}

export interface VehicleMake {
  id: string;
  name: string;
  modelCount: number;
}

export interface VehicleModel {
  id: string;
  makeId: string;
  makeName: string;
  name: string;
  variant: string | null;
  vehicleType: VehicleType | null;
  fuelType: FuelType | null;
  yearFrom: number | null;
  yearTo: number | null;
  itemCount: number;
}

export interface VehicleImportResult {
  makesAdded: number;
  modelsAdded: number;
  skipped: number;
  errors: { row: number; message: string }[];
}

export interface ItemAlternate {
  id: string;
  sku: string;
  name: string;
  brandName: string | null;
  salePrice: string;
  isActive: boolean;
  // Stock in the current branch.
  available: string | null;
}

export interface ItemStock {
  branchId: string;
  onHand: string;
  reserved: string;
  available: string;
  inTransit: string;
  minLevel: string;
  reorderQty: string;
  binLocation: string | null;
  status: StockStatus;
}

export interface Item {
  id: string;
  sku: string;
  name: string;
  oemPartNo: string | null;
  description: string | null;
  category: { id: string; name: string } | null;
  brand: { id: string; name: string } | null;
  hsnCode: string | null;
  gstRate: number;
  unit: ItemUnit;
  mrp: string | null;
  salePrice: string;
  // Cost fields are left out by the API for users without cost.view.
  purchasePrice?: string;
  // Moving average purchase cost from posted supplier bills (null until the first bill).
  avgCost?: string | null;
  lastPurchaseRate?: string | null;
  lastPurchasedAt?: string | null;
  // Profit on the sale price before GST, as a percentage of it.
  marginPercent?: string | null;
  taxInclusive: boolean;
  isActive: boolean;
  // One serial number per unit sold (batteries); warranty months from the sale date.
  trackSerials: boolean;
  warrantyMonths: number;
  // An old part taken back in exchange (scrap stock); not shown in the POS item grid.
  isScrap: boolean;
  barcodes: string[];
  compatibleModels: {
    id: string;
    name: string;
    makeName: string;
    variant?: string | null;
    yearFrom?: number | null;
    yearTo?: number | null;
  }[];
  partNumbers: { kind: PartNumberKind; number: string; brandName: string | null }[];
  levelPrices: ItemLevelPrices;
  qtyBreaks: ItemQtyBreak[];
  alternates: ItemAlternate[];
  // For the current branch (x-branch-id).
  stock: ItemStock | null;
  createdAt: string;
  updatedAt: string;
}

export interface ItemDetail extends Item {
  stockByBranch: (ItemStock & { branchCode: string; branchName: string })[];
}

export interface ItemSearchResult {
  id: string;
  sku: string;
  name: string;
  oemPartNo: string | null;
  brandName: string | null;
  hsnCode: string | null;
  gstRate: number;
  unit: ItemUnit;
  mrp: string | null;
  salePrice: string;
  taxInclusive: boolean;
  levelPrices: ItemLevelPrices;
  qtyBreaks: ItemQtyBreak[];
  trackSerials: boolean;
  isScrap: boolean;
  exact: boolean;
  stock: Pick<ItemStock, "onHand" | "reserved" | "available" | "status"> | null;
}

// GET /order-list: items the branch needs to order. Quantities are 3-decimal strings.
export interface OrderListItem {
  id: string;
  itemId: string;
  sku: string;
  name: string;
  oemPartNo: string | null;
  brandName: string | null;
  unit: ItemUnit;
  available: string;
  minLevel: string;
  quantity: string;
  // AUTO = added when the item ran out; MANUAL = added by a person.
  source: OrderListSource;
  note: string | null;
  addedBy: UserRef | null;
  createdAt: string;
  updatedAt: string;
}

export interface StockRow extends ItemStock {
  itemId: string;
  sku: string;
  name: string;
  oemPartNo: string | null;
  unit: ItemUnit;
  brandName: string | null;
  categoryName: string | null;
  salePrice: string;
  purchasePrice?: string;
  branchCode: string;
  branchName: string;
}

export interface UserRef {
  id: string;
  name: string;
}

export interface LedgerEntry {
  id: string;
  type: StockMovementType;
  quantity: string;
  balanceAfter: string;
  unitCost: string | null;
  refType: string | null;
  refId: string | null;
  refNo: string | null;
  note: string | null;
  createdAt: string;
  createdBy: UserRef | null;
}

export interface DocLine {
  itemId: string;
  sku: string;
  name: string;
  unit: ItemUnit;
  quantity: string;
  unitCost: string;
}

export interface StockCount {
  id: string;
  number: string;
  branchId: string;
  status: StockCountStatus;
  category: { id: string; name: string } | null;
  binPrefix: string | null;
  note: string | null;
  lineCount: number;
  countedCount: number;
  differenceCount: number;
  adjustment: { id: string; number: string; status: StockAdjustmentStatus } | null;
  createdBy: { id: string; name: string } | null;
  postedBy: { id: string; name: string } | null;
  createdAt: string;
  postedAt: string | null;
  cancelledAt: string | null;
}

export interface StockCountLine {
  itemId: string;
  sku: string;
  name: string;
  unit: string;
  barcodes: string[];
  binLocation: string | null;
  expectedQty: string;
  countedQty: string | null;
  differenceQty: string | null;
  countedAt: string | null;
}

export interface StockCountDetail extends StockCount {
  lines: StockCountLine[];
}

export interface StockAdjustment {
  id: string;
  number: string;
  branchId: string;
  reason: StockAdjustmentReason;
  note: string | null;
  status: StockAdjustmentStatus;
  totalValue: string;
  lineCount: number;
  createdBy: UserRef | null;
  decidedBy: UserRef | null;
  decidedAt: string | null;
  decisionNote: string | null;
  createdAt: string;
}

export interface StockAdjustmentDetail extends StockAdjustment {
  lines: (DocLine & { value: string })[];
}

export interface StockTransfer {
  id: string;
  number: string;
  status: StockTransferStatus;
  fromBranch: BranchSummary;
  toBranch: BranchSummary;
  note: string | null;
  lineCount: number;
  totalQuantity: string;
  createdBy: UserRef | null;
  closedBy: UserRef | null;
  closedAt: string | null;
  createdAt: string;
}

export interface StockTransferDetail extends StockTransfer {
  lines: DocLine[];
}

export interface ImportRowReport {
  row: number;
  sku: string;
  name: string;
  action: "create" | "update" | "skip" | "error";
  openingQty: string | null;
  errors: string[];
  warnings: string[];
}

export interface ImportReport {
  committed: boolean;
  total: number;
  errorCount: number;
  createCount: number;
  updateCount: number;
  skipCount: number;
  openingStockCount: number;
  newBrands: string[];
  newCategories: string[];
  unknownColumns: string[];
  rows: ImportRowReport[];
}

export interface LabourService {
  id: string;
  code: string | null;
  name: string;
  sacCode: string;
  gstRate: number;
  rate: string;
  standardHours: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// ---------- Phase 3: POS, invoices, shifts ----------

export interface CustomerCredit {
  id: string;
  type: CustomerType;
  name: string;
  mobile: string;
  email: string | null;
  gstin: string | null;
  address: string | null;
  stateCode: string | null;
  creditLimit: string;
  creditDays: number;
  outstanding: string;
  availableCredit: string;
  priceLevel: PriceLevel;
  commissionPercent: string;
}

export interface QuoteLine {
  kind: "ITEM" | "LABOUR";
  itemId: string | null;
  labourServiceId: string | null;
  description: string;
  sku: string | null;
  hsnSac: string | null;
  unit: string;
  quantity: string;
  rate: string;
  gstRate: number;
  taxInclusive: boolean;
  discount: string;
  taxable: string;
  tax: string;
  total: string;
  available: string | null;
  stockStatus: StockStatusType | null;
  itemUnit: string | null; // the item's own unit and price (null for labour)
  itemRate: string | null;
}

export interface Quote {
  supplyType: SupplyType;
  placeOfSupply: string;
  customer: CustomerCredit | null;
  lines: QuoteLine[];
  itemCount: number;
  gross: string;
  lineDiscount: string;
  billDiscount: string;
  discount: string;
  discountPercent: number;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  tax: string;
  roundOff: string;
  total: string;
  maxDiscountPercent: number;
  needsDiscountApproval: boolean;
  issues: { line?: number; message: string }[];
}

export interface InvoiceLine {
  id: string;
  lineNo: number;
  kind: "ITEM" | "LABOUR";
  itemId: string | null;
  labourServiceId: string | null;
  description: string;
  sku: string | null;
  hsnSac: string | null;
  unit: string;
  quantity: string;
  rate: string;
  taxInclusive: boolean;
  gstRate: number;
  discount: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  returnedQty: string;
  stockUnit?: string | null;
  // Where the item sits in the bill's branch.
  binLocation?: string | null;
  // Serial numbers sold on this line, with the last day of warranty.
  serials?: { serial: string; warrantyUntil: string | null }[];
}

export interface InvoiceExchange {
  itemId: string;
  description: string;
  quantity: string;
  value: string;
}

export interface Payment {
  id: string;
  invoiceId: string;
  mode: PaymentMethod;
  // Negative for reversals and refunds.
  amount: string;
  tendered: string | null;
  reference: string | null;
  note: string | null;
  kind: "RECEIPT" | "REVERSAL" | "REFUND";
  reversesPaymentId: string | null;
  reversed: boolean;
  receivedAt: string;
  createdBy: UserRef | null;
}

export interface InvoiceSummary {
  id: string;
  number: string;
  // SALE = tax invoice; OPENING_BALANCE = a customer's old dues.
  kind: InvoiceKind;
  branch: BranchSummary;
  invoiceDate: string;
  dueDate: string | null;
  status: InvoiceStatus;
  customerId: string | null;
  customerName: string | null;
  customerMobile: string | null;
  // Optional: full registration ("KL 07 CB 4412") or just its last digits.
  vehicleNumber: string | null;
  itemCount: number;
  grandTotal: string;
  paidTotal: string;
  creditedTotal: string;
  balanceDue: string;
  paymentModes: PaymentMethod[];
}

export interface InvoiceEdoc {
  provider: string | null;
  // Made with the sandbox provider: not registered with the GST portal.
  test: boolean;
  einvoiceStatus: "GENERATED" | "CANCELLED" | null;
  irn: string | null;
  ackNo: string | null;
  ackDate: string | null;
  signedQr: string | null;
  irnCancelledAt: string | null;
  irnCancelReason: string | null;
  transport: {
    mode: TransportMode;
    distanceKm: number;
    transporterId: string | null;
    transporterName: string | null;
    vehicleNumber: string | null;
    transportDocNo: string | null;
    transportDocDate: string | null;
  } | null;
  ewbNo: string | null;
  ewbDate: string | null;
  ewbValidUntil: string | null;
}

export interface GstinCheckResult {
  gstin: string;
  valid: boolean;
  reason: string | null;
  stateCode: string | null;
  stateName: string | null;
  portal: { legalName: string; tradeName: string | null; status: string } | null;
}

export interface InvoiceDetail extends InvoiceSummary {
  customerGstin: string | null;
  customerAddress: string | null;
  placeOfSupply: string;
  supplyType: SupplyType;
  grossTotal: string;
  discountTotal: string;
  billDiscountType: string | null;
  billDiscountValue: string | null;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  roundOff: string;
  notes: string | null;
  // The mechanic who sent the customer, and their commission % on this bill.
  referredBy: { id: string; name: string; mobile: string } | null;
  referralCommissionPercent: string | null;
  shiftId: string | null;
  createdBy: UserRef | null;
  cancelledAt: string | null;
  cancelledBy: UserRef | null;
  cancelReason: string | null;
  discountApprovedBy: UserRef | null;
  creditApprovedBy: UserRef | null;
  lines: InvoiceLine[];
  // Old parts taken back on this bill (paid as "Old part exchange").
  exchanges?: InvoiceExchange[];
  // GST e-invoice (IRN) and e-way bill; null until either is made.
  edoc?: InvoiceEdoc | null;
  payments: Payment[];
  creditNotes: { id: string; number: string; reason: string; total: string; refunded: string; createdAt: string }[];
  createdAt: string;
}

export interface InvoicePrint {
  invoice: InvoiceDetail;
  business: Business;
  branch: Branch;
  amountInWords: string;
  taxSummary: { gstRate: number; hsnSac: string | null; taxable: string; cgst: string; sgst: string; igst: string }[];
}

export interface CreditNote {
  id: string;
  number: string;
  branchId: string;
  invoice: { id: string; number: string; customerName: string | null };
  reason: string;
  taxableTotal: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  roundOff: string;
  total: string;
  refunded: string;
  createdBy: UserRef | null;
  createdAt: string;
  lines: {
    invoiceLineId: string;
    description: string;
    sku: string | null;
    hsnSac: string | null;
    unit: string;
    quantity: string;
    rate: string;
    gstRate: number;
    taxable: string;
    cgst: string;
    sgst: string;
    igst: string;
    total: string;
  }[];
}

export interface ShiftReport {
  id: string;
  branchId: string;
  user: UserRef | null;
  counter: string;
  status: "OPEN" | "CLOSED";
  openingCash: string;
  openedAt: string;
  closedAt: string | null;
  closeNote: string | null;
  methods: { mode: PaymentMethod; expected: string; counted: string | null; variance: string | null }[];
  invoiceCount: number;
  salesTotal: string;
  cancelledCount: number;
  creditTotal: string;
  // Notes and coins counted at close ("500" → 4), when the cash was counted that way.
  cashNotes: Record<string, number> | null;
}

export type Shift = Omit<
  ShiftReport,
  "methods" | "invoiceCount" | "salesTotal" | "cancelledCount" | "creditTotal" | "cashNotes"
>;

export interface HeldCart {
  id: string;
  branchId: string;
  label: string | null;
  customerId: string | null;
  customerName: string | null;
  lineCount: number;
  total: string;
  cart: {
    label?: string | null;
    customerId?: string | null;
    lines: ({ kind: "ITEM"; itemId: string } | { kind: "LABOUR"; labourServiceId: string })[] &
      { quantity: number; discount?: number }[];
    billDiscount?: { type: "AMOUNT" | "PERCENT"; value: number } | null;
    vehicleNumber?: string | null;
    referredById?: string | null;
  };
  createdAt: string;
  createdBy: UserRef | null;
}

// ---- Platform admin (approves shops) ----
export interface PlatformAdmin {
  id: string;
  name: string;
  email: string;
  lastLoginAt: string | null;
  passwordChangedAt: string | null;
}

// Counts for the admin console's overview cards and nav badges.
export interface PlatformSummary {
  shops: Record<BusinessStatus, number>;
  openDemoRequests: number;
}

// "Book a quick demo" request from the landing page (platform admin console).
export interface DemoRequest {
  id: string;
  name: string | null;
  mobile: string;
  email: string | null;
  handledAt: string | null;
  createdAt: string;
}

export interface PlatformBusiness {
  id: string;
  name: string;
  legalName: string;
  city: string | null;
  stateCode: string;
  gstin: string | null;
  status: BusinessStatus;
  statusNote: string | null;
  approvedAt: string | null;
  createdAt: string;
  owner: { name: string; mobile: string | null; email: string | null; emailVerified: boolean } | null;
  branchCount: number;
  userCount: number;
}

// ---------- Phone scanner (a phone paired with the POS as a camera barcode scanner) ----------

export interface ScanSessionCreated {
  id: string;
  token: string;
  expiresAt: string;
}

export interface ScanPoll {
  scans: { id: string; code: string }[];
  phoneConnected: boolean;
  closed: boolean;
}

export interface ScanSessionInfo {
  shopName: string;
  branchName: string;
}

export interface ScanResult {
  found: boolean;
  name: string | null;
  salePrice: string | null;
}

// ---------- Purchases (suppliers, bills, debit notes, payments, orders) ----------
// Money: 2-decimal strings; quantity: 3-decimal strings; dates: YYYY-MM-DD.

export interface Supplier {
  id: string;
  name: string;
  gstType: SupplierGstType;
  gstin: string | null;
  stateCode: string;
  contactPerson: string | null;
  mobile: string | null;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  pincode: string | null;
  paymentTermsDays: number;
  notes: string | null;
  isActive: boolean;
  // Owed to the supplier in the user's branches; negative = they hold an advance from us.
  balance: string;
  overdue: string;
  openBills: number;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierDetail extends Supplier {
  advance: string;
}

export type SupplierLedgerKind = "OPENING_BALANCE" | "BILL" | "DEBIT_NOTE" | "PAYMENT" | "PAYMENT_REVERSAL";

export interface SupplierLedger {
  supplier: { id: string; name: string; gstin: string | null };
  from: string | null;
  to: string;
  scope: { branchIds: string[]; label: string };
  opening: string;
  entries: {
    date: string;
    kind: SupplierLedgerKind;
    id: string;
    number: string | null;
    reference: string | null;
    branchId: string;
    description: string;
    debit: string;
    credit: string;
    balance: string;
  }[];
  totals: { debit: string; credit: string };
  closing: string;
}

export interface PurchaseBill {
  id: string;
  branchId: string;
  kind: PurchaseBillKind;
  status: PurchaseBillStatus;
  overdue: boolean;
  number: string | null;
  supplier: { id: string; name: string };
  supplierBillNo: string;
  billDate: string;
  dueDate: string;
  taxableTotal: string;
  taxTotal: string;
  grandTotal: string;
  paidTotal: string;
  debitedTotal: string;
  outstanding: string;
  purchaseOrder: { id: string; number: string } | null;
  createdAt: string;
}

export interface PurchaseBillLine {
  id: string;
  lineNo: number;
  itemId: string;
  sku: string;
  name: string;
  hsnCode: string | null;
  unit: string;
  stockUnit: string;
  quantity: string;
  stockQty: string;
  rate: string;
  discountPercent: string;
  discount: string;
  gstRate: string;
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  landedUnitCost: string;
  returnedQty: string;
  purchaseOrderLineId: string | null;
}

export interface PurchaseBillDetail extends PurchaseBill {
  supplierGstin: string | null;
  supplierState: string;
  supplierGstType: SupplierGstType;
  supplyType: "INTRA_STATE" | "INTER_STATE";
  itcEligible: boolean;
  grossTotal: string;
  discountTotal: string;
  itemsTaxable: string;
  chargesTaxable: string;
  cgstTotal: string;
  sgstTotal: string;
  igstTotal: string;
  roundOff: string;
  note: string | null;
  lines: PurchaseBillLine[];
  charges: { id: string; label: string; amount: string; gstRate: string; cgst: string; sgst: string; igst: string; total: string }[];
  debitNotes: { id: string; number: string; noteDate: string; total: string; reason: string }[];
  settlements: {
    id: string;
    kind: "PAYMENT" | "DEBIT_NOTE";
    sourceId: string;
    label: string;
    date: string;
    amount: string;
    createdAt: string;
  }[];
  createdBy: UserRef | null;
  postedAt: string | null;
  postedBy: UserRef | null;
  cancelledAt: string | null;
  cancelledBy: UserRef | null;
  cancelReason: string | null;
}

export interface OpenPurchaseBill {
  id: string;
  number: string | null;
  supplierBillNo: string;
  billDate: string;
  dueDate: string;
  outstanding: string;
}

export interface DebitNote {
  id: string;
  branchId: string;
  number: string;
  noteDate: string;
  reason: string;
  supplier: { id: string; name: string };
  bill: { id: string; number: string | null; supplierBillNo: string };
  taxable: string;
  cgst: string;
  sgst: string;
  igst: string;
  total: string;
  createdAt: string;
}

export interface SupplierPayment {
  id: string;
  branchId: string;
  supplier: { id: string; name: string };
  mode: SupplierPaymentMethod;
  amount: string;
  paidOn: string;
  reference: string | null;
  chequeDate: string | null;
  note: string | null;
  kind: "REVERSAL" | null;
  reversesPaymentId: string | null;
  reversed: boolean;
  allocated: string;
  allocations: { billId: string; number: string | null; supplierBillNo: string; amount: string }[];
  createdBy: UserRef | null;
  createdAt: string;
}

export interface PurchaseOrder {
  id: string;
  branchId: string;
  number: string;
  status: PurchaseOrderStatus;
  supplier: { id: string; name: string };
  orderDate: string;
  expectedDate: string | null;
  lineCount: number;
  estimatedTotal: string;
  sentAt: string | null;
  createdAt: string;
}

export interface PurchaseOrderLine {
  id: string;
  lineNo: number;
  itemId: string;
  sku: string;
  name: string;
  oemPartNo: string | null;
  brandName: string | null;
  unit: string;
  hsnCode: string | null;
  gstRate: string;
  quantity: string;
  rate: string;
  receivedQty: string;
  pendingQty: string;
}

export interface PurchaseOrderDetail extends PurchaseOrder {
  note: string | null;
  supplierGstin: string | null;
  supplierStateCode: string;
  supplierAddress: string | null;
  supplierMobile: string | null;
  lines: PurchaseOrderLine[];
  bills: { id: string; number: string | null; supplierBillNo: string; billDate: string; status: string }[];
  createdBy: UserRef | null;
}

// ---------- Serial numbers and warranty ----------

export interface SerialUnit {
  id: string;
  serial: string;
  status: SerialStatus;
  item: { id: string; sku: string; name: string };
  branchId: string | null;
  invoice: { id: string; number: string; invoiceDate: string } | null;
  customer: { id: string; name: string; mobile: string } | null;
  soldAt: string | null;
  warrantyUntil: string | null;
  inWarranty: boolean | null;
  replacesSerial: string | null;
  claims: { id: string; number: string; status: WarrantyClaimStatus; createdAt: string }[];
}

export interface WarrantyClaim {
  id: string;
  number: string;
  status: WarrantyClaimStatus;
  branch: BranchSummary;
  serial: { id: string; serial: string };
  item: { id: string; sku: string; name: string };
  customer: { id: string; name: string; mobile: string } | null;
  invoice: { id: string; number: string; invoiceDate: string } | null;
  complaint: string;
  inWarranty: boolean;
  outOfWarrantyReason: string | null;
  warrantyUntil: string | null;
  supplier: { id: string; name: string } | null;
  sentAt: string | null;
  replacementSerial: string | null;
  resolution: string | null;
  resolvedAt: string | null;
  closedAt: string | null;
  createdBy: UserRef | null;
  createdAt: string;
}
