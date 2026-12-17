// Permission catalog. Roles store a list of these codes; the API checks them with
// requirePermission() and the UI uses them to show or hide menus and actions.

export const PERMISSION_GROUPS = [
  {
    group: "Sales",
    permissions: [
      { code: "dashboard.view", label: "View dashboard" },
      { code: "pos.use", label: "Use POS billing" },
      { code: "invoice.view", label: "View invoices" },
      { code: "invoice.create", label: "Create invoices and record payments" },
      { code: "invoice.cancel", label: "Cancel invoices / issue credit notes" },
      { code: "einvoice.manage", label: "Generate and cancel e-invoices (IRN) and e-way bills" },
      { code: "discount.override", label: "Approve discounts above the limit" },
      { code: "credit.override", label: "Allow dues above the customer's limit" },
      { code: "customer.view", label: "View customers" },
      { code: "customer.manage", label: "Create and edit customers" },
      { code: "dues.opening", label: "Enter customers' old dues (opening balance)" },
    ],
  },
  {
    group: "Vehicles",
    permissions: [
      { code: "vehicle.view", label: "View vehicle makes and models" },
      { code: "vehicle.manage", label: "Edit vehicle makes and models" },
    ],
  },
  {
    group: "Stock",
    permissions: [
      { code: "inventory.view", label: "View inventory" },
      { code: "inventory.manage", label: "Manage items, stock adjustments and transfers" },
      { code: "stock.approve", label: "Approve stock adjustments above the limit" },
      { code: "cost.view", label: "See purchase cost, average cost and profit" },
    ],
  },
  {
    group: "Warranty",
    permissions: [
      { code: "warranty.view", label: "Look up serial numbers, warranty and claims" },
      { code: "warranty.manage", label: "Open and settle warranty claims, add serials to stock" },
    ],
  },
  {
    group: "Purchases",
    permissions: [
      { code: "supplier.view", label: "View suppliers and their ledger" },
      { code: "supplier.manage", label: "Create and edit suppliers" },
      { code: "purchase.view", label: "View purchase bills, returns and orders" },
      { code: "purchase.manage", label: "Enter purchase bills, returns and purchase orders" },
      { code: "supplier.pay", label: "Record payments to suppliers" },
    ],
  },
  {
    group: "Admin",
    permissions: [
      { code: "report.view", label: "View reports" },
      { code: "settings.manage", label: "Manage business settings and number series" },
      { code: "branch.manage", label: "Manage branches" },
      { code: "user.manage", label: "Manage users" },
      { code: "role.manage", label: "Manage roles and permissions" },
      { code: "audit.view", label: "View audit log" },
    ],
  },
] as const;

export type Permission = (typeof PERMISSION_GROUPS)[number]["permissions"][number]["code"];

export const PERMISSIONS: readonly Permission[] = PERMISSION_GROUPS.flatMap((g) => g.permissions.map((p) => p.code));

export function isPermission(value: string): value is Permission {
  return (PERMISSIONS as readonly string[]).includes(value);
}

// System roles seeded on a fresh install. OWNER bypasses permission and branch checks.
export const SYSTEM_ROLE_KEYS = ["OWNER", "BRANCH_MANAGER", "COUNTER", "STOREKEEPER", "ACCOUNTANT"] as const;

export type SystemRoleKey = (typeof SYSTEM_ROLE_KEYS)[number];

export const SYSTEM_ROLES: Record<SystemRoleKey, { name: string; description: string; permissions: Permission[] }> = {
  OWNER: {
    name: "Owner",
    description: "Full access to every branch, settings and reports.",
    permissions: [...PERMISSIONS],
  },
  BRANCH_MANAGER: {
    name: "Branch manager",
    description: "Runs a branch; approves cancellations, discounts and stock adjustments.",
    permissions: [
      "dashboard.view",
      "pos.use",
      "invoice.view",
      "invoice.create",
      "invoice.cancel",
      "einvoice.manage",
      "discount.override",
      "credit.override",
      "customer.view",
      "customer.manage",
      "dues.opening",
      "vehicle.view",
      "vehicle.manage",
      "inventory.view",
      "inventory.manage",
      "stock.approve",
      "cost.view",
      "warranty.view",
      "warranty.manage",
      "supplier.view",
      "supplier.manage",
      "purchase.view",
      "purchase.manage",
      "supplier.pay",
      "report.view",
      "audit.view",
    ],
  },
  COUNTER: {
    name: "Counter",
    description: "Cashier: POS billing, invoices, customers and shifts.",
    permissions: [
      "dashboard.view",
      "pos.use",
      "invoice.view",
      "invoice.create",
      "customer.view",
      "customer.manage",
      "vehicle.view",
      "inventory.view",
      "warranty.view",
      "warranty.manage",
    ],
  },
  STOREKEEPER: {
    name: "Storekeeper",
    description: "Items, stock adjustments, transfers and purchase entry.",
    permissions: [
      "inventory.view",
      "inventory.manage",
      "cost.view",
      "warranty.view",
      "warranty.manage",
      "supplier.view",
      "purchase.view",
      "purchase.manage",
    ],
  },
  ACCOUNTANT: {
    name: "Accountant",
    description: "Invoices, payments, customers' and suppliers' dues and GST reports.",
    permissions: [
      "dashboard.view",
      "invoice.view",
      "invoice.create",
      "einvoice.manage",
      "customer.view",
      "cost.view",
      "supplier.view",
      "supplier.manage",
      "purchase.view",
      "supplier.pay",
      "report.view",
    ],
  },
};
