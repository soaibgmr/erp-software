export interface ComboOption {
  id: string;
  name: string;
}

// Case-insensitive, with runs of spaces treated as one: "  lucas   tvs " = "Lucas TVS".
export const normalizeName = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();

// Options whose name contains the typed text; everything when nothing is typed.
export function filterOptions<T extends ComboOption>(options: T[], text: string): T[] {
  const q = normalizeName(text);
  if (!q) return options;
  return options.filter((o) => normalizeName(o.name).includes(q));
}

// The "Create …" row shows when something is typed and no option has exactly that name.
export function canCreate(options: ComboOption[], text: string): boolean {
  const q = normalizeName(text);
  return q.length > 0 && !options.some((o) => normalizeName(o.name) === q);
}
