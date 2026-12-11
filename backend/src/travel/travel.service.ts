import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { CreateExpenseDto, CreateTripDto } from './travel.dto';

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
    return this.prisma.trip.create({
      data: {
        userId,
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
      },
      include: { activities: true },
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
      },
      include: { activities: true },
    });
  }

  async deleteTrip(userId: string, id: string) {
    const result = await this.prisma.trip.deleteMany({ where: { id, userId } });
    if (result.count === 0) throw new NotFoundException('Trip is unavailable');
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
    return this.prisma.expense.create({
      data: {
        userId,
        tripId: dto.tripId,
        category: dto.category,
        amount: new Prisma.Decimal(dto.amount),
        currency: dto.currency,
        description: dto.description.trim(),
        spentAt: new Date(dto.spentAt),
        receiptUrl: dto.receiptUrl,
      },
    });
  }

  async deleteExpense(userId: string, id: string) {
    const result = await this.prisma.expense.deleteMany({ where: { id, userId } });
    if (result.count === 0) throw new NotFoundException('Expense is unavailable');
    return { success: true };
  }
}
