import {
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { PrismaService } from '../prisma/prisma.service';
import type { AuthenticatedUser } from '../auth/auth.types';
import type {
  ChangePasswordDto,
  DeleteAccountDto,
  UpdatePreferencesDto,
  UpdateProfileDto,
} from './users.dto';

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async profile(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        fullName: true,
        email: true,
        createdAt: true,
        preferences: { select: { preferences: true } },
      },
    });
    if (!user) throw new NotFoundException('Account is unavailable');
    return {
      id: user.id,
      fullName: user.fullName,
      email: user.email,
      createdAt: user.createdAt,
      preferences: user.preferences?.preferences ?? {},
    };
  }

  updateProfile(user: AuthenticatedUser, dto: UpdateProfileDto) {
    return this.prisma.user.update({
      where: { id: user.id },
      data: { fullName: dto.fullName.trim() },
      select: { id: true, fullName: true, email: true, createdAt: true },
    });
  }

  async updatePreferences(userId: string, dto: UpdatePreferencesDto) {
    const result = await this.prisma.userPreference.upsert({
      where: { userId },
      create: { userId, preferences: { theme: dto.theme } },
      update: { preferences: { theme: dto.theme } },
      select: { preferences: true, updatedAt: true },
    });
    return result;
  }

  async changePassword(userId: string, dto: ChangePasswordDto): Promise<{ success: true }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await argon2.verify(user.passwordHash, dto.currentPassword))) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    if (dto.currentPassword === dto.newPassword) {
      throw new UnprocessableEntityException('Choose a different password');
    }
    const passwordHash = await argon2.hash(dto.newPassword, { type: argon2.argon2id });
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: userId }, data: { passwordHash } }),
      this.prisma.refreshSession.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      }),
    ]);
    return { success: true };
  }

  async deleteAccount(userId: string, dto: DeleteAccountDto): Promise<{ success: true }> {
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || !(await argon2.verify(user.passwordHash, dto.password))) {
      throw new UnauthorizedException('Password is incorrect');
    }
    await this.prisma.user.delete({ where: { id: userId } });
    return { success: true };
  }
}
