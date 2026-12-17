import { inject, injectable } from "inversify";
import {
  COMMON_INDIAN_VEHICLES,
  vehicleImportRowSchema,
  type VehicleImportRow,
  type VehicleType,
} from "@erp-software/shared";
import { TYPES } from "../../config/ioc.types";
import type { AuthContext } from "../../common/auth-context";
import { conflict, fieldErrors, notFound } from "../../common/http-error";
import type { IAuditService } from "../audit/interfaces/iaudit.service";
import type { ICatalogRepository } from "./interfaces/icatalog.repository";
import type { ICatalogService } from "./interfaces/icatalog.service";
import {
  CATALOG_LABELS,
  type CatalogDto,
  type CatalogInput,
  type CatalogKind,
  type ListCatalogQuery,
  type VehicleImportResult,
} from "./catalog.types";

@injectable()
export class CatalogService implements ICatalogService {
  constructor(
    @inject(TYPES.CatalogRepository) private readonly catalog: ICatalogRepository,
    @inject(TYPES.AuditService) private readonly audit: IAuditService,
  ) {}

  list(auth: AuthContext, kind: CatalogKind, query: ListCatalogQuery): Promise<CatalogDto[]> {
    return this.catalog.list(auth.businessId, kind, query);
  }

  async getById(auth: AuthContext, kind: CatalogKind, id: string): Promise<CatalogDto> {
    const row = await this.catalog.findById(auth.businessId, kind, id);
    if (!row) throw notFound(`${CATALOG_LABELS[kind].noun} not found`);
    return row;
  }

  async create(auth: AuthContext, kind: CatalogKind, input: CatalogInput): Promise<CatalogDto> {
    await this.assertValid(auth, kind, input);
    return this.catalog.create(auth.businessId, kind, input);
  }

  async update(auth: AuthContext, kind: CatalogKind, id: string, input: CatalogInput): Promise<CatalogDto> {
    const before = await this.getById(auth, kind, id);
    await this.assertValid(auth, kind, { ...before, ...stripUndefined(input) }, id);

    const after = await this.catalog.update(auth.businessId, kind, id, input);
    if (!after) throw notFound(`${CATALOG_LABELS[kind].noun} not found`);

    // An HSN code's GST rate feeds item defaults, so changes to it are audited.
    if (kind === "hsnSac") {
      await this.audit.record(auth, { action: "hsnSac.update", entity: "HsnSac", entityId: id, before, after });
    }
    return after;
  }

  async remove(auth: AuthContext, kind: CatalogKind, id: string): Promise<void> {
    const before = await this.getById(auth, kind, id);
    const { noun, entity } = CATALOG_LABELS[kind];
    const used = await this.catalog.usage(auth.businessId, kind, id);
    if (used > 0) {
      const what = kind === "vehicleMakes" ? "model" : "item";
      throw conflict(`${noun} is used by ${used} ${what}${used === 1 ? "" : "s"}. Move them first.`);
    }
    await this.catalog.softDelete(auth.businessId, kind, id);
    await this.audit.record(auth, { action: `${kind}.delete`, entity, entityId: id, before });
  }

  // The built-in list of common Indian vehicles, filtered by kind; existing makes/models are skipped.
  async loadCommonVehicles(auth: AuthContext, vehicleTypes: VehicleType[]): Promise<VehicleImportResult> {
    const rows: VehicleImportRow[] = COMMON_INDIAN_VEHICLES.flatMap((m) =>
      m.models
        .filter((x) => vehicleTypes.includes(x.type))
        .map((x) => ({ make: m.make, model: x.name, variant: null, vehicleType: x.type, fuelType: null, yearFrom: null, yearTo: null })),
    );
    return this.addVehicles(auth, rows, [], "vehicles.loadCommon");
  }

  // CSV rows (already split into objects by the UI): Make, Model, Variant, Type, Fuel, Year from, Year to.
  async importVehicles(auth: AuthContext, raw: Record<string, unknown>[]): Promise<VehicleImportResult> {
    const rows: VehicleImportRow[] = [];
    const errors: VehicleImportResult["errors"] = [];
    raw.forEach((r, i) => {
      const parsed = vehicleImportRowSchema.safeParse(normaliseVehicleHeaders(r));
      if (parsed.success) rows.push(parsed.data);
      else {
        const issue = parsed.error.issues[0]!;
        errors.push({ row: i + 2, message: `${issue.path.join(".") || "row"}: ${issue.message}` });
      }
    });
    // All or nothing: fix the file and try again.
    if (errors.length) return { makesAdded: 0, modelsAdded: 0, skipped: 0, errors };
    return this.addVehicles(auth, rows, errors, "vehicles.import");
  }

