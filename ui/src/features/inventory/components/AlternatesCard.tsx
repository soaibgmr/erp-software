import { X } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { ItemPicker } from "./ItemPicker";

export interface AlternateRef {
  id: string;
  label: string;
}

// Parts the counter can sell instead (another brand of the same filter, say). Saved both ways.
export function AlternatesCard({
  value,
  selfId,
  error,
  onChange,
}: {
  value: AlternateRef[];
  selfId?: string;
  error?: string;
  onChange: (v: AlternateRef[]) => void;
}) {
  return (
    <Card>
      <CardHeader
        title="Alternate parts"
        subtitle="Shown at the counter when this part is out of stock. Linked both ways."
      />
      <CardBody className="space-y-3">
        {value.length > 0 && (
          <ul className="flex flex-wrap gap-2">
            {value.map((a) => (
              <li
                key={a.id}
                className="inline-flex h-8 max-w-full items-center gap-1.5 rounded-full bg-navy-50 pr-1 pl-3 text-helper text-navy-700"
              >
                <span className="truncate">{a.label}</span>
                <button
                  type="button"
                  aria-label={`Remove ${a.label}`}
                  onClick={() => onChange(value.filter((x) => x.id !== a.id))}
                  className="inline-flex size-6 shrink-0 items-center justify-center rounded-full hover:bg-navy-100"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
        <ItemPicker
          placeholder="Search a part to add as an alternate"
          exclude={[...value.map((a) => a.id), ...(selfId ? [selfId] : [])]}
          onSelect={(i) => onChange([...value, { id: i.id, label: `${i.name} (${i.sku})` }])}
        />
        {error && <p className="text-helper text-danger">{error}</p>}
      </CardBody>
    </Card>
  );
}
