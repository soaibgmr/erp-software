import { createBrowserRouter, Navigate, Outlet, useLocation } from "react-router";
import { Loader2 } from "lucide-react";
import { useAuth } from "./auth";
import { AppShell } from "./AppShell";
import { RouteError } from "./RouteError";
import { ALL_NAV_ITEMS } from "./nav";
import { Button } from "@/components/ui/Button";
import { ErrorBanner } from "@/components/ui/States";
import { LoginPage } from "@/features/auth/LoginPage";
import { RegisterPage } from "@/features/auth/RegisterPage";
import { ForgotPasswordPage, ResetPasswordPage, VerifyEmailPage } from "@/features/auth/PasswordPages";
import { PlatformShell, PlatformShopsPage } from "@/features/platform/PlatformPages";
import { PlatformDemoRequestsPage } from "@/features/platform/DemoRequestsPage";
import { PlatformAccountPage } from "@/features/platform/PlatformAccountPage";
import { PhoneScanPage } from "@/features/pos-scanner/PhoneScanPage";
import { CustomersPage } from "@/features/customers/CustomersPage";
import { CustomerFormPage } from "@/features/customers/CustomerFormPage";
import { CustomerDetailPage } from "@/features/customers/CustomerDetailPage";
import { ReportsPage } from "@/features/reports/ReportsPage";
import { ReportViewerPage } from "@/features/reports/ReportViewerPage";
import { ComingSoonPage, NotFoundPage } from "@/features/home/ComingSoonPage";
import { DashboardPage } from "@/features/home/DashboardPage";
import { LandingPage } from "@/features/home/LandingPage";
import { HelpPage } from "@/features/help/HelpPage";
import { AdjustmentDetailPage } from "@/features/inventory/pages/AdjustmentDetailPage";
import { AdjustmentFormPage } from "@/features/inventory/pages/AdjustmentFormPage";
import { AdjustmentsPage } from "@/features/inventory/pages/AdjustmentsPage";
import { ImportPage } from "@/features/inventory/pages/ImportPage";
import { ItemDetailPage } from "@/features/inventory/pages/ItemDetailPage";
import { ItemFormPage } from "@/features/inventory/pages/ItemFormPage";
import { LabelsPrintPage } from "@/features/inventory/pages/LabelsPrintPage";
import { LabourServicesPage } from "@/features/inventory/pages/LabourServicesPage";
import { OrderListPage } from "@/features/inventory/pages/OrderListPage";
import { StockCountsPage } from "@/features/inventory/pages/StockCountsPage";
import { StockCountDetailPage } from "@/features/inventory/pages/StockCountDetailPage";
import { MastersPage } from "@/features/inventory/pages/MastersPage";
import { StockPage } from "@/features/inventory/pages/StockPage";
import { TransferDetailPage } from "@/features/inventory/pages/TransferDetailPage";
import { TransferFormPage } from "@/features/inventory/pages/TransferFormPage";
import { TransfersPage } from "@/features/inventory/pages/TransfersPage";
import { CreditNoteDetailPage } from "@/features/invoices/pages/CreditNoteDetailPage";
import { CreditNoteFormPage } from "@/features/invoices/pages/CreditNoteFormPage";
import { CreditNotesPage } from "@/features/invoices/pages/CreditNotesPage";
import { InvoiceDetailPage } from "@/features/invoices/pages/InvoiceDetailPage";
import { InvoicesPage } from "@/features/invoices/pages/InvoicesPage";
import { ShiftReportPage } from "@/features/invoices/pages/ShiftReportPage";
import { ShiftsPage } from "@/features/invoices/pages/ShiftsPage";
import { PosPage } from "@/features/pos/PosPage";
import { CreditNotePrintPage } from "@/features/print/CreditNotePrintPage";
import { InvoicePrintPage } from "@/features/print/InvoicePrintPage";
import { OrderListPrintPage } from "@/features/print/OrderListPrintPage";
import { PickListPrintPage } from "@/features/print/PickListPrintPage";
import { CustomerStatementPrintPage } from "@/features/print/CustomerStatementPrintPage";
import { VehicleHistoryPage } from "@/features/invoices/pages/VehicleHistoryPage";
import { PurchaseOrderPrintPage } from "@/features/print/PurchaseOrderPrintPage";
import { DebitNotesPage } from "@/features/purchases/DebitNotesPage";
import { PurchaseBillDetailPage } from "@/features/purchases/PurchaseBillDetailPage";
import { PurchaseBillFormPage } from "@/features/purchases/PurchaseBillFormPage";
import { PurchaseBillsPage } from "@/features/purchases/PurchaseBillsPage";
import { PurchaseOrderDetailPage } from "@/features/purchases/PurchaseOrderDetailPage";
import { PurchaseOrderFormPage } from "@/features/purchases/PurchaseOrderFormPage";
import { PurchaseOrdersPage } from "@/features/purchases/PurchaseOrdersPage";
import { ClaimDetailPage } from "@/features/warranty/ClaimDetailPage";
import { WarrantyPage } from "@/features/warranty/WarrantyPage";
import { SupplierDetailPage } from "@/features/purchases/SupplierDetailPage";
import { SupplierFormPage } from "@/features/purchases/SupplierFormPage";
import { SupplierPaymentsPage } from "@/features/purchases/SupplierPaymentsPage";
import { SuppliersPage } from "@/features/purchases/SuppliersPage";
import { ProfilePage } from "@/features/home/ProfilePage";
import { AuditLogPage } from "@/features/settings/AuditLogPage";
import { BillingSettingsPage } from "@/features/settings/BillingSettingsPage";
import { DataExportPage } from "@/features/settings/DataExportPage";
import { BranchesPage } from "@/features/settings/BranchesPage";
import { BusinessPage } from "@/features/settings/BusinessPage";
import { NumberSeriesPage } from "@/features/settings/NumberSeriesPage";
import { RolesPage } from "@/features/settings/RolesPage";
import { RequirePermission, SettingsLayout } from "@/features/settings/SettingsLayout";
import { UsersPage } from "@/features/settings/UsersPage";
import { errorMessage } from "@/lib/utils";
import type { Permission } from "@erp-software/shared";

