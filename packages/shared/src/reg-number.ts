// Indian vehicle registration numbers: state (2 letters) + RTO (1–2 digits) + series (0–3 letters) + number (1–4 digits).
// Bharat series (BH) numbers look like 22 BH 1234 AA.
const STANDARD = /^([A-Z]{2})(\d{1,2})([A-Z]{0,3})(\d{1,4})$/;
const BHARAT = /^(\d{2})(BH)(\d{4})([A-Z]{1,2})$/;

// "kl07cb4412", "KL-07-CB-4412" -> "KL 07 CB 4412". Returns null when the input isn't a registration number.
export function normalizeRegNumber(input: string): string | null {
  const compact = input.toUpperCase().replace(/[^A-Z0-9]/g, "");

  const bh = BHARAT.exec(compact);
  if (bh) return `${bh[1]} ${bh[2]} ${bh[3]} ${bh[4]}`;

  const m = STANDARD.exec(compact);
  if (!m) return null;
  const [, state, rto, series, number] = m;
  return [state, rto!.padStart(2, "0"), series, number!.padStart(4, "0")].filter(Boolean).join(" ");
}

export const isValidRegNumber = (input: string) => normalizeRegNumber(input) !== null;

// Vehicle number on a bill: optional and free-form. The cashier may type the full registration or just
// its last digits. Uppercased with single spaces; a full registration is stored in its standard form
// ("kl07cb4412" -> "KL 07 CB 4412"), anything else as typed ("4412"). Empty -> null.
export const VEHICLE_NUMBER_MAX = 15;
export const VEHICLE_NUMBER_PATTERN = /^[A-Z0-9][A-Z0-9 /-]*$/;

export function cleanVehicleNumber(input: string): string | null {
  const text = input.trim().toUpperCase().replace(/\s+/g, " ");
  if (!text) return null;
  // Only something as long as a full registration (KL071234 is the shortest real one) is reformatted,
  // so a partial like "CB 4412" isn't misread as state CB, RTO 44.
  const full = text.replace(/[^A-Z0-9]/g, "").length >= 8 ? normalizeRegNumber(text) : null;
  return full ?? text;
}
