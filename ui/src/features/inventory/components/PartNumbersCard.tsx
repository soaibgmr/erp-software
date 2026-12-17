import { Plus, Trash2 } from "lucide-react";
import { PART_NUMBER_KIND_LABELS, PART_NUMBER_KINDS, type PartNumberKind } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Input, Select } from "@/components/ui/Field";

export interface PartNumberRow {
  kind: PartNumberKind;
  number: string;
  brandName?: string | null;
}

// Extra numbers the part is known by. The POS and every search find the item by any of them,
// ignoring spaces and dashes.
export function PartNumbersCard({
  value,
  error,
  onChange,
}: {
  value: PartNumberRow[];
  error?: string;
  onChange: (v: PartNumberRow[]) => void;
}) {
  const set = (i: number, patch: Partial<PartNumberRow>) =>
    onChange(value.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  return (
    <Card>
      <CardHeader
        title="Other part numbers"
        subtitle="OEM, other brands' and old numbers. Search finds the part by any of them."
      />
      <CardBody className="space-y-2">
        {value.map((r, i) => (
          // react-doctor-disable-next-line no-array-index-as-key -- rows have no id until saved; order is stable while editing
          <div key={i} className="grid grid-cols-[110px_minmax(0,1fr)_minmax(0,1fr)_auto] items-center gap-2">
            <Select
              aria-label="Kind of number"
              value={r.kind}
              onChange={(e) => set(i, { kind: e.target.value as PartNumberKind })}
            >
              {PART_NUMBER_KINDS.map((k) => (
                <option key={k} value={k}>
                  {PART_NUMBER_KIND_LABELS[k]}
                </option>
              ))}
            </Select>
            <Input
              aria-label="Part number"
              className="font-mono"
              placeholder="16510-M68-K00"
              autoFocus={i === value.length - 1 && !r.number}
              value={r.number}
              onChange={(e) => set(i, { number: e.target.value })}
            />
            <Input
              aria-label="Brand of this number"
              placeholder="Brand (optional)"
              value={r.brandName ?? ""}
              onChange={(e) => set(i, { brandName: e.target.value })}
            />
            <button
              type="button"
              aria-label={`Remove ${r.number || "part number"}`}
              onClick={() => onChange(value.filter((_, j) => j !== i))}
              className="inline-flex size-9 items-center justify-center rounded-input text-slate hover:bg-danger-50 hover:text-danger"
            >
              <Trash2 className="size-4" />
            </button>
          </div>
        ))}
        {error && <p className="text-helper text-danger">{error}</p>}
        <Button
          variant="outline"
          size="sm"
          icon={<Plus className="size-4" />}
          disabled={value.length >= 20}
          onClick={() =>
            onChange([...value, { kind: value.length ? "AFTERMARKET" : "OEM", number: "", brandName: "" }])
          }
        >
          Add number
        </Button>
      </CardBody>
    </Card>
  );
}
