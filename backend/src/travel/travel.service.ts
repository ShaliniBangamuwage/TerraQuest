import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateEmergencyContactDto,
  CreateExpenseDto,
  CreateSavedPlaceDto,
  CreateTravelJournalEntryDto,
  CreateTripDto,
  TripActivityDto,
  UpdateEmergencyContactDto,
  UpdateTravelJournalEntryDto,
} from './travel.dto';

function activityData(activity: TripActivityDto, position: number) {
  return {
    clientId: activity.clientId,
    day: activity.day,
    title: activity.title.trim(),
    completed: activity.completed ?? false,
    position: activity.position ?? position,
    notes: activity.notes?.trim() ?? '',
  };
}

@Injectable()
export class TravelService {
  constructor(private readonly prisma: PrismaService) {}

  listTrips(userId: string) {
    return this.prisma.trip.findMany({
      where: { userId },
      include: { activities: { orderBy: [{ day: 'asc' }, { position: 'asc' }] } },
      orderBy: { startDate: 'desc' },
    });
  }

  async createTrip(userId: string, dto: CreateTripDto) {
    if (dto.endDate < dto.startDate) throw new ConflictException('End date must be on or after start date');
    const data = {
        userId,
        ...(dto.clientMutationId ? { clientMutationId: dto.clientMutationId } : {}),
        name: dto.name.trim(),
        countryCodes: dto.countryCodes.map(code => code.toUpperCase()).filter(code => /^[A-Z]{3}$/.test(code)),
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        travellers: dto.travellers,
        budget: new Prisma.Decimal(dto.budget),
        currency: dto.currency,
        accommodation: (dto.accommodation ?? {}) as Prisma.InputJsonObject,
        transport: (dto.transport ?? {}) as Prisma.InputJsonObject,
        notes: dto.notes?.trim() ?? '',
        ...(dto.activities ? { activities: { create: dto.activities.map(activityData) } } : {}),
      };
    if (dto.clientMutationId) {
      return this.prisma.trip.upsert({
        where: { userId_clientMutationId: { userId, clientMutationId: dto.clientMutationId } },
        create: data,
        update: {
          name: data.name,
          countryCodes: data.countryCodes,
          startDate: data.startDate,
          endDate: data.endDate,
          travellers: data.travellers,
          budget: data.budget,
          currency: data.currency,
          accommodation: data.accommodation,
          transport: data.transport,
          notes: data.notes,
          ...(dto.activities ? {
            activities: {
              deleteMany: {},
              create: dto.activities.map(activityData),
            },
          } : {}),
        },
        include: { activities: { orderBy: [{ day: 'asc' }, { position: 'asc' }] } },
      });
    }
    return this.prisma.trip.create({
      data,
      include: { activities: { orderBy: [{ day: 'asc' }, { position: 'asc' }] } },
    });
  }

  async updateTrip(userId: string, id: string, dto: CreateTripDto) {
    const trip = await this.prisma.trip.findFirst({ where: { id, userId }, select: { id: true } });
    if (!trip) throw new NotFoundException('Trip is unavailable');
    if (dto.endDate < dto.startDate) throw new ConflictException('End date must be on or after start date');
    return this.prisma.trip.update({
      where: { id },
      data: {
        name: dto.name.trim(),
        countryCodes: dto.countryCodes.map(code => code.toUpperCase()).filter(code => /^[A-Z]{3}$/.test(code)),
        startDate: new Date(dto.startDate),
        endDate: new Date(dto.endDate),
        travellers: dto.travellers,
        budget: new Prisma.Decimal(dto.budget),
        currency: dto.currency,
        accommodation: (dto.accommodation ?? {}) as Prisma.InputJsonObject,
        transport: (dto.transport ?? {}) as Prisma.InputJsonObject,
        notes: dto.notes?.trim() ?? '',
        ...(dto.activities ? {
          activities: {
            deleteMany: {},
            create: dto.activities.map(activityData),
          },
        } : {}),
      },
      include: { activities: { orderBy: [{ day: 'asc' }, { position: 'asc' }] } },
    });
  }

