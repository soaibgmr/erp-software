import { Router } from "express";
import { sendSuccess } from "../common/api-response";
import { isSwaggerEnabled } from "../config/env";
import { docsRouter } from "../docs/docs.routes";
import { verifyClientId } from "../middleware/client-id";
import { auditRouter } from "./audit/audit.routes";
import { branchesRouter } from "./branches/branch.routes";
import { businessRouter } from "./business/business.routes";
import {
  brandsRouter,
  hsnSacRouter,
  itemCategoriesRouter,
  vehicleMakesRouter,
  vehicleModelsRouter,
} from "./catalog/catalog.routes";
import { dashboardRouter } from "./dashboard/dashboard.routes";
import { reportsRouter } from "./reports/report.routes";
import { customersRouter } from "./customers/customer.routes";
import { documentSequencesRouter } from "./document-sequences/document-sequence.routes";
import { healthRouter } from "./health/health.routes";
import { creditNotesRouter, invoicesRouter, paymentsRouter } from "./invoices/invoice.routes";
import { itemsRouter } from "./items/item.routes";
import { labourServicesRouter } from "./labour-services/labour-service.routes";
import { orderListRouter } from "./order-list/order-list.routes";
import { stockCountsRouter } from "./stock-counts/stock-count.routes";
import {
  einvoiceStatusRouter,
  gstinRouter,
  invoiceEinvoiceRouter,
  invoiceEwayBillRouter,
} from "./e-invoice/edoc.routes";
import { permissionsRouter, rolesRouter } from "./roles/role.routes";
import { posRouter } from "./pos/pos.routes";
import { phoneScannerRouter, posScanSessionsRouter } from "./pos-scanner/pos-scanner.routes";
import { settingsRouter } from "./settings/settings.routes";
import { shiftsRouter } from "./shifts/shift.routes";
import { stockRouter } from "./stock/stock.routes";
import { authRouter, usersRouter } from "./users/user.routes";
import { platformRouter } from "./platform/platform.routes";
import { debitNotesRouter, purchaseBillsRouter, supplierPaymentsRouter } from "./purchases/purchase.routes";
import { purchaseOrdersRouter } from "./purchase-orders/purchase-order.routes";
import { suppliersRouter } from "./suppliers/supplier.routes";
import { itemSerialsRouter, serialsRouter, warrantyClaimsRouter } from "./warranty/warranty.routes";
import { dataExportRouter } from "./data-export/data-export.routes";

// Every router in the app is mounted here. Add new modules to `apiRoutes`.

// Mounted at / — no clientid header required.
export const publicRoutes = Router();

publicRoutes.get("/", (req, res) => {
  sendSuccess(res, null, { message: "ERP Software API" });
});
if (isSwaggerEnabled) publicRoutes.use("/docs", docsRouter);

// Mounted at /api/v1 — every request must carry a valid clientid header,
// except health (load balancers, uptime checks), which is registered before the check.
export const apiRoutes = Router();

apiRoutes.use("/health", healthRouter);

apiRoutes.use(verifyClientId);

apiRoutes.use("/auth", authRouter);
// The platform admin's console (approves shops); separate tokens, no shop data.
apiRoutes.use("/platform", platformRouter);
apiRoutes.use("/users", usersRouter);
apiRoutes.use("/roles", rolesRouter);
apiRoutes.use("/permissions", permissionsRouter);
apiRoutes.use("/business", businessRouter);
apiRoutes.use("/branches", branchesRouter);
apiRoutes.use("/settings", settingsRouter);
apiRoutes.use("/document-sequences", documentSequencesRouter);
apiRoutes.use("/customers", customersRouter);
apiRoutes.use("/audit-logs", auditRouter);

// Phase 2: catalog, items and stock
apiRoutes.use("/item-categories", itemCategoriesRouter);
apiRoutes.use("/brands", brandsRouter);
apiRoutes.use("/hsn-sac", hsnSacRouter);
apiRoutes.use("/vehicle-makes", vehicleMakesRouter);
apiRoutes.use("/vehicle-models", vehicleModelsRouter);
apiRoutes.use("/items/:itemId/serials", itemSerialsRouter);
apiRoutes.use("/items", itemsRouter);
apiRoutes.use("/labour-services", labourServicesRouter);
apiRoutes.use("/stock", stockRouter);
apiRoutes.use("/order-list", orderListRouter);
apiRoutes.use("/stock-counts", stockCountsRouter);

// Phase 3: POS billing and invoices
apiRoutes.use("/shifts", shiftsRouter);
// Phone scanner: the PC side is mounted before /pos so it skips that router's middleware.
apiRoutes.use("/pos/scan-sessions", posScanSessionsRouter);
apiRoutes.use("/scan-sessions", phoneScannerRouter);
apiRoutes.use("/pos", posRouter);
// Phase 7: e-invoice and e-way bill (nested routes before /invoices).
apiRoutes.use("/invoices/:id/e-invoice", invoiceEinvoiceRouter);
apiRoutes.use("/invoices/:id/e-way-bill", invoiceEwayBillRouter);
apiRoutes.use("/e-invoice", einvoiceStatusRouter);
apiRoutes.use("/gstin", gstinRouter);
apiRoutes.use("/invoices", invoicesRouter);
apiRoutes.use("/payments", paymentsRouter);
apiRoutes.use("/credit-notes", creditNotesRouter);

// Purchases (brought back 2026-12-16)
apiRoutes.use("/suppliers", suppliersRouter);
apiRoutes.use("/purchase-bills", purchaseBillsRouter);
apiRoutes.use("/debit-notes", debitNotesRouter);
apiRoutes.use("/supplier-payments", supplierPaymentsRouter);
apiRoutes.use("/purchase-orders", purchaseOrdersRouter);

// Phase 4: serial numbers and warranty
apiRoutes.use("/serials", serialsRouter);
apiRoutes.use("/warranty-claims", warrantyClaimsRouter);

// Phase 5: download all my data
apiRoutes.use("/data-export", dataExportRouter);

// Phase 6: dashboard and reports
apiRoutes.use("/dashboard", dashboardRouter);
apiRoutes.use("/reports", reportsRouter);
