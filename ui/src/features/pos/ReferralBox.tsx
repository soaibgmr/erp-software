import { useState } from "react";
import { Wrench, X } from "lucide-react";
import { formatMobile } from "@erp-software/shared";
import { Input } from "@/components/ui/Field";
import { useCustomers } from "@/features/customers/api";
import { useDebounced } from "@/lib/hooks";

// Optional: the mechanic / garage who sent this customer. They earn their commission on the bill.
export function ReferralBox({
  value,
  customerId,
  onChange,
}: {
  value: { id: string; name: string } | null;
  customerId: string | null;
  onChange: (v: { id: string; name: string } | null) => void;
}) {
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(false);
  const debounced = useDebounced(search.trim(), 250);
  const mechanics = useCustomers({ page: 1, type: "MECHANIC", search: debounced || undefined });
  const options = (open ? (mechanics.data?.data ?? []) : []).filter((m) => m.id !== customerId).slice(0, 6);

  if (value) {
    return (
      <div className="flex items-center gap-3 border-b border-border px-4 py-2">
        <span className="shrink-0 text-helper font-medium text-slate">Sent by</span>
        <span className="flex min-w-0 flex-1 items-center gap-1.5 text-body font-medium text-ink">
          <Wrench className="size-3.5 shrink-0 text-slate" />
          <span className="truncate">{value.name}</span>
        </span>
        <button
          type="button"
          aria-label={`Remove ${value.name}`}
          onClick={() => onChange(null)}
          className="inline-flex size-7 items-center justify-center rounded-input text-slate hover:bg-danger-50 hover:text-danger"
        >
          <X className="size-4" />
        </button>
      </div>
    );
  }

  return (
    <div className="relative border-b border-border px-4 py-2">
      <div className="flex items-center gap-3">
        <label htmlFor="pos-referral" className="shrink-0 text-helper font-medium text-slate">
          Sent by
        </label>
        <Input
          id="pos-referral"
          value={search}
          autoComplete="off"
          placeholder="Mechanic / garage (optional)"
          className="h-8"
          aria-controls="pos-referral-list"
          onFocus={() => setOpen(true)}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setSearch(e.target.value);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "Escape") e.currentTarget.blur();
            if (e.key === "Enter" && options[0]) {
              e.preventDefault();
              onChange({ id: options[0].id, name: options[0].name });
              setSearch("");
            }
          }}
        />
      </div>
      {options.length > 0 && (
        <ul
          id="pos-referral-list"
          aria-label="Matching mechanics"
          className="absolute right-4 left-4 z-20 mt-1 max-h-60 overflow-y-auto rounded-card border border-border bg-surface shadow-lg"
        >
          {options.map((m) => (
            <li key={m.id}>
              <button
                type="button"
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-navy-50"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange({ id: m.id, name: m.name });
                  setSearch("");
                  setOpen(false);
                }}
              >
                <span className="truncate text-body font-medium">{m.name}</span>
                <span className="shrink-0 text-helper text-slate tabular">
                  {formatMobile(m.mobile)}
                  {Number(m.commissionPercent) > 0 && ` · ${Number(m.commissionPercent)}%`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
