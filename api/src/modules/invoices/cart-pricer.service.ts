import { inject, injectable } from "inversify";
import {
  canSellIn,
  convertQuantity,
  milliToDecimal,
  placeOfSupplyFor,
  priceCart,
  priceWithTax,
  resolveUnitPrice,
  rateInUnit,
  supplyTypeFor,
  toMilli,
  toPaise,
} from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { hasPermission, type AuthContext } from "../../common/auth-context";
import { fieldErrors, notFound } from "../../common/http-error";
import type { IBranchRepository } from "../branches/interfaces/ibranch.repository";
import type { IBusinessRepository } from "../business/interfaces/ibusiness.repository";
import type { ICustomerRepository } from "../customers/interfaces/icustomer.repository";
import type { ISettingsService } from "../settings/interfaces/isettings.service";
import type { IInvoiceRepository } from "./interfaces/iinvoice.repository";
import type { ICartPricer } from "./interfaces/iinvoice.service";
import type { CustomerCredit, PricedCartResult, PricedLine, QuoteDto, QuoteDtoInput } from "./invoice.types";

const rupees = (paise: number) => (paise / 100).toFixed(2);

@injectable()
export class CartPricer implements ICartPricer {
  constructor(
    @inject(TYPES.InvoiceRepository) private readonly invoices: IInvoiceRepository,
    @inject(TYPES.CustomerRepository) private readonly customers: ICustomerRepository,
    @inject(TYPES.BranchRepository) private readonly branches: IBranchRepository,
    @inject(TYPES.SettingsService) private readonly settings: ISettingsService,
    @inject(TYPES.BusinessRepository) private readonly business: IBusinessRepository,
  ) {}

  async customerCredit(auth: AuthContext, customerId: string): Promise<CustomerCredit> {
    const c = await this.customers.findById(auth.businessId, customerId);
    if (!c) throw notFound("Customer not found");
    const outstanding = await this.invoices.customerOutstanding(customerId);
    const limit = toPaise(c.creditLimit);
    return {
      id: c.id,
      type: c.type,
      name: c.name,
      mobile: c.mobile,
      email: c.email,
      gstin: c.gstin,
      address: [c.address, c.city, c.pincode].filter(Boolean).join(", ") || null,
      stateCode: c.stateCode,
      creditLimit: c.creditLimit,
      creditDays: c.creditDays,
      outstanding: rupees(outstanding),
      availableCredit: rupees(Math.max(limit - outstanding, 0)),
      priceLevel: c.priceLevel,
      commissionPercent: c.commissionPercent,
    };
  }

