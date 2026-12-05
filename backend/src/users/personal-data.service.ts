import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateCollectionDto, FavouriteDto, UpdateCollectionDto } from './personal-data.dto';

@Injectable()
export class PersonalDataService {
  constructor(private readonly prisma: PrismaService) {}

  listFavourites(userId: string) {
    return this.prisma.favourite.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      select: { countryCode: true, countrySnapshot: true, createdAt: true },
    });
  }

  async addFavourite(userId: string, dto: FavouriteDto) {
    return this.prisma.favourite.upsert({
      where: { userId_countryCode: { userId, countryCode: dto.countryCode } },
      create: { userId, countryCode: dto.countryCode, countrySnapshot: dto.countrySnapshot },
      update: { countrySnapshot: dto.countrySnapshot },
      select: { countryCode: true, countrySnapshot: true, createdAt: true },
    });
  }

  async removeFavourite(userId: string, countryCode: string): Promise<{ success: true }> {
    await this.prisma.favourite.deleteMany({ where: { userId, countryCode } });
    return { success: true };
  }

  listCollections(userId: string) {
    return this.prisma.collection.findMany({
      where: { userId },
      orderBy: { updatedAt: 'desc' },
      include: { items: { orderBy: { countryCode: 'asc' } } },
    });
  }

  async createCollection(userId: string, dto: CreateCollectionDto) {
    try {
      return await this.prisma.collection.create({
        data: { userId, name: dto.name.trim() },
        include: { items: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A collection with this name already exists');
      }
      throw error;
    }
  }

  async renameCollection(userId: string, collectionId: string, dto: UpdateCollectionDto) {
    const collection = await this.prisma.collection.findFirst({
      where: { id: collectionId, userId },
      select: { id: true },
    });
    if (!collection) throw new NotFoundException('Collection is unavailable');
    try {
      return await this.prisma.collection.update({
        where: { id: collectionId },
        data: { name: dto.name.trim() },
        include: { items: true },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('A collection with this name already exists');
      }
      throw error;
    }
  }

  async addCollectionItem(userId: string, collectionId: string, dto: FavouriteDto) {
    const collection = await this.prisma.collection.findFirst({ where: { id: collectionId, userId } });
    if (!collection) throw new NotFoundException('Collection is unavailable');
    return this.prisma.collectionItem.upsert({
      where: { collectionId_countryCode: { collectionId, countryCode: dto.countryCode } },
      create: {
        collectionId,
        countryCode: dto.countryCode,
        countrySnapshot: dto.countrySnapshot,
      },
      update: { countrySnapshot: dto.countrySnapshot },
    });
  }

  async removeCollectionItem(userId: string, collectionId: string, countryCode: string) {
    const collection = await this.prisma.collection.findFirst({ where: { id: collectionId, userId } });
    if (!collection) throw new NotFoundException('Collection is unavailable');
    await this.prisma.collectionItem.deleteMany({ where: { collectionId, countryCode } });
    return { success: true };
  }

  async deleteCollection(userId: string, collectionId: string): Promise<{ success: true }> {
    const result = await this.prisma.collection.deleteMany({ where: { id: collectionId, userId } });
    if (result.count === 0) throw new NotFoundException('Collection is unavailable');
    return { success: true };
  }
}
