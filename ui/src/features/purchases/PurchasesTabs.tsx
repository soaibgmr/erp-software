import { NavLink } from "react-router";
import type { Permission } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { cn } from "@/lib/utils";

const TABS: { to: string; label: string; permissions: Permission[] }[] = [
  { to: "/purchases/bills", label: "Purchase bills", permissions: ["purchase.view", "purchase.manage"] },
  { to: "/purchases/orders", label: "Purchase orders", permissions: ["purchase.view", "purchase.manage"] },
  { to: "/purchases/suppliers", label: "Suppliers", permissions: ["supplier.view", "supplier.manage"] },
  { to: "/purchases/payments", label: "Supplier payments", permissions: ["supplier.pay", "supplier.view"] },
  { to: "/purchases/returns", label: "Returns", permissions: ["purchase.view", "purchase.manage"] },
];

// Horizontal tabs under the Purchases page header.
export function PurchasesTabs() {
  const { can } = useAuth();
  return (
    <nav
      aria-label="Purchases"
      className="-mt-2 mb-6 flex gap-1 overflow-x-auto overflow-y-hidden border-b border-border [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {TABS.filter((t) => can(...t.permissions)).map((t) => (
        <NavLink
          key={t.to}
          to={t.to}
          className={({ isActive }) =>
            cn(
              "flex h-10 shrink-0 items-center border-b-2 px-3 text-body font-medium whitespace-nowrap",
              isActive ? "border-yellow-500 text-navy-900" : "border-transparent text-slate hover:text-ink",
            )
          }
        >
          {t.label}
        </NavLink>
      ))}
    </nav>
  );
}
