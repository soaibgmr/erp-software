import { forwardRef, useRef, useState } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Car, Loader2, MapPin, PackageSearch, Search, Wrench, X } from "lucide-react";
import { formatINR, formatQty } from "@erp-software/shared";
import { useAuth } from "@/app/auth";
import { Chip } from "@/components/ui/Controls";
import { Input, Select } from "@/components/ui/Field";
import { Modal } from "@/components/ui/Modal";
import { useHotkey } from "@/app/hotkeys";
import { vehicleLabel } from "@/features/inventory/components/vehicle-label";
import { EmptyState, ErrorBanner, Skeleton } from "@/components/ui/States";
import { useCatalog } from "@/features/inventory/api";
import { ApiError, api } from "@/lib/api-client";
import { useDebounced } from "@/lib/hooks";
import type { Item, LabourService } from "@/lib/types";
import { cn, errorMessage } from "@/lib/utils";
import { isScan } from "./cart";
import { itemToLine, type NewLine } from "./item-to-line";
import { rememberItems, searchOfflineItems } from "./offline-store";

const labourToLine = (l: LabourService): NewLine => ({
  kind: "LABOUR",
  id: l.id,
  name: l.name,
  sku: l.code,
  unit: "SVC",
  rate: Number(l.rate),
  gstRate: l.gstRate,
  taxInclusive: false,
  available: null,
  baseUnit: "SVC",
  baseRate: Number(l.rate),
  baseAvailable: null,
});

const LABOUR = "LABOUR";

// Left pane: scanner-friendly search, category chips and the product grid (M5.2, M5.3).
export const ProductPane = forwardRef<
  HTMLInputElement,
  {
    inCart: Map<string, number>;
    onAdd: (line: NewLine) => void;
    onScan: (code: string) => Promise<void>;
    /** ↓ in an empty search box: hand the keyboard to the cart lines. */
    onArrowDownEmpty?: () => void;
  }
