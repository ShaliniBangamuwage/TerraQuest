import { IsArray, IsBoolean, IsDateString, IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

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
  @IsOptional() accommodation?: unknown;
  @IsOptional() transport?: unknown;
  @IsOptional() @IsString() @MaxLength(5000)
  notes?: string;
}

export class UpdateTripDto extends CreateTripDto {}

export class CreateExpenseDto {
  @IsOptional() @Matches(/^[0-9a-fA-F-]{36}$/)
  tripId?: string;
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
