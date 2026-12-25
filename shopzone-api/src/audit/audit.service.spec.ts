import { runInStore } from '../common/store-context';
import { AuditService } from './audit.service';

describe('AuditService', () => {
  const createMock = jest.fn();
  const findManyMock = jest.fn();
  const prisma = {
    auditLog: {
      create: createMock,
      findMany: findManyMock,
    },
  } as any;

  let service: AuditService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuditService(prisma);
  });

  it('logs an audit entry with serialized BigInt payloads', async () => {
    createMock.mockResolvedValue({ id: BigInt(1), action: 'PRODUCT_UPDATE' });

    await runInStore(1, () =>
      service.log({
        actorId: 10,
        actorRole: 'ADMIN',
        action: 'PRODUCT_UPDATE',
        entityType: 'PRODUCT',
        entityId: BigInt(5),
        before: { id: BigInt(5), price: 100 },
        after: { id: BigInt(5), price: 120 },
      }),
    );

    expect(createMock).toHaveBeenCalledWith({
      data: {
        storeId: BigInt(1),
        actorId: BigInt(10),
        actorRole: 'ADMIN',
        action: 'PRODUCT_UPDATE',
        entityType: 'PRODUCT',
        entityId: '5',
        beforeJson: JSON.stringify({ id: 5, price: 100 }),
        afterJson: JSON.stringify({ id: 5, price: 120 }),
      },
    });
  });

  it('lists latest 200 audit logs in descending order', async () => {
    findManyMock.mockResolvedValue([]);
    await service.listRecent();
    expect(findManyMock).toHaveBeenCalledWith({
      where: { storeId: BigInt(1) },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
  });
});