>(function ProductPane({ inCart, onAdd, onScan, onArrowDownEmpty }, searchRef) {
  const { branch } = useAuth();
  const [text, setText] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
  const keyTimes = useRef<number[]>([]);
  const q = useDebounced(text.trim(), 200);
  const categories = useCatalog("categories");
  const showLabour = category === LABOUR;
  // "Fits vehicle" and brand filters (Alt+V / Alt+B).
  const [makeId, setMakeId] = useState("");
  const [modelId, setModelId] = useState("");
  const [brandId, setBrandId] = useState("");
  const makes = useCatalog("vehicleMakes");
  const models = useCatalog("vehicleModels", { makeId: makeId || undefined });
  const brands = useCatalog("brands");
  const makeRef = useRef<HTMLSelectElement>(null);
  const brandRef = useRef<HTMLSelectElement>(null);
  useHotkey("alt+v", () => makeRef.current?.focus(), { allowInInputs: true, skipInDialogs: true });
  useHotkey("alt+b", () => brandRef.current?.focus(), { allowInInputs: true, skipInDialogs: true });
  const [altFor, setAltFor] = useState<Item | null>(null);

  const items = useQuery({
    queryKey: ["pos-items", branch?.id, q, category, makeId, modelId, brandId],
    queryFn: async ({ signal }) => {
      try {
        const page = await api.list<Item>(
          "/items",
          {
            search: q || undefined,
            categoryId: category || undefined,
            makeId: makeId || undefined,
            vehicleModelId: modelId || undefined,
            brandId: brandId || undefined,
            isActive: true,
            // Old parts taken back in exchange are not for sale at the counter.
            isScrap: false,
            limit: 48,
          },
          signal,
        );
        if (branch) void rememberItems(branch.id, page.data);
        return page;
      } catch (err) {
        // No internet: search the items this computer has already shown (filters other than the text are skipped).
        if (!(err instanceof ApiError && err.code === "NETWORK") || !branch) throw err;
        const data = await searchOfflineItems(branch.id, q);
        return { data, meta: { page: 1, limit: 48, total: data.length, totalPages: 1 } };
      }
    },
    enabled: !showLabour,
    placeholderData: keepPreviousData,
  });
  const labour = useQuery({
    queryKey: ["pos-labour", q],
    queryFn: ({ signal }) =>
      api.list<LabourService>("/labour-services", { search: q || undefined, isActive: true, limit: 48 }, signal),
    enabled: showLabour,
    placeholderData: keepPreviousData,
  });
  const query = showLabour ? labour : items;
  const rows = showLabour ? labour.data?.data : items.data?.data;

  const onKeyDown = async (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key.length === 1) {
      const now = performance.now();
      const last = keyTimes.current.at(-1);
      // A gap starts a new burst; only the latest burst decides whether this was a scan.
      keyTimes.current = last !== undefined && now - last < 30 ? [...keyTimes.current, now] : [now];
      return;
    }
    if (e.key === "ArrowDown" && !text.trim() && onArrowDownEmpty) {
      e.preventDefault();
      onArrowDownEmpty();
      return;
    }
    if (e.key !== "Enter") return;
    e.preventDefault();
    const code = text.trim();
    const scanned = isScan(keyTimes.current);
    keyTimes.current = [];
    if (!code) return;
    if (scanned) {
      setScanning(true);
      try {
        await onScan(code);
      } finally {
        setScanning(false);
        setText("");
      }
      return;
    }
    const first = rows?.[0];
    if (first) {
      onAdd(showLabour ? labourToLine(first as LabourService) : itemToLine(first as Item));
      setText("");
    }
  };

  return (
    <div className="flex min-h-0 flex-col gap-4">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3.5 size-5 -translate-y-1/2 text-slate" />
        <Input
          ref={searchRef}
          autoFocus
          aria-label="Scan a barcode or search parts"
          placeholder="Scan a barcode, or search name, SKU, OEM no.   (F3 or /)"
          className="h-12 pl-11 text-card"
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => void onKeyDown(e)}
        />
        {(scanning || query.isFetching) && (
          <Loader2 className="absolute top-1/2 right-3.5 size-5 -translate-y-1/2 animate-spin text-slate" aria-hidden />
        )}
      </div>

      {!showLabour && (
        <div className="flex flex-wrap items-center gap-2">
          <Car className="size-4 text-slate" aria-hidden />
          <Select
            ref={makeRef}
            aria-label="Vehicle make (Alt+V)"
            className="h-9 w-44"
            value={makeId}
            onChange={(e) => {
              setMakeId(e.target.value);
              setModelId("");
            }}
          >
            <option value="">Any vehicle</option>
            {makes.data?.map((m) => (
              <option key={m.id} value={m.id}>
                {m.name}
              </option>
            ))}
          </Select>
          {makeId && (
            <Select
              aria-label="Vehicle model"
              className="h-9 w-56"
              value={modelId}
              onChange={(e) => setModelId(e.target.value)}
            >
              <option value="">All models</option>
              {models.data?.map((m) => (
                <option key={m.id} value={m.id}>
                  {vehicleLabel(m, false)}
                </option>
              ))}
            </Select>
          )}
          <Select
            ref={brandRef}
            aria-label="Brand (Alt+B)"
            className="h-9 w-40"
            value={brandId}
            onChange={(e) => setBrandId(e.target.value)}
          >
            <option value="">Any brand</option>
            {brands.data?.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </Select>
          {(makeId || brandId) && (
            <button
              type="button"
              onClick={() => {
                setMakeId("");
                setModelId("");
                setBrandId("");
              }}
              className="inline-flex h-9 items-center gap-1 rounded-input px-2 text-helper text-slate hover:bg-canvas hover:text-ink"
            >
              <X className="size-3.5" aria-hidden />
              Clear filters
            </button>
          )}
        </div>
      )}

      <div className="flex gap-2 overflow-x-auto pb-1 [scrollbar-width:thin]" role="group" aria-label="Categories">
        <Chip selected={category === null} onClick={() => setCategory(null)}>
          All
        </Chip>
        {categories.data?.map((c) => (
          <Chip key={c.id} selected={category === c.id} onClick={() => setCategory(c.id)}>
            {c.name}
          </Chip>
        ))}
        <Chip selected={showLabour} onClick={() => setCategory(showLabour ? null : LABOUR)}>
          <Wrench className="mr-1.5 size-4" aria-hidden />
          Labour
        </Chip>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {query.error && !rows ? (
          <ErrorBanner
            title="Couldn't load products"
            message={errorMessage(query.error)}
            onRetry={() => void query.refetch()}
          />
        ) : !rows ? (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {Array.from({ length: 12 }, (_, i) => (
              <Skeleton key={i} className="h-36 rounded-card" />
            ))}
          </div>
        ) : rows.length === 0 ? (
          <EmptyState
            icon={PackageSearch}
            title={q ? `Nothing matches “${q}”` : showLabour ? "No labour services yet" : "No items in this category"}
            description={
              q
                ? "Try the SKU, any part number, or scan the barcode."
                : makeId || brandId
                  ? "No parts are marked as fitting this vehicle or brand. Clear the filters to see all."
                  : undefined
            }
          />
        ) : (
          <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
            {showLabour
              ? (rows as LabourService[]).map((l) => (
                  <Tile
                    key={l.id}
                    overline="Labour"
                    name={l.name}
                    sku={l.code ?? `SAC ${l.sacCode}`}
                    price={l.rate}
                    qty={inCart.get(`LABOUR:${l.id}`)}
                    onClick={() => onAdd(labourToLine(l))}
                  />
                ))
              : (rows as Item[]).map((i) => {
                  const available = Number(i.stock?.available ?? 0);
                  const min = Number(i.stock?.minLevel ?? 0);
                  const out = available <= 0;
                  const low = !out && available <= Math.max(min, 3);
                  const altInStock = (i.alternates ?? []).filter((a) => a.isActive && Number(a.available ?? 0) > 0);
                  return (
                    <Tile
                      key={i.id}
                      overline={[i.brand?.name, i.category?.name].filter(Boolean).join(" · ") || "Part"}
                      name={i.name}
                      sku={i.sku}
                      bin={i.stock?.binLocation}
                      price={i.salePrice}
                      qty={inCart.get(`ITEM:${i.id}`)}
                      disabled={out && !altInStock.length}
                      stock={
                        out ? (
                          altInStock.length ? (
                            <span className="font-medium text-info">
                              {altInStock.length} alternate{altInStock.length === 1 ? "" : "s"} in stock
                            </span>
                          ) : (
                            <span className="text-muted">Out of stock</span>
                          )
                        ) : low ? (
                          <span className="font-medium text-warning">Only {formatQty(available)} left</span>
                        ) : (
                          <span className="text-slate">{formatQty(available)} in stock</span>
                        )
                      }
                      onClick={() => (out ? setAltFor(i) : onAdd(itemToLine(i)))}
                    />
                  );
                })}
          </div>
        )}
      </div>
      <AlternatesDialog
        item={altFor}
        onClose={() => setAltFor(null)}
        onPick={(alt) => {
          onAdd(itemToLine(alt));
          setAltFor(null);
        }}
      />
    </div>
  );
});