  async deleteTrip(userId: string, id: string) {
    const result = await this.prisma.trip.deleteMany({ where: { id, userId } });
    if (result.count === 0) throw new NotFoundException('Trip is unavailable');
    return { success: true };
  }

  async deleteTripByClientMutationId(userId: string, clientMutationId: string) {
    this.validateClientMutationId(clientMutationId);
    await this.prisma.trip.deleteMany({ where: { userId, clientMutationId } });
    return { success: true };
  }

  listExpenses(userId: string, tripId?: string) {
    return this.prisma.expense.findMany({
      where: { userId, ...(tripId ? { tripId } : {}) },
      orderBy: { spentAt: 'desc' },
    });
  }

  async createExpense(userId: string, dto: CreateExpenseDto) {
    if (dto.tripId) {
      const trip = await this.prisma.trip.findFirst({ where: { id: dto.tripId, userId }, select: { id: true } });
      if (!trip) throw new NotFoundException('Trip is unavailable');
    }
    const data = {
        userId,
        ...(dto.clientMutationId ? { clientMutationId: dto.clientMutationId } : {}),
        tripId: dto.tripId ?? undefined,
        category: dto.category,
        amount: new Prisma.Decimal(dto.amount),
        currency: dto.currency,
        description: dto.description.trim(),
        spentAt: new Date(dto.spentAt),
        receiptUrl: dto.receiptUrl,
      };
    if (dto.clientMutationId) {
      return this.prisma.expense.upsert({
        where: { userId_clientMutationId: { userId, clientMutationId: dto.clientMutationId } },
        create: data,
        update: {
          tripId: data.tripId,
          category: data.category,
          amount: data.amount,
          currency: data.currency,
          description: data.description,
          spentAt: data.spentAt,
          receiptUrl: data.receiptUrl,
        },
      });
    }
    return this.prisma.expense.create({ data });
  }

  async deleteExpense(userId: string, id: string) {
    const result = await this.prisma.expense.deleteMany({ where: { id, userId } });
    if (result.count === 0) throw new NotFoundException('Expense is unavailable');
    return { success: true };
  }

  async deleteExpenseByClientMutationId(userId: string, clientMutationId: string) {
    this.validateClientMutationId(clientMutationId);
    await this.prisma.expense.deleteMany({ where: { userId, clientMutationId } });
    return { success: true };
  }

  async updateExpense(userId: string, id: string, dto: CreateExpenseDto) {
    const expense = await this.prisma.expense.findFirst({ where: { id, userId }, select: { id: true } });
    if (!expense) throw new NotFoundException('Expense is unavailable');
    if (dto.tripId) {
      const trip = await this.prisma.trip.findFirst({ where: { id: dto.tripId, userId }, select: { id: true } });
      if (!trip) throw new NotFoundException('Trip is unavailable');
    }
    return this.prisma.expense.update({
      where: { id },
      data: {
        tripId: dto.tripId ?? null,
        category: dto.category,
        amount: new Prisma.Decimal(dto.amount),
        currency: dto.currency,
        description: dto.description.trim(),
        spentAt: new Date(dto.spentAt),
        ...(dto.receiptUrl ? { receiptUrl: dto.receiptUrl } : {}),
      },
    });
  }

  listSavedPlaces(userId: string) {
    return this.prisma.savedPlace.findMany({
      where: { userId },
      orderBy: { savedAt: 'desc' },
    });
  }

  async createSavedPlace(userId: string, dto: CreateSavedPlaceDto) {
    const data = {
      userId,
      name: dto.name,
      category: dto.category,
      ...(dto.address ? { address: dto.address } : {}),
      latitude: dto.latitude,
      longitude: dto.longitude,
      ...(typeof dto.rating === 'number' ? { rating: dto.rating } : {}),
    };
    if (dto.clientMutationId) {
      return this.prisma.savedPlace.upsert({
        where: { userId_clientMutationId: { userId, clientMutationId: dto.clientMutationId } },
        create: { ...data, clientMutationId: dto.clientMutationId },
        update: {
          name: data.name,
          category: data.category,
          address: data.address,
          latitude: data.latitude,
          longitude: data.longitude,
          rating: data.rating,
        },
      });
    }
    return this.prisma.savedPlace.upsert({
      where: {
        userId_name_latitude_longitude: {
          userId,
          name: dto.name,
          latitude: dto.latitude,
          longitude: dto.longitude,
        },
      },
      create: data,
      update: {
        category: dto.category,
        ...(dto.address ? { address: dto.address } : {}),
        ...(typeof dto.rating === 'number' ? { rating: dto.rating } : {}),
      },
    });
  }

