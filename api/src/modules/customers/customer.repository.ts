import { inject, injectable } from "inversify";
import { Prisma, PrismaClient } from "@prisma/client";
import { TYPES } from "../../config/ioc.types";
import type { Paginated } from "../../common/pagination";
import type { ICustomerRepository } from "./interfaces/icustomer.repository";
import { toPaise } from "@erp-software/shared";
import type {
  CreateCustomerData,
  CustomerLedgerMovement,
  CustomerResponseDto,
  ListCustomersQuery,
  UpdateCustomerDto,
} from "./customer.types";

const customerSelect = {
  id: true,
  type: true,
  name: true,
  mobile: true,
  alternatePhone: true,
  email: true,
  address: true,
  city: true,
  pincode: true,
  stateCode: true,
  gstin: true,
  creditLimit: true,
  creditDays: true,
  priceLevel: true,
  commissionPercent: true,
  notes: true,
  createdAt: true,
  updatedAt: true,
} satisfies Prisma.CustomerSelect;

type CustomerRow = Prisma.CustomerGetPayload<{ select: typeof customerSelect }>;

const toDto = (row: CustomerRow): CustomerResponseDto => ({
  ...row,
  creditLimit: row.creditLimit.toFixed(2),
  commissionPercent: row.commissionPercent.toFixed(2),
});

@injectable()
export class CustomerRepository implements ICustomerRepository {
  constructor(@inject(TYPES.PrismaClient) private readonly prisma: PrismaClient) {}

  async findById(businessId: string, id: string): Promise<CustomerResponseDto | null> {
    const row = await this.prisma.customer.findFirst({
      where: { id, businessId, deletedAt: null },
      select: customerSelect,
    });
    return row && toDto(row);
  }

  async findByMobile(businessId: string, mobile: string, excludeId?: string): Promise<CustomerResponseDto | null> {
    const row = await this.prisma.customer.findFirst({
      where: { businessId, mobile, deletedAt: null, ...(excludeId && { id: { not: excludeId } }) },
      select: customerSelect,
    });
    return row && toDto(row);
  }

  async findByEmail(businessId: string, email: string): Promise<CustomerResponseDto | null> {
    const row = await this.prisma.customer.findFirst({
      where: { businessId, deletedAt: null, email: { equals: email, mode: "insensitive" } },
      orderBy: { createdAt: "asc" },
      select: customerSelect,
    });
    return row && toDto(row);
  }

  async list(
    businessId: string,
    { page, limit, search, type, sort }: ListCustomersQuery,
  ): Promise<Paginated<CustomerResponseDto>> {
    const digits = search?.replace(/\D/g, "");
    const where: Prisma.CustomerWhereInput = {
      businessId,
      deletedAt: null,
      type,
      ...(search && {
        OR: [
          { name: { contains: search, mode: "insensitive" } },
          { gstin: { startsWith: search.toUpperCase() } },
          { city: { contains: search, mode: "insensitive" } },
          ...(digits && digits.length >= 3 ? [{ mobile: { contains: digits } }] : []),
        ],
      }),
    };
    const orderBy: Prisma.CustomerOrderByWithRelationInput = sort === "name" ? { name: "asc" } : { createdAt: "desc" };

    const [rows, total] = await this.prisma.$transaction([
      this.prisma.customer.findMany({ where, select: customerSelect, orderBy, skip: (page - 1) * limit, take: limit }),
      this.prisma.customer.count({ where }),
    ]);
    return { data: rows.map(toDto), page, limit, total };
  }

  async create(businessId: string, data: CreateCustomerData): Promise<CustomerResponseDto> {
    return toDto(await this.prisma.customer.create({ data: { ...data, businessId }, select: customerSelect }));
  }

  async update(businessId: string, id: string, data: UpdateCustomerDto): Promise<CustomerResponseDto | null> {
    const { count } = await this.prisma.customer.updateMany({ where: { id, businessId, deletedAt: null }, data });
    if (count === 0) return null;
    return this.findById(businessId, id);
  }

  async softDelete(businessId: string, id: string): Promise<boolean> {
    const { count } = await this.prisma.customer.updateMany({
      where: { id, businessId, deletedAt: null },
      data: { deletedAt: new Date() },
    });
    return count > 0;
  }

  // Everything that moved the customer's dues in these branches up to `to` (inclusive, local days).
  // Cancelled bills are left out; their receipts and refunds net to zero.
  async ledger(branchIds: string[], customerId: string, to: string, timeZone: string): Promise<CustomerLedgerMovement[]> {
    const day = (col: Prisma.Sql) => Prisma.sql`to_char((${col} AT TIME ZONE ${timeZone})::date, 'YYYY-MM-DD')`;
    const rows = await this.prisma.$queryRaw<(Omit<CustomerLedgerMovement, "amountPaise"> & { amount: string; at: Date })[]>`
      SELECT * FROM (
        SELECT ${day(Prisma.sql`i.invoice_date`)} AS date,
               CASE WHEN i.kind = 'OPENING_BALANCE' THEN 'OPENING_BALANCE' ELSE 'INVOICE' END AS kind,
               i.id, i.id AS "invoiceId", i.number, i.vehicle_number AS reference, i.branch_id AS "branchId",
               CASE WHEN i.kind = 'OPENING_BALANCE' THEN COALESCE(i.notes, 'Old dues') ELSE 'Bill' END AS description,
               i.grand_total::text AS amount, i.invoice_date AS at
        FROM invoices i
        WHERE i.customer_id = ${customerId}::uuid AND i.branch_id = ANY(${branchIds}::uuid[]) AND i.status <> 'CANCELLED'
        UNION ALL
        SELECT ${day(Prisma.sql`p.received_at`)},
               CASE p.kind WHEN 'REVERSAL' THEN 'PAYMENT_REVERSAL' WHEN 'REFUND' THEN 'REFUND' ELSE 'PAYMENT' END,
               p.id, p.invoice_id, i.number, p.reference, p.branch_id,
               CASE p.kind WHEN 'REVERSAL' THEN 'Payment reversed' WHEN 'REFUND' THEN 'Refund (' || p.mode || ')'
                    ELSE 'Payment (' || p.mode || ')' END || COALESCE(': ' || p.note, ''),
               (-p.amount)::text, p.received_at
        FROM payments p JOIN invoices i ON i.id = p.invoice_id
        WHERE i.customer_id = ${customerId}::uuid AND p.branch_id = ANY(${branchIds}::uuid[])
        UNION ALL
        SELECT ${day(Prisma.sql`c.created_at`)}, 'CREDIT_NOTE', c.id, c.invoice_id, c.number, i.number, c.branch_id,
               'Credit note: ' || c.reason, (-c.total)::text, c.created_at
        FROM credit_notes c JOIN invoices i ON i.id = c.invoice_id
        WHERE i.customer_id = ${customerId}::uuid AND c.branch_id = ANY(${branchIds}::uuid[])
      ) m
      WHERE m.date <= ${to}
      ORDER BY m.date, m.at`;
    return rows.map(({ amount, at: _at, ...r }) => ({ ...r, amountPaise: toPaise(amount) }));
  }
}
