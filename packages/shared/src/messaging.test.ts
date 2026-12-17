import { describe, expect, it } from "vitest";
import { billMessage, duesReminderMessage, isUpiId, upiPayLink, whatsappLink } from "./messaging.js";

describe("messaging", () => {
  it("builds a UPI link with amount and note", () => {
    const link = upiPayLink({ upiId: "shop@okaxis", payeeName: "Sharma Auto Parts", amount: 1180, note: "INV-26-00001" });
    expect(link).toBe("upi://pay?pa=shop%40okaxis&pn=Sharma%20Auto%20Parts&cu=INR&am=1180.00&tn=INV-26-00001");
    expect(isUpiId("shop@okaxis")).toBe(true);
    expect(isUpiId("not a upi")).toBe(false);
  });

  it("builds a wa.me link to an Indian mobile", () => {
    expect(whatsappLink("98765 43210", "Hi there")).toBe("https://wa.me/919876543210?text=Hi%20there");
    expect(whatsappLink(null, "Hi")).toBe("https://wa.me/?text=Hi");
  });

  it("writes the bill and dues messages", () => {
    const bill = billMessage({
      shopName: "Sharma Auto",
      customerName: "Ravi",
      number: "INV-26-00001",
      date: "16-12-2026",
      total: 125000.5,
      balanceDue: 25000,
      dueDate: "15-01-2027",
      upiId: "shop@okaxis",
    });
    expect(bill).toContain("Rs. 1,25,000.50");
    expect(bill).toContain("Balance to pay: Rs. 25,000 by 15-01-2027.");
    expect(bill).toContain("Pay by UPI to shop@okaxis.");
    const dues = duesReminderMessage({ shopName: "Sharma Auto", customerName: "Ravi", outstanding: 5000, overdue: 2000 });
    expect(dues).toContain("Your dues are Rs. 5,000, of which Rs. 2,000 is past the due date.");
  });
});