  async deleteSavedPlace(userId: string, id: string) {
    const result = await this.prisma.savedPlace.deleteMany({ where: { id, userId } });
    if (result.count === 0) throw new NotFoundException('Saved place is unavailable');
    return { success: true };
  }

  async deleteSavedPlaceByClientMutationId(userId: string, clientMutationId: string) {
    this.validateClientMutationId(clientMutationId);
    await this.prisma.savedPlace.deleteMany({ where: { userId, clientMutationId } });
    return { success: true };
  }

  listEmergencyContacts(userId: string) {
    return this.prisma.emergencyContact.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
  }

  createEmergencyContact(userId: string, dto: CreateEmergencyContactDto) {
    this.validateClientMutationId(dto.clientMutationId);
    const data = { label: dto.label.trim(), phone: dto.phone.trim() };
    return this.prisma.emergencyContact.upsert({
      where: { userId_clientMutationId: { userId, clientMutationId: dto.clientMutationId } },
      create: { userId, clientMutationId: dto.clientMutationId, ...data },
      update: data,
    });
  }

  async updateEmergencyContact(userId: string, id: string, dto: UpdateEmergencyContactDto) {
    const contact = await this.prisma.emergencyContact.findFirst({ where: { id, userId }, select: { id: true } });
    if (!contact) throw new NotFoundException('Emergency contact is unavailable');
    return this.prisma.emergencyContact.update({
      where: { id },
      data: { label: dto.label.trim(), phone: dto.phone.trim() },
    });
  }

  async deleteEmergencyContact(userId: string, id: string) {
    await this.prisma.emergencyContact.deleteMany({ where: { id, userId } });
    return { success: true };
  }

  async deleteEmergencyContactByClientMutationId(userId: string, clientMutationId: string) {
    this.validateClientMutationId(clientMutationId);
    await this.prisma.emergencyContact.deleteMany({ where: { userId, clientMutationId } });
    return { success: true };
  }

  listJournalEntries(userId: string) {
    return this.prisma.travelJournalEntry.findMany({
      where: { userId },
      orderBy: [{ visitedAt: 'desc' }, { updatedAt: 'desc' }],
    });
  }

  createJournalEntry(userId: string, dto: CreateTravelJournalEntryDto) {
    this.validateClientMutationId(dto.clientMutationId);
    const data = {
      title: dto.title.trim(),
      body: dto.body.trim(),
      visitedAt: new Date(dto.visitedAt),
    };
    return this.prisma.travelJournalEntry.upsert({
      where: { userId_clientMutationId: { userId, clientMutationId: dto.clientMutationId } },
      create: { userId, clientMutationId: dto.clientMutationId, ...data },
      update: data,
    });
  }

  async updateJournalEntry(userId: string, id: string, dto: UpdateTravelJournalEntryDto) {
    const entry = await this.prisma.travelJournalEntry.findFirst({ where: { id, userId }, select: { id: true } });
    if (!entry) throw new NotFoundException('Journal entry is unavailable');
    return this.prisma.travelJournalEntry.update({
      where: { id },
      data: { title: dto.title.trim(), body: dto.body.trim(), visitedAt: new Date(dto.visitedAt) },
    });
  }

  async deleteJournalEntry(userId: string, id: string) {
    await this.prisma.travelJournalEntry.deleteMany({ where: { id, userId } });
    return { success: true };
  }

  async deleteJournalEntryByClientMutationId(userId: string, clientMutationId: string) {
    this.validateClientMutationId(clientMutationId);
    await this.prisma.travelJournalEntry.deleteMany({ where: { userId, clientMutationId } });
    return { success: true };
  }

  private validateClientMutationId(value: string) {
    if (!/^[a-zA-Z0-9._:-]{1,64}$/.test(value)) {
      throw new BadRequestException('Client mutation id is invalid.');
    }
  }
}
