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

  it('upserts emergency contacts idempotently within the authenticated owner scope', async () => {
    const upsert = jest.fn().mockResolvedValue({ id: 'remote-contact' });
    const prisma = { emergencyContact: { upsert } } as unknown as PrismaService;
    const service = new TravelService(prisma);
    const input = {
      clientMutationId: 'local-contact-1',
      label: 'Home',
      phone: '+1 555 0100',
    };

    await service.createEmergencyContact('owner-1', input);
    await service.createEmergencyContact('owner-1', input);

    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_clientMutationId: { userId: 'owner-1', clientMutationId: 'local-contact-1' } },
      create: expect.objectContaining({ userId: 'owner-1', phone: '+1 555 0100' }),
    }));
  });

  it('upserts journal entries by owner and client mutation ID on create retries', async () => {
    const upsert = jest.fn().mockResolvedValue({ id: 'remote-entry' });
    const prisma = { travelJournalEntry: { upsert } } as unknown as PrismaService;
    const service = new TravelService(prisma);
    const input = {
      clientMutationId: 'local-entry-1',
      title: 'Field note',
      body: 'Saved offline first.',
      visitedAt: '2026-12-11T00:00:00.000Z',
    };

    await service.createJournalEntry('owner-2', input);
    await service.createJournalEntry('owner-2', input);

    expect(upsert).toHaveBeenCalledTimes(2);
    expect(upsert).toHaveBeenCalledWith(expect.objectContaining({
      where: { userId_clientMutationId: { userId: 'owner-2', clientMutationId: 'local-entry-1' } },
      create: expect.objectContaining({ userId: 'owner-2', clientMutationId: 'local-entry-1' }),
    }));
  });

  it('rejects invalid client mutation IDs before contacting Prisma', async () => {
    const upsert = jest.fn();
    const prisma = { travelJournalEntry: { upsert } } as unknown as PrismaService;
    const service = new TravelService(prisma);

    expect(() => service.createJournalEntry('owner-1', {
      clientMutationId: '../other-owner',
      title: 'Field note',
      body: 'A note',
      visitedAt: '2026-12-11T00:00:00.000Z',
    })).toThrow('Client mutation id is invalid.');
    expect(upsert).not.toHaveBeenCalled();
  });

  it('keeps journal reads, updates and deletes scoped to the authenticated owner', async () => {
    const findMany = jest.fn().mockResolvedValue([]);
    const findFirst = jest.fn().mockResolvedValue(null);
    const update = jest.fn();
    const deleteMany = jest.fn().mockResolvedValue({ count: 0 });
    const prisma = {
      travelJournalEntry: { findMany, findFirst, update, deleteMany },
    } as unknown as PrismaService;
    const service = new TravelService(prisma);

    await service.listJournalEntries('owner-1');
    await expect(service.updateJournalEntry('owner-1', 'entry-id', {
      title: 'Updated',
      body: 'Updated body',
      visitedAt: '2026-12-11T00:00:00.000Z',
    })).rejects.toThrow('Journal entry is unavailable');
    await service.deleteJournalEntry('owner-1', 'entry-id');

    expect(findMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'owner-1' } }));
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'entry-id', userId: 'owner-1' } }));
    expect(update).not.toHaveBeenCalled();
    expect(deleteMany).toHaveBeenCalledWith({ where: { id: 'entry-id', userId: 'owner-1' } });
  });
});