  private async addVehicles(
    auth: AuthContext,
    rows: VehicleImportRow[],
    errors: VehicleImportResult["errors"],
    action: string,
  ): Promise<VehicleImportResult> {
    const { makes, models } = await this.catalog.vehicleIndex(auth.businessId);
    const lc = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
    const makeNames = new Map(makes.map((m) => [lc(m.name), m.name]));
    const makeIdName = new Map(makes.map((m) => [m.id, lc(m.name)]));
    const seen = new Set(models.map((m) => `${makeIdName.get(m.makeId)}|${lc(m.name)}|${lc(m.variant)}`));
    const newMakes: string[] = [];
    const newModels: Parameters<ICatalogRepository["insertVehicles"]>[2] = [];
    let skipped = 0;
    for (const r of rows) {
      if (!makeNames.has(lc(r.make))) {
        makeNames.set(lc(r.make), r.make.trim());
        newMakes.push(r.make.trim());
      }
      const key = `${lc(r.make)}|${lc(r.model)}|${lc(r.variant)}`;
      if (seen.has(key)) {
        skipped++;
        continue;
      }
      seen.add(key);
      newModels.push({
        makeName: makeNames.get(lc(r.make))!,
        name: r.model.trim(),
        variant: r.variant ?? null,
        vehicleType: r.vehicleType ?? null,
        fuelType: r.fuelType ?? null,
        yearFrom: r.yearFrom ?? null,
        yearTo: r.yearTo ?? null,
      });
    }
    await this.catalog.insertVehicles(auth.businessId, newMakes, newModels);
    const result = { makesAdded: newMakes.length, modelsAdded: newModels.length, skipped, errors };
    await this.audit.record(auth, { action, entity: "VehicleModel", entityId: null, after: { ...result, errors: undefined } });
    return result;
  }

  private async assertValid(auth: AuthContext, kind: CatalogKind, input: CatalogInput, excludeId?: string) {
    const keyField = CATALOG_LABELS[kind].key;
    const key = input[keyField] as string | undefined;
    const makeId = input.makeId as string | undefined;
    if (kind === "vehicleModels") {
      const from = input.yearFrom as number | null | undefined;
      const to = input.yearTo as number | null | undefined;
      if (from != null && to != null && to < from) throw fieldErrors([{ path: "yearTo", message: "Year to is before year from" }]);
    }

    if (kind === "vehicleModels" && makeId && !(await this.catalog.findById(auth.businessId, "vehicleMakes", makeId))) {
      throw fieldErrors([{ path: "makeId", message: "Choose a make" }]);
    }
    const variant = (input.variant as string | null | undefined) ?? null;
    if (key && (await this.catalog.findByKey(auth.businessId, kind, key, { makeId, variant }, excludeId))) {
      const label = kind === "vehicleModels" && variant ? `${key} ${variant}` : key;
      throw fieldErrors([{ path: keyField, message: `${CATALOG_LABELS[kind].noun} ${label} already exists` }]);
    }
  }
}

const stripUndefined = (o: object) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined));

// Accepts the headers people actually use: "Make", "Model", "Variant", "Type"/"Vehicle type", "Fuel", "Year from"/"From year".
function normaliseVehicleHeaders(r: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(r)) {
    const h = k.toLowerCase().replace(/[^a-z]/g, "");
    const field =
      h === "make" || h === "brand" || h === "manufacturer"
        ? "make"
        : h === "model" || h === "modelname"
          ? "model"
          : h === "variant" || h === "trim"
            ? "variant"
            : h === "type" || h === "vehicletype" || h === "segment"
              ? "vehicleType"
              : h === "fuel" || h === "fueltype"
                ? "fuelType"
                : h === "yearfrom" || h === "fromyear" || h === "from"
                  ? "yearFrom"
                  : h === "yearto" || h === "toyear" || h === "to"
                    ? "yearTo"
                    : null;
    if (field) out[field] = typeof v === "string" ? v.trim() : v;
  }
  return out;
}
