import { inject, injectable } from "inversify";
import { Prisma, PrismaClient } from "@prisma/client";
import type { ExportDataset } from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import type { XlsxCell } from "../../common/xlsx";
import type { IDataExportRepository } from "./interfaces/idata-export.repository";
import type { ExportRange, ExportTable } from "./data-export.types";

const n = (v: Prisma.Decimal | number | null | undefined): XlsxCell => (v == null ? null : Number(v));
const day = (d: Date | null | undefined): XlsxCell => (d ? d.toISOString().slice(0, 10) : null);
const at = (d: Date | null | undefined): XlsxCell => (d ? d.toISOString().replace("T", " ").slice(0, 19) : null);

// Read-only queries for "Download all my data". Every query is limited to the business (and its branches).
@injectable()
export class DataExportRepository implements IDataExportRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async table(businessId: string, branchIds: string[], dataset: ExportDataset, range: ExportRange | null): Promise<ExportTable> {
    const created = range ? { gte: range.start, lt: range.end } : undefined;
    const branch = await this.prisma.branch.findMany({ where: { businessId }, select: { id: true, code: true } });
    const code = new Map(branch.map((b) => [b.id, b.code]));
    const inBranches = { in: branchIds };

    switch (dataset) {
      case "customers": {
        const rows = await this.prisma.customer.findMany({ where: { businessId, deletedAt: null }, orderBy: { name: "asc" } });
        return {
          headers: ["Name", "Mobile", "Alternate phone", "Email", "Type", "Price level", "GSTIN", "Address", "City", "Pincode", "State code", "Maximum dues allowed", "Days to clear dues", "Commission %", "Notes", "Added on"],
          rows: rows.map((c) => [c.name, c.mobile, c.alternatePhone, c.email, c.type, c.priceLevel, c.gstin, c.address, c.city, c.pincode, c.stateCode, n(c.creditLimit), c.creditDays, n(c.commissionPercent), c.notes, day(c.createdAt)]),
        };
      }
      case "suppliers": {
        const rows = await this.prisma.supplier.findMany({ where: { businessId, deletedAt: null }, orderBy: { name: "asc" } });
        return {
          headers: ["Name", "GSTIN", "GST type", "State code", "Contact person", "Mobile", "Phone", "Email", "Address", "City", "Pincode", "Payment terms (days)", "Active", "Notes"],
          rows: rows.map((s) => [s.name, s.gstin, s.gstType, s.stateCode, s.contactPerson, s.mobile, s.phone, s.email, s.address, s.city, s.pincode, s.paymentTermsDays, s.isActive ? "Yes" : "No", s.notes]),
        };
      }
      case "items": {
        const rows = await this.prisma.item.findMany({
          where: { businessId, deletedAt: null },
          orderBy: { sku: "asc" },
          include: { category: { select: { name: true } }, brand: { select: { name: true } }, barcodes: { select: { code: true } } },
        });
        return {
          headers: ["SKU", "Name", "OEM part no.", "Category", "Brand", "HSN", "GST %", "Unit", "MRP", "Sale price", "Price includes GST", "Purchase price", "Average cost", "Last purchase rate", "Barcodes", "Tracks serials", "Warranty months", "Scrap item", "Active"],
          rows: rows.map((i) => [i.sku, i.name, i.oemPartNo, i.category?.name ?? null, i.brand?.name ?? null, i.hsnCode, n(i.gstRate), i.unit, n(i.mrp), n(i.salePrice), i.taxInclusive ? "Yes" : "No", n(i.purchasePrice), n(i.avgCost), n(i.lastPurchaseRate), i.barcodes.map((b) => b.code).join(" "), i.trackSerials ? "Yes" : "No", i.warrantyMonths, i.isScrap ? "Yes" : "No", i.isActive ? "Yes" : "No"]),
        };
      }
      case "stock": {
        const rows = await this.prisma.branchStock.findMany({
          where: { branchId: inBranches, item: { businessId, deletedAt: null } },
          include: { item: { select: { sku: true, name: true, unit: true } } },
          orderBy: [{ branchId: "asc" }, { item: { sku: "asc" } }],
        });
        return {
          headers: ["Branch", "SKU", "Item", "Unit", "On hand", "Reserved", "In transit", "Minimum level", "Reorder quantity", "Shelf / bin"],
          rows: rows.map((s) => [code.get(s.branchId) ?? "", s.item.sku, s.item.name, s.item.unit, n(s.onHand), n(s.reserved), n(s.inTransit), n(s.minLevel), n(s.reorderQty), s.binLocation]),
        };
      }
      case "invoices": {
        const rows = await this.prisma.invoice.findMany({ where: { branchId: inBranches, invoiceDate: created }, orderBy: { invoiceDate: "asc" } });
        return {
          headers: ["Branch", "Number", "Kind", "Date", "Status", "Customer", "Mobile", "GSTIN", "Place of supply", "Vehicle no.", "Gross", "Discount", "Taxable", "CGST", "SGST", "IGST", "Round off", "Total", "Paid", "Credit notes", "Due date", "Cancelled on", "Cancel reason"],
          rows: rows.map((i) => [code.get(i.branchId) ?? "", i.number, i.kind, at(i.invoiceDate), i.status, i.customerName, i.customerMobile, i.customerGstin, i.placeOfSupply, i.vehicleNumber, n(i.grossTotal), n(i.discountTotal), n(i.taxableTotal), n(i.cgstTotal), n(i.sgstTotal), n(i.igstTotal), n(i.roundOff), n(i.grandTotal), n(i.paidTotal), n(i.creditedTotal), at(i.dueDate), at(i.cancelledAt), i.cancelReason]),
        };
      }
      case "invoice-lines": {
        const rows = await this.prisma.invoiceLine.findMany({
          where: { invoice: { branchId: inBranches, invoiceDate: created } },
          include: { invoice: { select: { number: true, invoiceDate: true, status: true, branchId: true } } },
          orderBy: [{ invoice: { invoiceDate: "asc" } }, { lineNo: "asc" }],
        });
        return {
          headers: ["Branch", "Bill", "Date", "Bill status", "Line", "SKU", "Description", "HSN/SAC", "Unit", "Quantity", "Rate", "Price includes GST", "GST %", "Line discount", "Bill discount", "Taxable", "CGST", "SGST", "IGST", "Total", "Returned quantity"],
          rows: rows.map((l) => [code.get(l.invoice.branchId) ?? "", l.invoice.number, at(l.invoice.invoiceDate), l.invoice.status, l.lineNo, l.sku, l.description, l.hsnSac, l.unit, n(l.quantity), n(l.rate), l.taxInclusive ? "Yes" : "No", n(l.gstRate), n(l.lineDiscount), n(l.billDiscount), n(l.taxable), n(l.cgst), n(l.sgst), n(l.igst), n(l.total), n(l.returnedQty)]),
        };
      }
      case "payments": {
        const rows = await this.prisma.payment.findMany({
          where: { branchId: inBranches, receivedAt: created },
          include: { invoice: { select: { number: true, customerName: true } } },
          orderBy: { receivedAt: "asc" },
        });
        return {
          headers: ["Branch", "Received at", "Bill", "Customer", "Mode", "Kind", "Amount", "Cash received", "Reference", "Note"],
          rows: rows.map((p) => [code.get(p.branchId) ?? "", at(p.receivedAt), p.invoice.number, p.invoice.customerName, p.mode, p.kind ?? "RECEIPT", n(p.amount), n(p.tendered), p.reference, p.note]),
        };
      }
      case "credit-notes": {
        const rows = await this.prisma.creditNote.findMany({
          where: { branchId: inBranches, createdAt: created },
          include: { invoice: { select: { number: true, customerName: true } } },
          orderBy: { createdAt: "asc" },
        });
        return {
          headers: ["Branch", "Number", "Date", "Bill", "Customer", "Reason", "Taxable", "CGST", "SGST", "IGST", "Round off", "Total", "Refunded"],
          rows: rows.map((c) => [code.get(c.branchId) ?? "", c.number, at(c.createdAt), c.invoice.number, c.invoice.customerName, c.reason, n(c.taxableTotal), n(c.cgstTotal), n(c.sgstTotal), n(c.igstTotal), n(c.roundOff), n(c.total), n(c.refunded)]),
        };
      }
      case "purchase-bills": {
        const rows = await this.prisma.purchaseBill.findMany({
          where: { branchId: inBranches, billDate: range ? { gte: range.fromDay, lte: range.toDay } : undefined },
          orderBy: { billDate: "asc" },
        });
        return {
          headers: ["Branch", "Number", "Kind", "Status", "Supplier", "Supplier GSTIN", "Supplier bill no.", "Bill date", "Due date", "ITC eligible", "Taxable", "CGST", "SGST", "IGST", "Round off", "Total", "Paid", "Returned (debit notes)", "Note"],
          rows: rows.map((b) => [code.get(b.branchId) ?? "", b.number, b.kind, b.status, b.supplierName, b.supplierGstin, b.supplierBillNo, day(b.billDate), day(b.dueDate), b.itcEligible ? "Yes" : "No", n(b.taxableTotal), n(b.cgstTotal), n(b.sgstTotal), n(b.igstTotal), n(b.roundOff), n(b.grandTotal), n(b.paidTotal), n(b.debitedTotal), b.note]),
        };
      }
      case "purchase-bill-lines": {
        const rows = await this.prisma.purchaseBillLine.findMany({
          where: { bill: { branchId: inBranches, billDate: range ? { gte: range.fromDay, lte: range.toDay } : undefined } },
          include: { bill: { select: { number: true, supplierName: true, supplierBillNo: true, billDate: true, status: true, branchId: true } } },
          orderBy: [{ bill: { billDate: "asc" } }, { lineNo: "asc" }],
        });
        return {
          headers: ["Branch", "Bill", "Supplier", "Supplier bill no.", "Bill date", "Bill status", "Line", "SKU", "Name", "HSN", "Unit", "Quantity", "Rate", "Discount", "GST %", "Taxable", "CGST", "SGST", "IGST", "Total", "Landed cost per unit", "Returned quantity"],
          rows: rows.map((l) => [code.get(l.bill.branchId) ?? "", l.bill.number, l.bill.supplierName, l.bill.supplierBillNo, day(l.bill.billDate), l.bill.status, l.lineNo, l.sku, l.name, l.hsnCode, l.unit, n(l.quantity), n(l.rate), n(l.discount), n(l.gstRate), n(l.taxable), n(l.cgst), n(l.sgst), n(l.igst), n(l.total), n(l.landedUnitCost), n(l.returnedQty)]),
        };
      }
      case "supplier-payments": {
        const rows = await this.prisma.supplierPayment.findMany({
          where: { branchId: inBranches, paidOn: range ? { gte: range.fromDay, lte: range.toDay } : undefined },
          include: { supplier: { select: { name: true } } },
          orderBy: { paidOn: "asc" },
        });
        return {
          headers: ["Branch", "Paid on", "Supplier", "Mode", "Kind", "Amount", "Reference", "Cheque date", "Note"],
          rows: rows.map((p) => [code.get(p.branchId) ?? "", day(p.paidOn), p.supplier.name, p.mode, p.kind ?? "PAYMENT", n(p.amount), p.reference, day(p.chequeDate), p.note]),
        };
      }
      case "stock-ledger": {
        const rows = await this.prisma.stockLedger.findMany({
          where: { branchId: inBranches, createdAt: created },
          include: { item: { select: { sku: true, name: true } } },
          orderBy: { createdAt: "asc" },
        });
        return {
          headers: ["Branch", "Date", "SKU", "Item", "Type", "Quantity", "Balance after", "Unit cost", "Document", "Note"],
          rows: rows.map((m) => [code.get(m.branchId) ?? "", at(m.createdAt), m.item.sku, m.item.name, m.type, n(m.quantity), n(m.balanceAfter), n(m.unitCost), m.refNo, m.note]),
        };
      }
    }
  }
}
