import { NotFoundException } from '@nestjs/common';
import { Test, type TestingModule } from '@nestjs/testing';
import { PrismaService } from '../prisma/prisma.service';
import { PersonalDataService } from './personal-data.service';

describe('PersonalDataService ownership', () => {
  let module: TestingModule;
  let service: PersonalDataService;
  const prisma = {
    favourite: { findMany: jest.fn() },
    collection: { findFirst: jest.fn(), update: jest.fn() },
    collectionItem: { upsert: jest.fn() },
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    module = await Test.createTestingModule({
      providers: [
        PersonalDataService,
        { provide: PrismaService, useValue: prisma },
      ],
    }).compile();
    service = module.get(PersonalDataService);
  });

  afterEach(async () => {
    await module.close();
  });

  it('scopes favourites to the authenticated user', async () => {
    prisma.favourite.findMany.mockImplementation(({ where }) => Promise.resolve([{ userId: where.userId }]));

    await expect(service.listFavourites('user-one')).resolves.toEqual([{ userId: 'user-one' }]);
    await expect(service.listFavourites('user-two')).resolves.toEqual([{ userId: 'user-two' }]);
    expect(prisma.favourite.findMany.mock.calls.map(([query]) => query.where.userId))
      .toEqual(['user-one', 'user-two']);
  });

  it('refuses to mutate a collection owned by another user', async () => {
    prisma.collection.findFirst.mockResolvedValue(null);

    await expect(service.addCollectionItem('user-two', 'collection-one', {
      countryCode: 'JPN',
      countrySnapshot: { cca3: 'JPN' },
    })).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.collection.findFirst).toHaveBeenCalledWith({
      where: { id: 'collection-one', userId: 'user-two' },
    });
    expect(prisma.collectionItem.upsert).not.toHaveBeenCalled();
  });

  it('renames only a collection owned by the authenticated user', async () => {
    prisma.collection.findFirst.mockResolvedValue({ id: 'collection-one' });
    prisma.collection.update.mockResolvedValue({ id: 'collection-one', name: 'Japan trip', items: [] });

    await expect(service.renameCollection('user-one', 'collection-one', { name: '  Japan trip  ' }))
      .resolves.toEqual({ id: 'collection-one', name: 'Japan trip', items: [] });
    expect(prisma.collection.findFirst).toHaveBeenCalledWith({
      where: { id: 'collection-one', userId: 'user-one' },
      select: { id: true },
    });
    expect(prisma.collection.update).toHaveBeenCalledWith({
      where: { id: 'collection-one' },
      data: { name: 'Japan trip' },
      include: { items: true },
    });
  });

  it('does not rename a collection owned by another user', async () => {
    prisma.collection.findFirst.mockResolvedValue(null);

    await expect(service.renameCollection('user-two', 'collection-one', { name: 'Japan trip' }))
      .rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.collection.update).not.toHaveBeenCalled();
  });
});
