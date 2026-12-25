import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { Role } from '../common/enums/role.enum';
import { assertRecordsInStore } from '../common/store-refs';
import type { Numeric } from '../prisma/decimal-as-number';
import { PrismaService } from '../prisma/prisma.service';
import { CreatePosCustomerDto } from './dto/pos.dto';

const CUSTOMER_ROLES: string[] = [Role.CUSTOMER, Role.B2B_BUYER];

const CUSTOMER_SELECT = {
  id: true,
  name: true,
  businessName: true,
  phone: true,
  email: true,
  gstin: true,
  address: true,
  stateCode: true,
  role: true,
  currentBalance: true,
} as const;

const CUSTOMERS_PER_PAGE = 50;

type CustomerRow = Numeric<
  Prisma.UserGetPayload<{ select: typeof CUSTOMER_SELECT }>
>;

export interface PosCustomerPage {
  customers: (Omit<CustomerRow, 'id'> & { id: number })[];
  /** Every customer that matches, on all pages together. */
  total: number;
  page: number;
  pageSize: number;
}

/**
 * A store's active customers. With a text, only those who have it in their shop name, name, phone or GSTIN, or who meet
 * one of the `orElse` conditions.
 */
const customersMatching = (
  text: string,
  storeId: number,
  orElse: Prisma.UserWhereInput[] = [],
): Prisma.UserWhereInput => ({
  active: true,
  storeId: BigInt(storeId),
  role: { in: CUSTOMER_ROLES },
  ...(text
    ? {
        OR: [
          { businessName: { contains: text } },
          { name: { contains: text } },
          { phone: { contains: text } },
          { gstin: { contains: text } },
          ...orElse,
        ],
      }
    : {}),
});

/** Customer profiles kept at the counter. */
@Injectable()
export class PosCustomersService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * All customers of a store, a page at a time, for the Customers screen. Everyone must be reachable here, so the order
   * has to end with the id: many customers share a shop and a name, and without it the database may put one of them on
   * two pages and another on none. A page past the end is empty, with the real total.
   */
  async listCustomers(
    query: string,
    page: number,
    storeId: number,
  ): Promise<PosCustomerPage> {
    // `_` and `%` stand for any character in the database's search. Emails often have a `_`, so it must mean itself.
    const q = query.trim().replace(/[\\%_]/g, '\\$&');
    const where = customersMatching(q, storeId, [{ email: { contains: q } }]);
    const [total, users] = await Promise.all([
      this.prisma.user.count({ where }),
      this.prisma.user.findMany({
        where,
        select: CUSTOMER_SELECT,
        orderBy: [{ businessName: 'asc' }, { name: 'asc' }, { id: 'asc' }],
        skip: (page - 1) * CUSTOMERS_PER_PAGE,
        take: CUSTOMERS_PER_PAGE,
      }),
    ]);
    return {
      customers: users.map((u) => ({ ...u, id: Number(u.id) })),
      total,
      page,
      pageSize: CUSTOMERS_PER_PAGE,
    };
  }

  /**
   * The short list the counter picks a customer from: the first 30. Emails are not searched here, because part of a
   * common address such as "gmail.com" would fill the 30 places with customers nobody was looking for.
   */
  async searchCustomers(query = '', storeId = 1) {
    const q = query.trim();
    const users = await this.prisma.user.findMany({
      where: customersMatching(q, storeId),
      select: CUSTOMER_SELECT,
      orderBy: [{ businessName: 'asc' }, { name: 'asc' }],
      take: 30,
    });
    return users.map((u) => ({ ...u, id: Number(u.id) }));
  }

  /**
   * One customer by id, for opening a bill of theirs again; the search only returns the first ones. Also found when the
   * profile has been switched off since, because the bill is still theirs.
   */
  async getCustomer(id: number, storeId = 1) {
    const customer = await this.prisma.user.findFirst({
      where: {
        id: BigInt(id),
        storeId: BigInt(storeId),
        role: { in: CUSTOMER_ROLES },
      },
      select: CUSTOMER_SELECT,
    });
    if (!customer) throw new NotFoundException(`Customer #${id} not found`);
    return { ...customer, id: Number(customer.id) };
  }

  async createCustomer(dto: CreatePosCustomerDto, storeId = 1) {
    const email = dto.email?.trim().toLowerCase() || null;
    await this.assertEmailFree(email);
    const created = await this.prisma.user.create({
      data: {
        ...this.customerFields(dto),
        storeId: BigInt(storeId),
        email,
        currentBalance: 0,
        active: true,
      },
      select: CUSTOMER_SELECT,
    });
    return { ...created, id: Number(created.id) };
  }

  /**
   * Changes a customer's profile. Only customers: a staff or owner id is answered as "not found", because this route
   * rewrites the role and email. The email of a customer who has a password is their sign-in, so the counter cannot
   * change it (whoever controls that email can reset the password).
   */
  async updateCustomer(id: number, dto: CreatePosCustomerDto, storeId = 1) {
    const existing = await this.prisma.user.findFirst({
      where: {
        id: BigInt(id),
        storeId: BigInt(storeId),
        role: { in: CUSTOMER_ROLES },
      },
    });
    if (!existing) throw new NotFoundException(`Customer #${id} not found`);

    const email =
      dto.email === undefined
        ? existing.email
        : dto.email.trim().toLowerCase() || null;
    if (email !== existing.email) {
      if (existing.password) {
        throw new ForbiddenException(
          'This customer signs in with their email; only they can change it',
        );
      }
      await this.assertEmailFree(email, existing.id);
    }

    const updated = await this.prisma.user.update({
      where: { id: existing.id },
      data: { ...this.customerFields(dto), email },
      select: CUSTOMER_SELECT,
    });
    return { ...updated, id: Number(updated.id) };
  }

  /** The customer on a bill (whose khata may be charged) must be one of this store's own customers. */
  async assertCustomer(customerId: number | undefined): Promise<void> {
    if (!customerId) return;
    await assertRecordsInStore('Customer', [customerId], (ids) =>
      this.prisma.user.count({
        where: { id: { in: ids }, role: { in: CUSTOMER_ROLES } },
      }),
    );
  }

  private customerFields(dto: CreatePosCustomerDto) {
    const isWholesale = Boolean(dto.isWholesale);
    const gstin = dto.gstin?.trim().toUpperCase() || null;
    if (isWholesale && !gstin) {
      throw new BadRequestException(
        'GSTIN is required for wholesale shop profiles',
      );
    }
    return {
      name: dto.name.trim(),
      businessName: dto.businessName?.trim() || null,
      phone: dto.phone.trim(),
      gstin,
      address: dto.address?.trim() || null,
      stateCode: dto.stateCode?.trim() || '36',
      role: isWholesale ? Role.B2B_BUYER : Role.CUSTOMER,
    };
  }

  private async assertEmailFree(
    email: string | null,
    exceptId?: bigint,
  ): Promise<void> {
    if (!email) return;
    const taken = await this.prisma.user.findFirst({
      where: { email, ...(exceptId ? { id: { not: exceptId } } : {}) },
      select: { id: true },
    });
    if (taken)
      throw new ConflictException('A profile with this email already exists');
  }
}