function RequireAuth() {
  const { status, error, logout } = useAuth();
  const location = useLocation();
  // The landing page at "/" is public; every app page asks a signed-out visitor to log in.
  if (status === "signed-out")
    return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;
  // Only while the account hasn't loaded: a failed background refetch keeps the app usable.
  if (status === "loading" && error) {
    return (
      <div className="mx-auto mt-24 max-w-md px-4">
        <ErrorBanner
          title="Couldn't load your account"
          message={errorMessage(error)}
          extra={
            <Button size="sm" variant="outline" onClick={() => void logout()}>
              Sign out
            </Button>
          }
        />
      </div>
    );
  }
  if (status === "loading") {
    return (
      <div className="flex min-h-screen items-center justify-center text-slate" role="status">
        <Loader2 className="size-6 animate-spin" aria-label="Loading" />
      </div>
    );
  }
  return <Outlet />;
}

// /purchases opens the first tab the user may see (an accountant may see suppliers but not bills).
function PurchasesHome() {
  const { can } = useAuth();
  const to = can("purchase.view", "purchase.manage")
    ? "/purchases/bills"
    : can("supplier.view", "supplier.manage")
      ? "/purchases/suppliers"
      : can("supplier.pay")
        ? "/purchases/payments"
        : "/dashboard";
  return <Navigate to={to} replace />;
}

function Guard({ permissions, children }: { permissions: Permission[]; children: React.ReactNode }) {
  const { can } = useAuth();
  return can(...permissions) ? <>{children}</> : <Navigate to="/dashboard" replace />;
}

const inventoryView: Permission[] = ["inventory.view", "inventory.manage"];
const inventoryManage: Permission[] = ["inventory.manage"];
const invoiceView: Permission[] = ["invoice.view", "invoice.create"];
const purchaseView: Permission[] = ["purchase.view", "purchase.manage"];
const purchaseManage: Permission[] = ["purchase.manage"];
const supplierView: Permission[] = ["supplier.view", "supplier.manage"];
const shiftView: Permission[] = ["pos.use", "report.view"];
const warrantyView: Permission[] = ["warranty.view", "warranty.manage"];
const guarded = (path: string, permissions: Permission[], element: React.ReactNode) => ({
  path,
  element: <Guard permissions={permissions}>{element}</Guard>,
});

const settingsTab = (path: string, permission: Permission, element: React.ReactNode) => ({
  path,
  element: <RequirePermission permission={permission}>{element}</RequirePermission>,
});

// Modules scheduled for later phases render a placeholder at their real URL.
const comingSoon = ALL_NAV_ITEMS.filter((i) => i.phase).map((i) => ({
  path: `${i.to.slice(1)}/*`,
  element: <ComingSoonPage />,
}));

