import { useState } from "react";
import { Download } from "lucide-react";
import { EXPORT_DATASET_INFO, EXPORT_DATASETS, type ExportDataset } from "@erp-software/shared";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { SegmentedControl } from "@/components/ui/Controls";
import { Field, Input } from "@/components/ui/Field";
import { useToast } from "@/components/ui/Toast";
import { api } from "@/lib/api-client";
import { errorMessage } from "@/lib/utils";
import { financialYearStartOf, todayInIndia } from "./data-export-dates";

// "Download all my data": the owner can take every record out of the app, as Excel or CSV.
export function DataExportPage() {
  const toast = useToast();
  const today = todayInIndia();
  const [from, setFrom] = useState(() => financialYearStartOf(today));
  const [to, setTo] = useState(today);
  const [format, setFormat] = useState<"xlsx" | "csv">("xlsx");
  const [busy, setBusy] = useState<ExportDataset | null>(null);

  const download = async (dataset: ExportDataset) => {
    setBusy(dataset);
    try {
      const dated = EXPORT_DATASET_INFO[dataset].dated;
      await api.download(`/data-export/${dataset}`, { format, ...(dated && { from, to }) });
    } catch (err) {
      toast({ message: errorMessage(err), tone: "error" });
    } finally {
      setBusy(null);
    }
  };

  const masters = EXPORT_DATASETS.filter((d) => !EXPORT_DATASET_INFO[d].dated);
  const dated = EXPORT_DATASETS.filter((d) => EXPORT_DATASET_INFO[d].dated);

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader
          title="Download all your data"
          subtitle="Your shop's data belongs to you. Download it any time, for your accountant or as your own backup. Every branch is included."
        />
        <CardBody>
          <SegmentedControl
            label="File type"
            value={format}
            onChange={setFormat}
            options={[
              { value: "xlsx", label: "Excel" },
              { value: "csv", label: "CSV" },
            ]}
          />
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="Lists" subtitle="Everything, as it is today." />
        <DatasetList datasets={masters} busy={busy} onDownload={download} />
      </Card>

      <Card>
        <CardHeader
          title="Bills, payments and stock movements"
          subtitle="Choose the period (at most about a year per file)."
        />
        <CardBody>
          <div className="grid max-w-md grid-cols-2 gap-3">
            <Field label="From">
              {(p) => <Input {...p} type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} />}
            </Field>
            <Field label="To">
              {(p) => (
                <Input {...p} type="date" value={to} min={from} max={today} onChange={(e) => setTo(e.target.value)} />
              )}
            </Field>
          </div>
        </CardBody>
        <DatasetList datasets={dated} busy={busy} onDownload={download} />
      </Card>
    </div>
  );
}

function DatasetList({
  datasets,
  busy,
  onDownload,
}: {
  datasets: ExportDataset[];
  busy: ExportDataset | null;
  onDownload: (d: ExportDataset) => void;
}) {
  return (
    <ul className="border-t border-border">
      {datasets.map((d) => (
        <li key={d} className="flex items-center gap-4 border-b border-border px-6 py-3 last:border-0">
          <div className="min-w-0 flex-1">
            <p className="text-body font-medium text-ink">{EXPORT_DATASET_INFO[d].label}</p>
            <p className="text-helper text-slate">{EXPORT_DATASET_INFO[d].description}</p>
          </div>
          <Button
            variant="outline"
            size="sm"
            icon={<Download className="size-4" />}
            loading={busy === d}
            disabled={busy !== null && busy !== d}
            onClick={() => onDownload(d)}
          >
            Download
          </Button>
        </li>
      ))}
    </ul>
  );
}
