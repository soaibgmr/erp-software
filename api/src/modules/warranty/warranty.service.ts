import { inject, injectable } from "inversify";
import type {
  SerialStockIn,
  WarrantyClaimCreate,
  WarrantyClaimReplace,
  WarrantyClaimSend,
} from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import { canAccessBranch, type AuthContext } from "../../common/auth-context";
import { resolveBranchScope } from "../../common/branch-scope";
import { badRequest, conflict, fieldErrors, forbidden, notFound } from "../../common/http-error";
import type { Db } from "../../common/prisma-types";
import type { IUnitOfWork } from "../../common/unit-of-work";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { IBranchRepository } from "../branches/interfaces/ibranch.repository";
import type { IDocumentSequenceService } from "../document-sequences/interfaces/idocument-sequence.service";
import type { IItemRepository } from "../items/interfaces/iitem.repository";
import type { ISettingsService } from "../settings/interfaces/isettings.service";
import type { IStockService } from "../stock/interfaces/istock.service";
import type { IWarrantyRepository } from "./interfaces/iwarranty.repository";
import type { IWarrantyService } from "./interfaces/iwarranty.service";
import { warrantyEnd } from "./warranty-dates";
import type { ItemSerialsQuery, ListClaimsQuery, SaleSerial, SerialDto, WarrantyClaimDto } from "./warranty.types";

