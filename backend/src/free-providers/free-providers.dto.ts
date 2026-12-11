import { Type } from 'class-transformer';
import { IsIn, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const nearbyCategories = [
  'tourist_attraction',
  'restaurant',
  'hotel',
  'hospital',
  'pharmacy',
  'atm',
  'supermarket',
  'gas_station',
  'public_transport',
];

export class NearbyPlacesQueryDto {
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude!: number;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude!: number;

  @IsOptional()
  @IsIn(nearbyCategories)
  category?: string;
}

export class ReverseGeocodeQueryDto {
  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-90)
  @Max(90)
  latitude!: number;

  @Type(() => Number)
  @IsNumber({ allowNaN: false, allowInfinity: false })
  @Min(-180)
  @Max(180)
  longitude!: number;
}

export class RouteQueryDto {
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  origin!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(200)
  destination!: string;

  @IsOptional()
  @IsIn(['walking', 'driving'])
  mode: 'walking' | 'driving' = 'driving';
}

export class TranslateTextDto {
  @IsString()
  @MinLength(1)
  @MaxLength(5000)
  text!: string;

  @IsOptional()
  @Matches(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/)
  source?: string;

  @IsString()
  @Matches(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8})*$/)
  target!: string;
}
