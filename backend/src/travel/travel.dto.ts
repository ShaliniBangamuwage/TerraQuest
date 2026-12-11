import { Type } from 'class-transformer';
import { IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, IsUUID, Matches, Max, MaxLength, Min, MinLength, ValidateNested } from 'class-validator';

export class TripActivityDto {
  @IsString() @MinLength(1) @MaxLength(100)
  clientId!: string;
  @IsInt() @Min(1) @Max(366)
  day!: number;
  @IsString() @MinLength(1) @MaxLength(160)
  title!: string;
  @IsOptional() @IsBoolean()
  completed?: boolean;
  @IsOptional() @IsInt() @Min(0) @Max(1000)
  position?: number;
  @IsOptional() @IsString() @MaxLength(2000)
  notes?: string;
}

export class CreateTripDto {
  @IsString() @MinLength(1) @MaxLength(120)
  name!: string;
  @IsArray()
  countryCodes!: string[];
  @IsDateString()
  startDate!: string;
  @IsDateString()
  endDate!: string;
  @IsInt() @Min(1) @Max(100)
  travellers!: number;
  @IsNumber() @Min(0)
  budget!: number;
  @Matches(/^[A-Z]{3}$/)
  currency!: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(64)
  clientMutationId?: string;
  @IsOptional() accommodation?: unknown;
  @IsOptional() transport?: unknown;
  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => TripActivityDto)
  activities?: TripActivityDto[];
}

export class UpdateTripDto extends CreateTripDto {}

export class CreateExpenseDto {
  @IsOptional() @IsUUID()
  tripId?: string | null;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(64)
  clientMutationId?: string;
  @IsIn(['food', 'accommodation', 'transport', 'shopping', 'entertainment', 'other'])
  category!: string;
  @IsNumber() @Min(0)
  amount!: number;
  @Matches(/^[A-Z]{3}$/)
  currency!: string;
  @IsString() @MinLength(1) @MaxLength(240)
  description!: string;
  @IsDateString()
  spentAt!: string;
  @IsOptional() @IsString() @MaxLength(2048)
  receiptUrl?: string;
}

export class CreateSavedPlaceDto {
  @IsOptional() @IsString() @MinLength(1) @MaxLength(64)
  clientMutationId?: string;
  @IsString() @MinLength(1) @MaxLength(160)
  name!: string;
  @IsString() @MaxLength(40)
  category!: string;
  @IsOptional() @IsString() @MaxLength(320)
  address?: string;
  @IsNumber() @Min(-90) @Max(90)
  latitude!: number;
  @IsNumber() @Min(-180) @Max(180)
  longitude!: number;
  @IsOptional() @IsNumber() @Min(0) @Max(5)
  rating?: number;
}

export class CreateEmergencyContactDto {
  @IsString() @MinLength(1) @MaxLength(64) @Matches(/^[a-zA-Z0-9._:-]+$/)
  clientMutationId!: string;
  @IsString() @MinLength(1) @MaxLength(80)
  label!: string;
  @IsString() @Matches(/^[0-9+().\-\s]{5,32}$/)
  phone!: string;
}

export class UpdateEmergencyContactDto {
  @IsString() @MinLength(1) @MaxLength(80)
  label!: string;
  @IsString() @Matches(/^[0-9+().\-\s]{5,32}$/)
  phone!: string;
}

export class CreateTravelJournalEntryDto {
  @IsString() @MinLength(1) @MaxLength(64) @Matches(/^[a-zA-Z0-9._:-]+$/)
  clientMutationId!: string;
  @IsString() @MinLength(1) @MaxLength(160)
  title!: string;
  @IsString() @MinLength(1) @MaxLength(20000)
  body!: string;
  @IsDateString()
  visitedAt!: string;
}

export class UpdateTravelJournalEntryDto {
  @IsString() @MinLength(1) @MaxLength(160)
  title!: string;
  @IsString() @MinLength(1) @MaxLength(20000)
  body!: string;
  @IsDateString()
  visitedAt!: string;
}