// Serial numbers, warranty lookup and warranty claims.
@injectable()
export class WarrantyService implements IWarrantyService {
  constructor(
    @inject(TYPES.WarrantyRepository) private readonly repo: IWarrantyRepository,
    @inject(TYPES.ItemRepository) private readonly items: IItemRepository,
    @inject(TYPES.BranchRepository) private readonly branches: IBranchRepository,
    @inject(TYPES.UnitOfWork) private readonly uow: IUnitOfWork,
    @inject(TYPES.StockService) private readonly stock: IStockService,
    @inject(TYPES.DocumentSequenceService) private readonly sequences: IDocumentSequenceService,
    @inject(TYPES.SettingsService) private readonly settings: ISettingsService,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  lookup(auth: AuthContext, serial: string): Promise<SerialDto[]> {
    return this.repo.findBySerial(auth.businessId, serial);
  }

  async itemSerials(auth: AuthContext, itemId: string, query: ItemSerialsQuery): Promise<SerialDto[]> {
    await this.trackedItem(auth, itemId);
    return this.repo.listItemSerials(auth.businessId, itemId, query.status);
  }

  async stockIn(auth: AuthContext, branchId: string, itemId: string, input: SerialStockIn): Promise<SerialDto[]> {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
    const item = await this.trackedItem(auth, itemId);
    await this.uow.run(async (tx) => {
      const existing = await this.repo.serialsOf(tx, auth.businessId, itemId, input.serials);
      if (existing.length) {
        throw conflict(`Already recorded for ${item.name}: ${existing.map((s) => s.serial).join(", ")}`);
      }
      await this.repo.insertSerials(
        tx,
        input.serials.map((serial) => ({ businessId: auth.businessId, itemId, serial, status: "IN_STOCK" as const, branchId })),
      );
      await this.audit.record(
        auth,
        { action: "serial.stock-in", entity: "Item", entityId: itemId, branchId, after: { serials: input.serials } },
        tx,
      );
    });
    return this.repo.listItemSerials(auth.businessId, itemId, "IN_STOCK");
  }

  async recordSale(
    db: Db,
    auth: AuthContext,
    sale: { invoiceId: string; branchId: string; customerId: string; soldOn: string; serials: SaleSerial[] },
  ): Promise<void> {
    const byItem = new Map<string, SaleSerial[]>();
    for (const s of sale.serials) byItem.set(s.itemId, [...(byItem.get(s.itemId) ?? []), s]);
    for (const [itemId, units] of byItem) {
      const known = new Map(
        (await this.repo.serialsOf(db, auth.businessId, itemId, units.map((u) => u.serial))).map((r) => [r.serial, r]),
      );
      const sold = (u: SaleSerial) => ({
        status: "SOLD" as const,
        branchId: sale.branchId,
        invoiceId: sale.invoiceId,
        invoiceLineId: u.invoiceLineId,
        customerId: sale.customerId,
        soldAt: new Date(),
        warrantyUntil: warrantyEnd(sale.soldOn, u.warrantyMonths),
      });
      const fresh = units.filter((u) => !known.has(u.serial));
      for (const u of units) {
        const row = known.get(u.serial);
        if (!row) continue;
        // Units returned by a customer can be sold again; anything else is somebody's unit.
        if (!(await this.repo.updateSerial(db, row.id, ["IN_STOCK", "RETURNED"], sold(u)))) {
          throw conflict(`Serial ${u.serial} is already sold or in a warranty claim`);
        }
      }
      if (fresh.length) {
        await this.repo.insertSerials(
          db,
          fresh.map((u) => ({ businessId: auth.businessId, itemId, serial: u.serial, ...sold(u) })),
        );
      }
    }
  }

  async listClaims(auth: AuthContext, currentBranchId: string | undefined, query: ListClaimsQuery) {
    const scope = await resolveBranchScope(this.branches, auth, query.branchId, currentBranchId);
    return this.repo.listClaims(auth.businessId, scope.branchIds, query);
  }

  async getClaim(auth: AuthContext, id: string): Promise<WarrantyClaimDto> {
    const claim = await this.repo.findClaim(auth.businessId, id);
    if (!claim || !canAccessBranch(auth, claim.branch.id)) throw notFound("Warranty claim not found");
    return claim;
  }

  async createClaim(auth: AuthContext, branchId: string, input: WarrantyClaimCreate & { itemId?: string }) {
    if (!canAccessBranch(auth, branchId)) throw forbidden("You don't have access to this branch");
    const matches = (await this.repo.findBySerial(auth.businessId, input.serial)).filter(
      (s) => !input.itemId || s.item.id === input.itemId,
    );
    if (!matches.length) throw notFound(`No unit with serial ${input.serial} was sold`);
    if (matches.length > 1) {
      throw fieldErrors([{ path: "itemId", message: "Several items have this serial number; choose the item" }]);
    }
    const unit = matches[0]!;
    if (unit.status === "IN_CLAIM") throw conflict(`${unit.serial} already has an open warranty claim`);
    if (unit.status !== "SOLD") throw conflict(`${unit.serial} is not with a customer (${unit.status.toLowerCase()})`);
    const inWarranty = unit.inWarranty === true;
    if (!inWarranty && !input.outOfWarrantyReason) {
      throw fieldErrors([
        {
          path: "outOfWarrantyReason",
          message: unit.warrantyUntil ? `Warranty ended on ${unit.warrantyUntil}; give a reason to claim anyway` : "This unit has no warranty; give a reason to claim anyway",
        },
      ]);
    }

    const id = await this.uow.run(async (tx) => {
      if (!(await this.repo.updateSerial(tx, unit.id, ["SOLD"], { status: "IN_CLAIM" }))) {
        throw conflict(`${unit.serial} already has an open warranty claim`);
      }
      const { number } = await this.sequences.next(tx, branchId, "WARRANTY_CLAIM");
      const { id } = await this.repo.createClaim(tx, {
        businessId: auth.businessId,
        branchId,
        number,
        serialId: unit.id,
        itemId: unit.item.id,
        customerId: unit.customer?.id ?? null,
        invoiceId: unit.invoice?.id ?? null,
        complaint: input.complaint,
        inWarranty,
        outOfWarrantyReason: inWarranty ? null : (input.outOfWarrantyReason ?? null),
        createdById: auth.userId,
      });
      await this.audit.record(
        auth,
        { action: "warranty.claim.open", entity: "WarrantyClaim", entityId: id, branchId, after: { number, serial: unit.serial, inWarranty } },
        tx,
      );
      return id;
    });
    return this.getClaim(auth, id);
  }

  async sendClaim(auth: AuthContext, id: string, input: WarrantyClaimSend) {
    const claim = await this.getClaim(auth, id);
    await this.uow.run(async (tx) => {
      const ok = await this.repo.updateClaim(tx, id, ["OPEN", "SENT_TO_SUPPLIER"], {
        status: "SENT_TO_SUPPLIER",
        supplierId: input.supplierId ?? null,
        sentAt: new Date(),
        ...(input.note && { resolution: input.note }),
      });
      if (!ok) throw conflict(`${claim.number} is already settled`);
      await this.audit.record(auth, { action: "warranty.claim.send", entity: "WarrantyClaim", entityId: id, branchId: claim.branch.id, after: input }, tx);
    });
    return this.getClaim(auth, id);
  }

  // The customer gets another unit from stock. It keeps the old unit's warranty end date.
  async replaceClaim(auth: AuthContext, id: string, input: WarrantyClaimReplace) {
    const claim = await this.getClaim(auth, id);
    if (claim.status !== "OPEN" && claim.status !== "SENT_TO_SUPPLIER") throw conflict(`${claim.number} is already settled`);
    const branchId = claim.branch.id;
    const { allowNegativeStock } = await this.settings.get(auth.businessId, "pos");
    await this.uow.run(async (tx) => {
      const ok = await this.repo.updateClaim(tx, id, ["OPEN", "SENT_TO_SUPPLIER"], { status: "REPLACED", resolvedAt: new Date(), resolution: input.note ?? null });
      if (!ok) throw conflict(`${claim.number} is already settled`);
      const [existing] = await this.repo.serialsOf(tx, auth.businessId, claim.item.id, [input.replacementSerial]);
      const given = {
        status: "SOLD" as const,
        branchId,
        invoiceId: claim.invoice?.id ?? null,
        invoiceLineId: null,
        customerId: claim.customer?.id ?? null,
        soldAt: new Date(),
        warrantyUntil: claim.warrantyUntil,
        replacesId: claim.serial.id,
      };
      let replacementId: string;
      if (existing) {
        if (existing.status !== "IN_STOCK" || (existing.branchId && existing.branchId !== branchId)) {
          throw fieldErrors([{ path: "replacementSerial", message: `${input.replacementSerial} is not in stock at this branch` }]);
        }
        await this.repo.updateSerial(tx, existing.id, ["IN_STOCK"], given);
        replacementId = existing.id;
      } else {
        const [created] = await this.repo.insertSerials(tx, [
          { businessId: auth.businessId, itemId: claim.item.id, serial: input.replacementSerial, ...given },
        ]);
        replacementId = created!.id;
      }
      await this.repo.updateClaim(tx, id, ["REPLACED"], { status: "REPLACED", replacementSerialId: replacementId });
      await this.repo.updateSerial(tx, claim.serial.id, ["IN_CLAIM"], { status: "REPLACED" });
      await this.stock.post(
        tx,
        auth,
        [{ branchId, itemId: claim.item.id, type: "WARRANTY_REPLACEMENT", quantity: -1, refType: "WarrantyClaim", refId: id, refNo: claim.number, note: `Replaces ${claim.serial.serial}` }],
        { allowNegative: allowNegativeStock },
      );
      await this.audit.record(
        auth,
        { action: "warranty.claim.replace", entity: "WarrantyClaim", entityId: id, branchId, after: { number: claim.number, old: claim.serial.serial, new: input.replacementSerial } },
        tx,
      );
    });
    return this.getClaim(auth, id);
  }

  async rejectClaim(auth: AuthContext, id: string, reason: string) {
    const claim = await this.getClaim(auth, id);
    await this.uow.run(async (tx) => {
      const ok = await this.repo.updateClaim(tx, id, ["OPEN", "SENT_TO_SUPPLIER"], { status: "REJECTED", resolution: reason, resolvedAt: new Date() });
      if (!ok) throw conflict(`${claim.number} is already settled`);
      // The unit goes back to the customer as it was.
      await this.repo.updateSerial(tx, claim.serial.id, ["IN_CLAIM"], { status: "SOLD" });
      await this.audit.record(auth, { action: "warranty.claim.reject", entity: "WarrantyClaim", entityId: id, branchId: claim.branch.id, after: { number: claim.number, reason } }, tx);
    });
    return this.getClaim(auth, id);
  }

  async closeClaim(auth: AuthContext, id: string, note: string | null) {
    const claim = await this.getClaim(auth, id);
    if (claim.status === "OPEN" || claim.status === "SENT_TO_SUPPLIER") {
      throw badRequest("Replace or reject the claim before closing it");
    }
    const ok = await this.uow.run((tx) =>
      this.repo.updateClaim(tx, id, ["REPLACED", "REJECTED"], {
        status: "CLOSED",
        closedAt: new Date(),
        ...(note && { resolution: [claim.resolution, note].filter(Boolean).join(" · ").slice(0, 300) }),
      }),
    );
    if (!ok) throw conflict(`${claim.number} is already closed`);
    await this.audit.record(auth, { action: "warranty.claim.close", entity: "WarrantyClaim", entityId: id, branchId: claim.branch.id });
    return this.getClaim(auth, id);
  }

  private async trackedItem(auth: AuthContext, itemId: string) {
    const item = await this.items.findById(auth.businessId, itemId);
    if (!item) throw notFound("Item not found");
    if (!item.trackSerials) throw badRequest(`${item.name} doesn't track serial numbers`);
    return item;
  }
}
