import { ReelInteractionType } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class ReelFeedQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(20)
  limit?: number;
}

export class ReelInteractionDto {
  @Transform(({ value }) => typeof value === 'string' ? value.slice(0, 64) : '')
  @IsString()
  @MaxLength(64)
  idempotencyKey!: string;

  @Transform(({ value }) => typeof value === 'string' ? value.trim().toUpperCase() : '')
  @IsString()
  @MaxLength(40)
  event!: ReelInteractionType;

  @IsOptional()
  @Transform(({ value }) => typeof value === 'number' ? String(value) : value)
  @IsString()
  @Matches(/^(?:\d{1,20}|pixabay-\d{1,20})$/)
  providerId?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value !== 'string') return undefined;
    const normalized = value.toUpperCase();
    return /^[A-Z]{3}$/.test(normalized) ? normalized : undefined;
  })
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  countryCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  countryName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  region?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  searchQuery?: string;

  @IsOptional()
  @Transform(({ value }) => {
    const numeric = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numeric) ? Math.max(0, Math.min(120_000, Math.round(numeric))) : undefined;
  })
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(120_000)
  watchDurationMs?: number;

  @IsOptional()
  @Transform(({ value }) => {
    const numeric = typeof value === 'number' ? value : Number(value);
    return Number.isFinite(numeric) ? Math.max(0, Math.min(100, numeric)) : undefined;
  })
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  completionPercentage?: number;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  feedSessionId?: string;
}

export class ReelInteractionBatchDto {
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(100)
  @ValidateNested({ each: true })
  @Type(() => ReelInteractionDto)
  events!: ReelInteractionDto[];
}

export class ReelPreferenceDto {
  @IsString()
  @Matches(/^(category|region|country|interest)$/)
  kind!: 'category' | 'region' | 'country' | 'interest';

  @IsString()
  @MaxLength(100)
  value!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(3)
  weight?: number;
}

export class UpdateReelPreferencesDto {
  @IsBoolean()
  personalizedRecommendations!: boolean;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(30)
  @ValidateNested({ each: true })
  @Type(() => ReelPreferenceDto)
  preferences?: ReelPreferenceDto[];
}

export class ReelRefreshDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(5)
  @Max(20)
  limit?: number;
}

export class ReelHistoryQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  cursor?: string;
}
