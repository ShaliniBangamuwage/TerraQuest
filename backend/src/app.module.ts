import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AiModule } from './ai/ai.module';
import { AuthModule } from './auth/auth.module';
import { CountriesModule } from './countries/countries.module';
import { HealthController } from './health.controller';
import { MediaModule } from './media/media.module';
import { PrismaModule } from './prisma/prisma.module';
import { ReelsModule } from './reels/reels.module';
import { FreeProvidersModule } from './free-providers/free-providers.module';
import { TravelModule } from './travel/travel.module';
import { UsersModule } from './users/users.module';

function validateEnvironment(environment: Record<string, unknown>) {
  for (const key of ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    const value = environment[key];
    if (typeof value !== 'string' || value.length === 0) {
      throw new Error(`Missing required backend environment variable: ${key}`);
    }
  }
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    const secret = environment[key] as string;
    if (secret.length < 32) throw new Error(`${key} must contain at least 32 characters`);
  }
  if (environment.JWT_ACCESS_SECRET === environment.JWT_REFRESH_SECRET) {
    throw new Error('Access and refresh JWT secrets must be different');
  }
  const accessTtl = environment.JWT_ACCESS_TTL ?? '15m';
  if (typeof accessTtl !== 'string' || !/^[1-9]\d*[smhd]$/.test(accessTtl)) {
    throw new Error('JWT_ACCESS_TTL must be a positive duration such as 15m');
  }
  const refreshDays = Number(environment.JWT_REFRESH_TTL_DAYS ?? 30);
  if (!Number.isInteger(refreshDays) || refreshDays < 1 || refreshDays > 90) {
    throw new Error('JWT_REFRESH_TTL_DAYS must be between 1 and 90');
  }
  return environment;
}

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 30 }]),
    PrismaModule,
    AuthModule,
    CountriesModule,
    MediaModule,
    UsersModule,
    AiModule,
    ReelsModule,
    FreeProvidersModule,
    TravelModule,
  ],
  controllers: [HealthController],
  providers: [{ provide: APP_GUARD, useClass: ThrottlerGuard }],
})
export class AppModule {}
