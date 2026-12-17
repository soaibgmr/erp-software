// UPI payment links and WhatsApp (wa.me) messages. Plain text only: nothing is sent by the app itself;
// the user's own WhatsApp opens with the message ready, and they press Send.

const rupees = (n: number) =>
  `Rs. ${n.toLocaleString("en-IN", { minimumFractionDigits: n % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;

// A UPI ID looks like name@bank.
export const isUpiId = (s: string | null | undefined): s is string => Boolean(s && /^[\w.-]{2,256}@[a-zA-Z][\w.-]{1,64}$/.test(s));

// upi://pay link for a QR code: any UPI app (GPay, PhonePe, Paytm, BHIM) fills in the payee, amount and note.
export function upiPayLink(p: { upiId: string; payeeName: string; amount?: number | null; note?: string | null }): string {
  const q: [string, string][] = [
    ["pa", p.upiId],
    ["pn", p.payeeName.slice(0, 50)],
    ["cu", "INR"],
  ];
  if (p.amount != null && p.amount > 0) q.push(["am", p.amount.toFixed(2)]);
  if (p.note) q.push(["tn", p.note.slice(0, 50)]);
  return `upi://pay?${q.map(([k, v]) => `${k}=${encodeURIComponent(v)}`).join("&")}`;
}

// wa.me link to an Indian mobile number (10 digits; +91 added) with the message filled in.
export function whatsappLink(mobile: string | null | undefined, text: string): string {
  const digits = (mobile ?? "").replace(/\D/g, "").slice(-10);
  const to = digits.length === 10 ? `91${digits}` : "";
  return `https://wa.me/${to}?text=${encodeURIComponent(text)}`;
}

export interface BillMessageInput {
  shopName: string;
  customerName?: string | null;
  number: string;
  date: string; // DD-MM-YYYY
  total: number;
  balanceDue: number;
  dueDate?: string | null; // DD-MM-YYYY
  upiId?: string | null;
}

export function billMessage(b: BillMessageInput): string {
  const lines = [
    `Namaste${b.customerName ? ` ${b.customerName}` : ""},`,
    `Thank you for shopping at ${b.shopName}.`,
    `Bill ${b.number} dated ${b.date}: ${rupees(b.total)}.`,
  ];
  if (b.balanceDue > 0) {
    lines.push(`Balance to pay: ${rupees(b.balanceDue)}${b.dueDate ? ` by ${b.dueDate}` : ""}.`);
    if (isUpiId(b.upiId)) lines.push(`Pay by UPI to ${b.upiId}.`);
  } else {
    lines.push("Fully paid. Thank you!");
  }
  return lines.join("\n");
}

export interface DuesReminderInput {
  shopName: string;
  customerName: string;
  outstanding: number;
  overdue?: number;
  oldestBill?: { number: string; date: string } | null;
  upiId?: string | null;
  shopPhone?: string | null;
}

export function duesReminderMessage(d: DuesReminderInput): string {
  const lines = [
    `Namaste ${d.customerName},`,
    `This is a reminder from ${d.shopName}. Your dues are ${rupees(d.outstanding)}` +
      (d.overdue && d.overdue > 0 ? `, of which ${rupees(d.overdue)} is past the due date.` : "."),
  ];
  if (d.oldestBill) lines.push(`Oldest unpaid bill: ${d.oldestBill.number} dated ${d.oldestBill.date}.`);
  if (isUpiId(d.upiId)) lines.push(`Pay by UPI to ${d.upiId}.`);
  if (d.shopPhone) lines.push(`For any question, call ${d.shopPhone}.`);
  lines.push("Thank you!");
  return lines.join("\n");
}
