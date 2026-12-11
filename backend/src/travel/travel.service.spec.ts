import { PrismaService } from '../prisma/prisma.service';
import { TravelService } from './travel.service';

describe('TravelService offline synchronization', () => {
  it('uses the owner-scoped client mutation id to make expense retries idempotent', async () => {
    const upsert = jest.fn().mockResolvedValue({ id: 'remote-expense' });
    const prisma = {
      expense: { upsert },
    } as unknown as PrismaService;
    const service = new TravelService(prisma);
    const input = {
      clientMutationId: 'local-expense-1',
      category: 'food',
      amount: 18.5,
      currency: 'USD',
      description: 'Lunch',
      spentAt: '2026-12-11T00:00:00.000Z',
    };

    await service.createExpense('owner-1', input);
    await service.createExpense('owner-1', input);

    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: {
        userId_clientMutationId: {
          userId: 'owner-1',
          clientMutationId: 'local-expense-1',
        },
      },
    }));
  });
});
