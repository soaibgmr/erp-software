import { CASH_DENOMINATIONS, formatINR } from "@erp-software/shared";
import { Input } from "@/components/ui/Field";

// Count the drawer note by note: how many of each ₹500, ₹200 … ₹1; the total is the cash counted.
export function CashNotesCounter({
  notes,
  onChange,
}: {
  notes: Record<string, string>;
  onChange: (notes: Record<string, string>) => void;
}) {
  return (
    <div className="grid grid-cols-3 gap-x-4 gap-y-2 rounded-input border border-border bg-canvas p-3 sm:grid-cols-3">
      {CASH_DENOMINATIONS.map((d) => {
        const n = Number(notes[d] || 0);
        return (
          <label key={d} className="flex items-center gap-2 text-body">
            <span className="w-12 text-right font-medium text-ink tabular">₹{d}</span>
            <span className="text-slate">×</span>
            <Input
              aria-label={`Number of ₹${d} ${d >= 10 ? "notes" : "coins"}`}
              inputMode="numeric"
              align="right"
              placeholder="0"
              value={notes[d] ?? ""}
              onChange={(e) => onChange({ ...notes, [d]: e.target.value.replace(/\D/g, "") })}
            />
            <span className="sr-only">{formatINR(n * d)}</span>
          </label>
        );
      })}
    </div>
  );
}
