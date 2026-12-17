import type { DateOnly } from "../../common/date-only";

// Last day of a warranty of `months` starting on `from`: 12 months from 16-12-2026 ends on 15-12-2027.
// A start on the 31st into a shorter month ends on that month's last day.
export function warrantyEnd(from: DateOnly, months: number): DateOnly | null {
  if (months <= 0) return null;
  const [y, m, d] = from.split("-").map(Number) as [number, number, number];
  const total = m - 1 + months;
  const year = y + Math.floor(total / 12);
  const month = total % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const end = new Date(Date.UTC(year, month, Math.min(d, lastDay)));
  end.setUTCDate(end.getUTCDate() - 1);
  return end.toISOString().slice(0, 10);
}
