import type { VehicleModel } from "@/lib/types";

// "Maruti Suzuki Swift VXi (2018–2023)"; years are left out when unknown.
export function vehicleLabel(
  m: Pick<VehicleModel, "makeName" | "name"> & Partial<Pick<VehicleModel, "variant" | "yearFrom" | "yearTo">>,
  withMake = true,
): string {
  const years =
    m.yearFrom && m.yearTo
      ? m.yearFrom === m.yearTo
        ? ` (${m.yearFrom})`
        : ` (${m.yearFrom}–${m.yearTo})`
      : m.yearFrom
        ? ` (${m.yearFrom} on)`
        : m.yearTo
          ? ` (up to ${m.yearTo})`
          : "";
  return `${withMake ? `${m.makeName} ` : ""}${m.name}${m.variant ? ` ${m.variant}` : ""}${years}`;
}
