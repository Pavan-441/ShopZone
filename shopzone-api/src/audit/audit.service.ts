import { Injectable } from '@nestjs/common';
import { requireStoreId } from '../common/store-context';
import { PrismaService } from '../prisma/prisma.service';

export interface AuditLogInput {
  storeId?: number | bigint | null;
  actorId?: number | bigint | null;
  actorRole?: string | null;
  action: string;
  entityType: string;
  entityId?: string | number | bigint | null;
  before?: unknown;
  after?: unknown;
}

function safeJson(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  try {
    return JSON.stringify(value, (_key, v: unknown) =>
      typeof v === 'bigint' ? Number(v) : v,
    );
  } catch {
    return '"(not serialisable)"';
  }
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput) {
    return this.prisma.auditLog.create({
      data: {
        // An entry belongs to the store the request is working in. (It used to default to the first store, which filed
        // every other store's audit entries under store 1.)
        storeId:
          input.storeId !== undefined && input.storeId !== null
            ? BigInt(input.storeId)
            : BigInt(requireStoreId('audit log')),
        actorId:
          input.actorId !== undefined && input.actorId !== null
            ? BigInt(input.actorId)
            : null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId:
          input.entityId !== undefined && input.entityId !== null
            ? String(input.entityId)
            : null,
        beforeJson: safeJson(input.before),
        afterJson: safeJson(input.after),
      },
    });
  }

  listRecent(limit = 200, storeId = 1) {
    return this.prisma.auditLog.findMany({
      where: { storeId: BigInt(storeId) },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }
}