// An out-of-stock part's alternates that are in stock here; picking one loads it and adds it to the bill.
function AlternatesDialog({
  item,
  onClose,
  onPick,
}: {
  item: Item | null;
  onClose: () => void;
  onPick: (i: Item) => void;
}) {
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const list = (item?.alternates ?? []).filter((a) => a.isActive);
  const pick = async (id: string) => {
    setLoading(id);
    setError(null);
    try {
      onPick(await api.get<Item>(`/items/${id}`));
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(null);
    }
  };
  return (
    <Modal open={Boolean(item)} onClose={onClose} title={`${item?.name ?? ""} is out of stock`} size="md">
      <p className="mb-3 text-body text-slate">These parts can be sold instead. Pick one to add it to the bill.</p>
      <ul className="divide-y divide-border rounded-card border border-border">
        {list.map((a, n) => {
          const qty = Number(a.available ?? 0);
          return (
            <li key={a.id}>
              <button
                type="button"
                autoFocus={n === 0}
                disabled={qty <= 0 || loading !== null}
                onClick={() => void pick(a.id)}
                className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left hover:bg-navy-50 focus:bg-navy-50 focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium text-ink">{a.name}</span>
                  <span className="block text-helper text-slate">
                    <span className="font-mono">{a.sku}</span>
                    {a.brandName && ` · ${a.brandName}`}
                  </span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="block font-semibold text-ink tabular">
                    {formatINR(a.salePrice, { exact: true })}
                  </span>
                  <span className={cn("block text-helper", qty > 0 ? "text-success" : "text-muted")}>
                    {loading === a.id ? "Adding…" : qty > 0 ? `${formatQty(qty)} in stock` : "Out of stock"}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      {error && <p className="mt-2 text-helper text-danger">{error}</p>}
    </Modal>
  );
}

function Tile({
  overline,
  name,
  sku,
  bin,
  price,
  stock,
  qty,
  disabled,
  onClick,
}: {
  overline: string;
  name: string;
  sku: string;
  bin?: string | null;
  price: string;
  stock?: React.ReactNode;
  qty?: number;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "relative flex min-h-36 flex-col rounded-card border bg-surface p-4 text-left transition-colors",
        qty ? "border-navy-700 ring-1 ring-navy-700" : "border-border hover:border-navy-600 hover:bg-navy-50",
        disabled && "cursor-not-allowed opacity-60 hover:border-border hover:bg-surface",
      )}
    >
      {qty ? (
        <span className="absolute top-2.5 right-2.5 inline-flex h-6 min-w-6 items-center justify-center rounded-full bg-yellow-500 px-1.5 text-overline font-bold text-navy-900 tabular">
          {formatQty(qty)}
        </span>
      ) : null}
      <span className="eyebrow truncate pr-8 text-slate">{overline}</span>
      <span className="mt-1 line-clamp-2 text-body font-semibold text-ink">{name}</span>
      <span className="mt-0.5 flex items-center gap-2 truncate font-mono text-overline text-slate">
        {sku}
        {bin && (
          <span className="inline-flex items-center gap-0.5 font-sans text-info" title="Shelf / bin">
            <MapPin className="size-3" aria-hidden />
            {bin}
          </span>
        )}
      </span>
      <span className="mt-auto flex items-end justify-between gap-2 pt-3">
        <span className="text-card font-bold text-ink tabular">{formatINR(price, { exact: true })}</span>
        {stock && <span className="text-overline">{stock}</span>}
      </span>
    </button>
  );
}
