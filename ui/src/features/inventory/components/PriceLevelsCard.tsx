import { Plus, Trash2 } from "lucide-react";
import {
  EXTRA_PRICE_LEVELS,
  formatINR,
  priceWithTax,
  PRICE_LEVEL_LABELS,
  type ExtraPriceLevel,
} from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/Field";

export type LevelPriceValues = Partial<Record<ExtraPriceLevel, string>>;
export interface QtyBreakRow {
  minQty: string;
  price: string;
}

// Prices for mechanics, dealers and wholesale customers, and lower prices from a quantity on.
// Blank = that customer pays the sale price. All prices are in the item's unit and tax basis.
export function PriceLevelsCard({
  unit,
  gstRate,
  taxInclusive,
  levelPrices,
  qtyBreaks,
  errors,
  onLevelPrices,
  onQtyBreaks,
}: {
  unit: string;
  gstRate: number;
  taxInclusive: boolean;
  levelPrices: LevelPriceValues;
  qtyBreaks: QtyBreakRow[];
  errors: {
    levels: Partial<Record<ExtraPriceLevel, string>>;
    breaks?: string;
    rows: { minQty?: string; price?: string }[];
  };
  onLevelPrices: (v: LevelPriceValues) => void;
  onQtyBreaks: (v: QtyBreakRow[]) => void;
}) {
  const withGst = (v: string | undefined) => {
    const n = Number(v);
    return v && Number.isFinite(n) && n > 0 && !taxInclusive
      ? `${formatINR(priceWithTax(n, gstRate, false), { exact: true })} with GST`
      : undefined;
  };
  const setBreak = (i: number, patch: Partial<QtyBreakRow>) =>
    onQtyBreaks(qtyBreaks.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  return (
    <Card>
      <CardHeader
        title="Customer prices"
        subtitle="Leave blank and that customer pays the sale price. The POS picks the price from the customer's price level."
      />
      <CardBody className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-3">
          {EXTRA_PRICE_LEVELS.map((l) => (
            <Field key={l} label={PRICE_LEVEL_LABELS[l]} error={errors.levels[l]} helper={withGst(levelPrices[l])}>
              {(p) => (
                <Input
                  {...p}
                  type="number"
                  min={0}
                  step="0.01"
                  align="right"
                  suffix="₹"
                  value={levelPrices[l] ?? ""}
                  onChange={(e) => onLevelPrices({ ...levelPrices, [l]: e.target.value })}
                />
              )}
            </Field>
          ))}
        </div>

        <div>
          <p className="text-body font-medium text-ink">Quantity prices</p>
          <p className="mb-2 text-helper text-slate">
            A lower price per {unit} for every customer who buys at least this many (a customer's own lower price still
            wins).
          </p>
          <div className="space-y-2">
            {qtyBreaks.map((r, i) => (
              // react-doctor-disable-next-line no-array-index-as-key -- rows have no id until saved; order is stable while editing
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-start gap-2">
                <Field label={`From quantity (${unit})`} error={errors.rows[i]?.minQty}>
                  {(p) => (
                    <Input
                      {...p}
                      type="number"
                      min={0}
                      step="0.001"
                      align="right"
                      autoFocus={i === qtyBreaks.length - 1 && !r.minQty}
                      value={r.minQty}
                      onChange={(e) => setBreak(i, { minQty: e.target.value })}
                    />
                  )}
                </Field>
                <Field label={`Price per ${unit}`} error={errors.rows[i]?.price} helper={withGst(r.price)}>
                  {(p) => (
                    <Input
                      {...p}
                      type="number"
                      min={0}
                      step="0.01"
                      align="right"
                      suffix="₹"
                      value={r.price}
                      onChange={(e) => setBreak(i, { price: e.target.value })}
                    />
                  )}
                </Field>
                <button
                  type="button"
                  aria-label="Remove quantity price"
                  onClick={() => onQtyBreaks(qtyBreaks.filter((_, j) => j !== i))}
                  className="mt-6 inline-flex size-9 items-center justify-center rounded-input text-slate hover:bg-danger-50 hover:text-danger"
                >
                  <Trash2 className="size-4" />
                </button>
              </div>
            ))}
          </div>
          {errors.breaks && <p className="mt-1 text-helper text-danger">{errors.breaks}</p>}
          {qtyBreaks.length < 5 && (
            <Button
              size="sm"
              variant="ghost"
              className="mt-2"
              icon={<Plus className="size-4" />}
              onClick={() => onQtyBreaks([...qtyBreaks, { minQty: "", price: "" }])}
            >
              Add quantity price
            </Button>
          )}
        </div>
      </CardBody>
    </Card>
  );
}
