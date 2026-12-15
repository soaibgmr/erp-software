import { useEffect, useId, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, Plus } from "lucide-react";
import { cn } from "@/lib/utils";
import { canCreate, filterOptions, type ComboOption } from "./combobox-utils";
import { Input } from "./Field";

type Row = { kind: "none" } | { kind: "option"; option: ComboOption } | { kind: "create"; name: string };

interface CreatableComboboxProps {
  options: ComboOption[];
  // Selected id; "" = none.
  value: string;
  onChange: (id: string) => void;
  // The empty choice, e.g. "No brand".
  noneLabel: string;
  // e.g. "Create brand" → the last row reads: Create brand "Valeo".
  createLabel?: string;
  // Creates the typed name and returns its id, or null if it failed (the caller shows the error).
  // Leave it out to hide the Create row.
  onCreate?: (name: string) => Promise<string | null>;
  loading?: boolean;
  disabled?: boolean;
  // From <Field>.
  id?: string;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
}

// A searchable select: type to filter; when nothing matches exactly, offer to create the typed name
// (like GitHub's branch switcher).
export function CreatableCombobox({
  options,
  value,
  onChange,
  noneLabel,
  createLabel = "Create",
  onCreate,
  loading,
  disabled,
  ...fieldProps
}: CreatableComboboxProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [active, setActive] = useState(0);
  const [creating, setCreating] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const list = useRef<HTMLUListElement>(null);
  const listId = useId();

  const selected = options.find((o) => o.id === value);
  const typed = text.trim().replace(/\s+/g, " ");
  const rows: Row[] = [
    ...(typed ? [] : [{ kind: "none" } as const]),
    ...filterOptions(options, text).map((option) => ({ kind: "option", option }) as const),
    ...(onCreate && canCreate(options, text) ? [{ kind: "create", name: typed } as const] : []),
  ];

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  useEffect(() => {
    list.current?.children[active]?.scrollIntoView?.({ block: "nearest" });
  }, [active]);

  const openList = () => {
    if (disabled) return;
    setText("");
    setActive(Math.max(value ? options.findIndex((o) => o.id === value) + 1 : 0, 0));
    setOpen(true);
  };

  const pick = async (row: Row | undefined) => {
    if (!row || creating) return;
    if (row.kind === "none") onChange("");
    else if (row.kind === "option") onChange(row.option.id);
    else {
      setCreating(true);
      const id = await onCreate!(row.name).finally(() => setCreating(false));
      if (!id) return;
      onChange(id);
    }
    setOpen(false);
    setText("");
  };

  return (
    <div ref={root} className="relative">
      <Input
        {...fieldProps}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        disabled={disabled}
        className="pr-9"
        placeholder={open ? `Search or type a new name` : noneLabel}
        value={open ? text : (selected?.name ?? "")}
        onFocus={openList}
        onClick={() => !open && openList()}
        onChange={(e) => {
          setText(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            if (!open) openList();
            else setActive((a) => Math.min(a + 1, rows.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            if (!open) return;
            e.preventDefault();
            void pick(rows[active]);
          } else if (e.key === "Escape" && open) {
            e.preventDefault();
            e.stopPropagation();
            setOpen(false);
          } else if (e.key === "Tab") {
            setOpen(false);
          }
        }}
      />
      {loading || creating ? (
        <Loader2 className="absolute top-1/2 right-3 size-4 -translate-y-1/2 animate-spin text-slate" aria-hidden />
      ) : (
        <ChevronDown
          className="pointer-events-none absolute top-1/2 right-3 size-4 -translate-y-1/2 text-slate"
          aria-hidden
        />
      )}
      {open && (
        <ul
          ref={list}
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-72 w-full overflow-y-auto rounded-menu border border-border bg-surface p-1.5 shadow-menu"
        >
          {rows.length === 0 && <li className="px-3 py-2 text-helper text-slate">No matches</li>}
          {rows.map((row, i) => {
            const isSelected =
              (row.kind === "none" && !value) || (row.kind === "option" && row.option.id === value);
            return (
              <li
                key={row.kind === "option" ? row.option.id : row.kind}
                role="option"
                aria-selected={i === active}
                onMouseEnter={() => setActive(i)}
                onMouseDown={(e) => {
                  e.preventDefault();
                  void pick(row);
                }}
                className={cn(
                  "flex cursor-pointer items-center gap-2 rounded-[6px] px-3 py-2 text-body",
                  i === active && "bg-navy-50",
                  row.kind === "none" && "text-slate",
                  row.kind === "create" && "mt-1 border-t border-border font-medium text-navy-700",
                )}
              >
                {row.kind === "create" ? (
                  creating ? (
                    <Loader2 className="size-4 shrink-0 animate-spin" aria-hidden />
                  ) : (
                    <Plus className="size-4 shrink-0" aria-hidden />
                  )
                ) : (
                  <Check className={cn("size-4 shrink-0", isSelected ? "text-navy-700" : "invisible")} aria-hidden />
                )}
                <span className="min-w-0 truncate">
                  {row.kind === "none" ? (
                    noneLabel
                  ) : row.kind === "option" ? (
                    row.option.name
                  ) : (
                    <>
                      {createLabel} <span className="font-semibold">“{row.name}”</span>
                    </>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
