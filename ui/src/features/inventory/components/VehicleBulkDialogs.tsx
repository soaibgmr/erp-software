import { useState } from "react";
import {
  COMMON_INDIAN_VEHICLES,
  csvToObjects,
  VEHICLE_TYPE_LABELS,
  VEHICLE_TYPES,
  type VehicleType,
} from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Checkbox } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import type { VehicleImportResult } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { useVehicleBulk } from "../api";

const summary = (r: VehicleImportResult) =>
  `${r.modelsAdded} model${r.modelsAdded === 1 ? "" : "s"} and ${r.makesAdded} make${r.makesAdded === 1 ? "" : "s"} added` +
  (r.skipped ? `; ${r.skipped} already there` : "");

const countFor = (types: VehicleType[]) => {
  const wanted = new Set(types);
  return COMMON_INDIAN_VEHICLES.reduce((n, m) => n + m.models.filter((x) => wanted.has(x.type)).length, 0);
};

// One click: the common Indian makes and models of the kinds the shop deals in.
export function LoadCommonVehiclesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { loadCommon } = useVehicleBulk();
  const toast = useToast();
  const [types, setTypes] = useState<VehicleType[]>(["CAR", "TWO_WHEELER"]);
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Add common Indian vehicles"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
          <Button
            loading={loadCommon.isPending}
            disabled={!types.length}
            onClick={async () => {
              try {
                toast({ message: summary(await loadCommon.mutateAsync(types)) });
                onClose();
              } catch (err) {
                toast({ message: errorMessage(err), tone: "error" });
              }
            }}
          >
            Add {countFor(types)} models
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-body text-slate">
          Adds popular makes and models (Maruti Suzuki Swift, Hero Splendor Plus, Tata Ace…). Ones you already have are
          skipped. Add variants, fuel and years later by editing a model.
        </p>
        {VEHICLE_TYPES.map((t) => (
          <Checkbox
            key={t}
            label={VEHICLE_TYPE_LABELS[t]}
            description={`${countFor([t])} models`}
            checked={types.includes(t)}
            onChange={(e) => setTypes((ts) => (e.target.checked ? [...ts, t] : ts.filter((x) => x !== t)))}
          />
        ))}
      </div>
    </Modal>
  );
}

// CSV with Make, Model, Variant, Type, Fuel, Year from, Year to. Nothing is saved while a row has an error.
export function ImportVehiclesDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { importRows } = useVehicleBulk();
  const toast = useToast();
  const [rows, setRows] = useState<Record<string, string>[] | null>(null);
  const [fileName, setFileName] = useState("");
  const [result, setResult] = useState<VehicleImportResult | null>(null);

  const close = () => {
    setRows(null);
    setResult(null);
    setFileName("");
    onClose();
  };

  return (
    <Modal
      open={open}
      onClose={close}
      title="Import vehicle models"
      footer={
        <>
          <Button variant="ghost" onClick={close}>
            Close
          </Button>
          <Button
            loading={importRows.isPending}
            disabled={!rows?.length}
            onClick={async () => {
              try {
                const r = await importRows.mutateAsync(rows!);
                setResult(r);
                if (!r.errors.length) {
                  toast({ message: summary(r) });
                  close();
                }
              } catch (err) {
                toast({ message: errorMessage(err), tone: "error" });
              }
            }}
          >
            Import {rows?.length ?? 0} rows
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-body text-slate">
          A CSV file with the columns <span className="font-medium text-ink">Make, Model</span> and, if you have them,{" "}
          <span className="font-medium text-ink">Variant, Type, Fuel, Year from, Year to</span>. Type is Car,
          Two-wheeler, Three-wheeler, Commercial or Tractor. Rows already in your list are skipped.
        </p>
        <label className="flex cursor-pointer flex-col items-center gap-1 rounded-card border border-dashed border-border bg-canvas px-4 py-6 text-center hover:border-navy-600">
          <span className="text-body font-medium text-navy-700">{fileName || "Choose a CSV file"}</span>
          {rows && <span className="text-helper text-slate">{rows.length} rows found</span>}
          <input
            type="file"
            accept=".csv,text/csv"
            className="sr-only"
            onChange={async (e) => {
              const file = e.target.files?.[0];
              if (!file) return;
              setResult(null);
              setFileName(file.name);
              setRows(csvToObjects(await file.text()).rows);
            }}
          />
        </label>
        {result && result.errors.length > 0 && (
          <div className="max-h-48 overflow-y-auto rounded-card border border-danger bg-danger-50 p-3 text-helper text-danger">
            <p className="mb-1 font-semibold">Fix these rows and choose the file again. Nothing was saved.</p>
            {result.errors.slice(0, 50).map((e) => (
              <p key={e.row}>
                Row {e.row}: {e.message}
              </p>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
}