  async price(auth: AuthContext, branchId: string, input: QuoteDtoInput): Promise<PricedCartResult> {
    const branch = await this.branches.findById(auth.businessId, branchId);
    if (!branch) throw notFound("Branch not found");
    const customer = input.customerId ? await this.customerCredit(auth, input.customerId).catch(() => null) : null;
    if (input.customerId && !customer) throw fieldErrors([{ path: "customerId", message: "Customer not found" }]);

    const itemIds = input.lines.flatMap((l) => (l.kind === "ITEM" ? [l.itemId] : []));
    const labourIds = input.lines.flatMap((l) => (l.kind === "LABOUR" ? [l.labourServiceId] : []));
    const [items, labour, pos, sellerGstin] = await Promise.all([
      this.invoices.findSaleItems(auth.businessId, itemIds, branchId),
      this.invoices.findSaleLabour(auth.businessId, labourIds),
      this.settings.get(auth.businessId, "pos"),
      branch.gstin ?? this.business.get(auth.businessId).then((b) => b?.gstin ?? null),
    ]);
    const itemById = new Map(items.map((i) => [i.id, i]));
    const labourById = new Map(labour.map((l) => [l.id, l]));

    // Resolve every line to master data; unknown or inactive lines are field errors on that line.
    const issues: { path: string; message: string }[] = [];
    const mrpIssues: { line: number; message: string }[] = [];
    const resolved = input.lines.map((l, i) => {
      if (l.kind === "ITEM") {
        const item = itemById.get(l.itemId);
        if (!item) issues.push({ path: `lines.${i}.itemId`, message: "Item not found" });
        else if (!item.isActive) issues.push({ path: `lines.${i}.itemId`, message: `${item.name} is inactive` });
        // Wire stocked in metres can be sold in feet (and the other way round): rate, cost and stock
        // shown in the unit sold; stock moves in the item's unit.
        const unit = l.unit ?? item?.unit;
        if (item && unit && !canSellIn(item.unit, unit))
          issues.push({ path: `lines.${i}.unit`, message: `${item.name} can't be sold in ${unit}` });
        if (!item || !unit || !canSellIn(item.unit, unit)) return null;
        const serials = l.serials ?? [];
        if (serials.length && !item.trackSerials)
          issues.push({ path: `lines.${i}.serials`, message: `${item.name} doesn't track serial numbers` });
        else if (serials.length > l.quantity)
          issues.push({ path: `lines.${i}.serials`, message: `More serial numbers than the ${l.quantity} units sold` });
        // The customer's price level, then any quantity price (quantity counted in the item's unit).
        const stockQuantity = convertQuantity(l.quantity, unit, item.unit);
        const unitPrice = resolveUnitPrice(item, customer?.priceLevel, stockQuantity).price;
        if (
          pos.blockAboveMrp &&
          item.mrp != null &&
          item.mrp > 0 &&
          priceWithTax(unitPrice, item.gstRate, item.taxInclusive) > item.mrp + 0.004
        ) {
          // Not a hard error for the quote: the POS shows it, and the charge refuses it.
          mrpIssues.push({ line: i, message: `${item.name}: price with GST is above the MRP ₹${item.mrp.toFixed(2)}` });
        }
        return {
          kind: "ITEM" as const,
          itemId: item.id,
          labourServiceId: null,
          description: item.name,
          sku: item.sku,
          hsnSac: item.hsnCode,
          unit,
          rate: rateInUnit(unitPrice, item.unit, unit),
          gstRate: item.gstRate,
          taxInclusive: item.taxInclusive,
          unitCost: item.purchasePrice == null ? null : rateInUnit(item.purchasePrice, item.unit, unit),
          available: convertQuantity(item.available ?? 0, item.unit, unit),
          quantity: l.quantity,
          discount: l.discount,
          stockUnit: item.unit as string,
          stockQuantity,
          stockUnitCost: item.purchasePrice,
          itemRate: unitPrice as number | null,
          trackSerials: item.trackSerials,
          serials,
          warrantyMonths: item.warrantyMonths,
        };
      }
      const svc = labourById.get(l.labourServiceId);
      if (!svc) issues.push({ path: `lines.${i}.labourServiceId`, message: "Labour service not found" });
      else if (!svc.isActive) issues.push({ path: `lines.${i}.labourServiceId`, message: `${svc.name} is inactive` });
      return (
        svc && {
          kind: "LABOUR" as const,
          itemId: null,
          labourServiceId: svc.id,
          description: svc.name,
          sku: null,
          hsnSac: svc.sacCode,
          unit: "SVC",
          rate: svc.rate,
          gstRate: svc.gstRate,
          taxInclusive: false,
          unitCost: null,
          available: null,
          quantity: l.quantity,
          discount: l.discount,
          stockUnit: "SVC",
          stockQuantity: l.quantity,
          stockUnitCost: null,
          itemRate: null,
          trackSerials: false,
          serials: [] as string[],
          warrantyMonths: 0,
        }
      );
    });
    if (issues.length) throw fieldErrors(issues);
    const lines = resolved.map((r) => r!);

    const placeOfSupply = placeOfSupplyFor(branch.stateCode, customer?.gstin);
    const supplyType = supplyTypeFor(branch.stateCode, placeOfSupply);
    const priced = priceCart(lines, input.billDiscount ?? null, supplyType);

    const pricedLines: PricedLine[] = lines.map((l, i) => {
      const p = priced.lines[i]!;
      return {
        kind: l.kind,
        itemId: l.itemId,
        labourServiceId: l.labourServiceId,
        description: l.description,
        sku: l.sku,
        hsnSac: l.hsnSac,
        unit: l.unit,
        quantity: l.quantity,
        rate: l.rate,
        taxInclusive: l.taxInclusive,
        gstRate: l.gstRate,
        unitCost: l.unitCost,
        stockUnit: l.stockUnit,
        stockQuantity: l.stockQuantity,
        stockUnitCost: l.stockUnitCost,
        lineDiscountPaise: p.lineDiscountPaise,
        billDiscountPaise: p.billDiscountPaise,
        taxablePaise: p.taxablePaise,
        cgstPaise: p.cgstPaise,
        sgstPaise: p.sgstPaise,
        igstPaise: p.igstPaise,
        totalPaise: p.totalPaise,
        available: l.available,
        trackSerials: l.trackSerials,
        serials: l.serials,
        warrantyMonths: l.warrantyMonths,
      };
    });

    const maxDiscountPercent = pos.maxDiscountPercent;
    const quote: QuoteDto = {
      supplyType,
      placeOfSupply,
      customer,
      lines: pricedLines.map((l, i) => ({
        kind: l.kind,
        itemId: l.itemId,
        labourServiceId: l.labourServiceId,
        description: l.description,
        sku: l.sku,
        hsnSac: l.hsnSac,
        unit: l.unit,
        quantity: milliToDecimal(toMilli(l.quantity)),
        rate: l.rate.toFixed(2),
        gstRate: l.gstRate,
        taxInclusive: l.taxInclusive,
        discount: rupees(l.lineDiscountPaise + l.billDiscountPaise),
        taxable: rupees(l.taxablePaise),
        tax: rupees(l.cgstPaise + l.sgstPaise + l.igstPaise),
        total: rupees(l.totalPaise),
        available: l.available == null ? null : milliToDecimal(toMilli(l.available)),
        stockStatus: l.available == null ? null : l.available <= 0 ? "OUT" : "IN_STOCK",
        itemUnit: l.kind === "ITEM" ? l.stockUnit : null,
        itemRate: lines[i]!.itemRate == null ? null : lines[i]!.itemRate!.toFixed(2),
      })),
      itemCount: lines.length,
      gross: rupees(priced.grossPaise),
      lineDiscount: rupees(priced.lineDiscountPaise),
      billDiscount: rupees(priced.billDiscountPaise),
      discount: rupees(priced.discountPaise),
      discountPercent: priced.discountBasisPoints / 100,
      taxable: rupees(priced.taxablePaise),
      cgst: rupees(priced.cgstPaise),
      sgst: rupees(priced.sgstPaise),
      igst: rupees(priced.igstPaise),
      tax: rupees(priced.taxPaise),
      roundOff: rupees(priced.roundOffPaise),
      total: rupees(priced.totalPaise),
      maxDiscountPercent,
      needsDiscountApproval:
        priced.discountBasisPoints > Math.round(maxDiscountPercent * 100) && !hasPermission(auth, "discount.override"),
      issues: [...mrpIssues, ...priced.issues],
    };

    return {
      quote,
      lines: pricedLines,
      totals: {
        grossPaise: priced.grossPaise,
        discountPaise: priced.discountPaise,
        discountBasisPoints: priced.discountBasisPoints,
        taxablePaise: priced.taxablePaise,
        cgstPaise: priced.cgstPaise,
        sgstPaise: priced.sgstPaise,
        igstPaise: priced.igstPaise,
        roundOffPaise: priced.roundOffPaise,
        totalPaise: priced.totalPaise,
      },
      customer,
      placeOfSupply,
      supplyType,
      sellerGstin,
    };
  }
}
