import { useState } from "react";
import { ewayBillSchema, TRANSPORT_MODE_LABELS, TRANSPORT_MODES, type TransportMode } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Field, FormGrid, Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useToast } from "@/components/ui/Toast";
import { ApiError } from "@/lib/api-client";
import type { InvoiceEdoc } from "@/lib/types";
import { errorMessage } from "@/lib/utils";
import { useSaveEwayBill } from "./api";

interface Target {
  id: string;
  number: string;
  edoc: InvoiceEdoc | null;
  // The GST provider can make the e-way bill from the IRN; otherwise the number is typed in.
  canGenerate: boolean;
}

// E-way bill part B: how the goods travel, plus its number (typed, or made through the GST provider).
export function EwayBillDialog({ invoice, onClose }: { invoice: Target | null; onClose: () => void }) {
  return invoice ? <EwayBillForm key={invoice.id} invoice={invoice} onClose={onClose} /> : null;
}

type Values = {
  mode: TransportMode;
  distanceKm: string;
  vehicleNumber: string;
  transporterId: string;
  transporterName: string;
  transportDocNo: string;
  transportDocDate: string;
  ewbNo: string;
};

function EwayBillForm({ invoice, onClose }: { invoice: Target; onClose: () => void }) {
  const t = invoice.edoc?.transport;
  const [v, setV] = useState<Values>({
    mode: t?.mode ?? "ROAD",
    distanceKm: t ? String(t.distanceKm) : "",
    vehicleNumber: t?.vehicleNumber ?? "",
    transporterId: t?.transporterId ?? "",
    transporterName: t?.transporterName ?? "",
    transportDocNo: t?.transportDocNo ?? "",
    transportDocDate: t?.transportDocDate ?? "",
    ewbNo: invoice.edoc?.ewbNo ?? "",
  });
  const [errors, setErrors] = useState<Partial<Record<keyof Values, string>>>({});
  const save = useSaveEwayBill(invoice.id);
  const toast = useToast();
  const [generating, setGenerating] = useState(false);

  const set = (k: keyof Values) => (e: { target: { value: string } }) => {
    setV((old) => ({ ...old, [k]: e.target.value }));
    setErrors((old) => ({ ...old, [k]: undefined }));
  };

  const submit = async (generate: boolean) => {
    const parsed = ewayBillSchema.safeParse({
      mode: v.mode,
      distanceKm: v.distanceKm.trim() === "" ? undefined : v.distanceKm,
      vehicleNumber: v.vehicleNumber || null,
      transporterId: v.transporterId || null,
      transporterName: v.transporterName || null,
      transportDocNo: v.transportDocNo || null,
      transportDocDate: v.transportDocDate || null,
      // Generating asks the provider for the number; saving keeps (or clears) the typed one.
      ...(generate ? {} : { ewbNo: v.ewbNo || null }),
      generate,
    });
    if (!parsed.success) {
      const next: Partial<Record<keyof Values, string>> = {};
      for (const issue of parsed.error.issues) {
        const key = (issue.path[0] === "distanceKm" ? "distanceKm" : issue.path[0]) as keyof Values;
        next[key] ??= key === "distanceKm" && v.distanceKm.trim() === "" ? "Enter the distance in km" : issue.message;
      }
      setErrors(next);
      return;
    }
    setGenerating(generate);
    try {
      const edoc = await save.mutateAsync(parsed.data);
      toast({
        message: edoc.ewbNo ? `E-way bill ${edoc.ewbNo} saved on ${invoice.number}` : `Transport details saved`,
      });
      onClose();
    } catch (err) {
      const fields = err instanceof ApiError ? err.fieldErrors : {};
      if (Object.keys(fields).length) setErrors(fields as Partial<Record<keyof Values, string>>);
      else toast({ message: errorMessage(err), tone: "error" });
    }
  };

  const road = v.mode === "ROAD";

  return (
    <Modal
      open
      size="md"
      onClose={onClose}
      title={`E-way bill for ${invoice.number}`}
      footer={
        <>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          {invoice.canGenerate && (
            <Button
              variant="outline"
              loading={save.isPending && generating}
              loadingText="Generating…"
              disabled={save.isPending}
              onClick={() => void submit(true)}
            >
              Generate e-way bill
            </Button>
          )}
          <Button
            loading={save.isPending && !generating}
            loadingText="Saving…"
            disabled={save.isPending}
            onClick={() => void submit(false)}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-body text-slate">
          {invoice.canGenerate
            ? "Fill in how the goods travel, then Generate e-way bill. Or make it on the e-way bill portal and type its number here."
            : "Make the e-way bill on the e-way bill portal, then type its number and the transport details here so they print on the bill."}
        </p>
        <FormGrid>
          <Field label="Transport by">
            {(p) => (
              <Select {...p} value={v.mode} onChange={set("mode")}>
                {TRANSPORT_MODES.map((m) => (
                  <option key={m} value={m}>
                    {TRANSPORT_MODE_LABELS[m]}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field
            label="Distance (km)"
            required
            error={errors.distanceKm}
            helper="From your shop to the delivery place."
          >
            {(p) => <Input {...p} inputMode="numeric" value={v.distanceKm} onChange={set("distanceKm")} />}
          </Field>
          {road && (
            <Field label="Vehicle no." error={errors.vehicleNumber} helper="Like KL07CB4412.">
              {(p) => (
                <Input
                  {...p}
                  className="uppercase"
                  autoComplete="off"
                  spellCheck={false}
                  value={v.vehicleNumber}
                  onChange={set("vehicleNumber")}
                />
              )}
            </Field>
          )}
          <Field
            label="Transporter ID"
            error={errors.transporterId}
            helper={road ? "If a transporter carries the goods (their GSTIN or TRANSIN)." : undefined}
          >
            {(p) => <Input {...p} className="uppercase" value={v.transporterId} onChange={set("transporterId")} />}
          </Field>
          <Field label="Transporter name" error={errors.transporterName}>
            {(p) => <Input {...p} value={v.transporterName} onChange={set("transporterName")} />}
          </Field>
          <Field
            label={road ? "LR number" : "RR / airway bill / bill of lading no."}
            required={!road}
            error={errors.transportDocNo}
          >
            {(p) => <Input {...p} value={v.transportDocNo} onChange={set("transportDocNo")} />}
          </Field>
          <Field label="Document date" error={errors.transportDocDate}>
            {(p) => <Input {...p} type="date" value={v.transportDocDate} onChange={set("transportDocDate")} />}
          </Field>
          <Field
            label="E-way bill no."
            error={errors.ewbNo}
            helper="12 digits, if you made it on the e-way bill portal."
          >
            {(p) => <Input {...p} inputMode="numeric" maxLength={14} value={v.ewbNo} onChange={set("ewbNo")} />}
          </Field>
        </FormGrid>
      </div>
    </Modal>
  );
}
