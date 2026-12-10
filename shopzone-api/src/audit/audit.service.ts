import { Injectable } from '@nestjs/common';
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
    return JSON.stringify(value, (_key, v) => (typeof v === 'bigint' ? Number(v) : v));
  } catch {
    return String(value);
  }
}

@Injectable()
export class AuditService {
  constructor(private readonly prisma: PrismaService) {}

  async log(input: AuditLogInput) {
    return this.prisma.auditLog.create({
      data: {
        storeId:
          input.storeId !== undefined && input.storeId !== null ? BigInt(input.storeId) : BigInt(1),
        actorId: input.actorId !== undefined && input.actorId !== null ? BigInt(input.actorId) : null,
        actorRole: input.actorRole ?? null,
        action: input.action,
        entityType: input.entityType,
        entityId:
          input.entityId !== undefined && input.entityId !== null ? String(input.entityId) : null,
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