// The component gallery is a developer tool: only in `vite dev`, and left out of the production bundle.
const devRoutes = import.meta.env.DEV
  ? [
      {
        path: "dev/components",
        lazy: async () => ({ Component: (await import("@/features/dev/ComponentGallery")).ComponentGallery }),
      },
    ]
  : [];

export const router = createBrowserRouter([
  // One error screen for every page: a crash while rendering shows it instead of the router's default.
  {
    errorElement: <RouteError />,
    children: [
      // Public pages: the landing page (for everyone, signed in or not), log in, shop sign-up,
      // password reset and the links from emails. The app itself starts at /dashboard.
      { path: "/", element: <LandingPage /> },
      { path: "/login", element: <LoginPage /> },
      { path: "/register", element: <RegisterPage /> },
      { path: "/forgot-password", element: <ForgotPasswordPage /> },
      { path: "/reset-password", element: <ResetPasswordPage /> },
      { path: "/verify-email", element: <VerifyEmailPage /> },
      // The phone side of "Scan with phone" on the POS: no login, the QR code's link carries a one-counter token.
      { path: "/scan/:sessionId", element: <PhoneScanPage /> },
      // The platform admin's console (approves shops). Signs in on /login; its token is kept apart from shop sessions.
      // One login page for shops and the platform admin; old links to /admin/login still work.
      { path: "/admin/login", element: <Navigate to="/login" replace /> },
      {
        path: "/admin",
        element: <PlatformShell />,
        children: [
          { index: true, element: <Navigate to="/admin/shops" replace /> },
          { path: "shops", element: <PlatformShopsPage /> },
          { path: "demo-requests", element: <PlatformDemoRequestsPage /> },
          { path: "account", element: <PlatformAccountPage /> },
        ],
      },
      {
        element: <RequireAuth />,
        children: [
          // Print views render outside the app shell (no sidebar or top bar on paper).
          {
            path: "print/labels",
            element: (
              <Guard permissions={inventoryView}>
                <LabelsPrintPage />
              </Guard>
            ),
          },
          {
            path: "print/order-list",
            element: (
              <Guard permissions={inventoryView}>
                <OrderListPrintPage />
              </Guard>
            ),
          },
          {
            path: "print/customer-statement/:id",
            element: (
              <Guard permissions={["customer.view", "customer.manage"]}>
                <CustomerStatementPrintPage />
              </Guard>
            ),
          },
          {
            path: "print/pick-list/:id",
            element: (
              <Guard permissions={invoiceView}>
                <PickListPrintPage />
              </Guard>
            ),
          },
          {
            path: "print/purchase-order/:id",
            element: (
              <Guard permissions={purchaseView}>
                <PurchaseOrderPrintPage />
              </Guard>
            ),
          },
          // ?format=a4 (default) | thermal
          {
            path: "print/invoice/:id",
            element: (
              <Guard permissions={invoiceView}>
                <InvoicePrintPage />
              </Guard>
            ),
          },
          {
            path: "print/credit-note/:id",
            element: (
              <Guard permissions={invoiceView}>
                <CreditNotePrintPage />
              </Guard>
            ),
          },
          // Full-screen POS with its own header (PRD M5.1).
          {
            path: "pos",
            element: (
              <Guard permissions={["pos.use"]}>
                <PosPage />
              </Guard>
            ),
          },
          {
            element: <AppShell />,
            children: [
              { path: "dashboard", element: <DashboardPage /> },
              {
                path: "customers",
                children: [
                  {
                    index: true,
                    element: (
                      <Guard permissions={["customer.view", "customer.manage"]}>
                        <CustomersPage />
                      </Guard>
                    ),
                  },
                  {
                    path: "new",
                    element: (
                      <Guard permissions={["customer.manage"]}>
                        <CustomerFormPage />
                      </Guard>
                    ),
                  },
                  {
                    path: ":id",
                    element: (
                      <Guard permissions={["customer.view", "customer.manage"]}>
                        <CustomerDetailPage />
                      </Guard>
                    ),
                  },
                  {
                    path: ":id/edit",
                    element: (
                      <Guard permissions={["customer.manage"]}>
                        <CustomerFormPage />
                      </Guard>
                    ),
                  },
                ],
              },
              {
                path: "inventory",
                children: [
                  {
                    index: true,
                    element: (
                      <Guard permissions={inventoryView}>
                        <StockPage />
                      </Guard>
                    ),
                  },
                  guarded("items/new", inventoryManage, <ItemFormPage />),
                  guarded("items/:id", inventoryView, <ItemDetailPage />),
                  guarded("items/:id/edit", inventoryManage, <ItemFormPage />),
                  guarded("import", inventoryManage, <ImportPage />),
                  guarded("adjustments", inventoryView, <AdjustmentsPage />),
                  guarded("adjustments/new", inventoryManage, <AdjustmentFormPage />),
                  guarded("adjustments/:id", inventoryView, <AdjustmentDetailPage />),
                  guarded("transfers", inventoryView, <TransfersPage />),
                  guarded("transfers/new", inventoryManage, <TransferFormPage />),
                  guarded("transfers/:id", inventoryView, <TransferDetailPage />),
                  guarded("stock-counts", inventoryView, <StockCountsPage />),
                  guarded("stock-counts/:id", inventoryView, <StockCountDetailPage />),
                  guarded("order-list", inventoryView, <OrderListPage />),
                  guarded("labour", inventoryView, <LabourServicesPage />),
                  guarded("masters", inventoryManage, <MastersPage />),
                ],
              },
              {
                path: "warranty",
                children: [
                  { index: true, element: <Guard permissions={warrantyView}><WarrantyPage /></Guard> },
                  guarded("claims/:id", warrantyView, <ClaimDetailPage />),
                ],
              },
              {
                path: "purchases",
                children: [
                  { index: true, element: <PurchasesHome /> },
                  guarded("bills", purchaseView, <PurchaseBillsPage />),
                  guarded("bills/new", purchaseManage, <PurchaseBillFormPage />),
                  guarded("bills/:id", purchaseView, <PurchaseBillDetailPage />),
                  guarded("bills/:id/edit", purchaseManage, <PurchaseBillFormPage />),
                  guarded("orders", purchaseView, <PurchaseOrdersPage />),
                  guarded("orders/new", purchaseManage, <PurchaseOrderFormPage />),
                  guarded("orders/:id", purchaseView, <PurchaseOrderDetailPage />),
                  guarded("orders/:id/edit", purchaseManage, <PurchaseOrderFormPage />),
                  guarded("suppliers", supplierView, <SuppliersPage />),
                  guarded("suppliers/new", ["supplier.manage"], <SupplierFormPage />),
                  guarded("suppliers/:id", supplierView, <SupplierDetailPage />),
                  guarded("suppliers/:id/edit", ["supplier.manage"], <SupplierFormPage />),
                  guarded("payments", ["supplier.pay", "supplier.view"], <SupplierPaymentsPage />),
                  guarded("returns", purchaseView, <DebitNotesPage />),
                ],
              },
              {
                path: "invoices",
                children: [
                  {
                    index: true,
                    element: (
                      <Guard permissions={invoiceView}>
                        <InvoicesPage />
                      </Guard>
                    ),
                  },
                  guarded("credit-notes", invoiceView, <CreditNotesPage />),
                  guarded("credit-notes/:id", invoiceView, <CreditNoteDetailPage />),
                  guarded("shifts", shiftView, <ShiftsPage />),
                  guarded("shifts/:id", shiftView, <ShiftReportPage />),
                  guarded("vehicle-history", invoiceView, <VehicleHistoryPage />),
                  guarded(":id", invoiceView, <InvoiceDetailPage />),
                  guarded(":id/credit-note", ["invoice.cancel"], <CreditNoteFormPage />),
                ],
              },
              {
                path: "reports",
                children: [
                  {
                    index: true,
                    element: (
                      <Guard permissions={["report.view"]}>
                        <ReportsPage />
                      </Guard>
                    ),
                  },
                  guarded(":name", ["report.view"], <ReportViewerPage />),
                ],
              },
              {
                path: "settings",
                element: <SettingsLayout />,
                children: [
                  settingsTab("business", "settings.manage", <BusinessPage />),
                  settingsTab("branches", "branch.manage", <BranchesPage />),
                  settingsTab("users", "user.manage", <UsersPage />),
                  settingsTab("roles", "role.manage", <RolesPage />),
                  settingsTab("number-series", "settings.manage", <NumberSeriesPage />),
                  settingsTab("billing", "settings.manage", <BillingSettingsPage />),
                  settingsTab("audit", "audit.view", <AuditLogPage />),
                  settingsTab("data", "settings.manage", <DataExportPage />),
                ],
              },
              { path: "profile", element: <ProfilePage /> },
              { path: "help", element: <HelpPage /> },
              ...devRoutes,
              ...comingSoon,
              { path: "*", element: <NotFoundPage /> },
            ],
          },
        ],
      },
    ],
  },
]);
