import { IsObject, IsString, Matches, MaxLength, MinLength } from 'class-validator';
import { Prisma } from '@prisma/client';

export class FavouriteDto {
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  countryCode!: string;

  @IsObject()
  countrySnapshot!: Prisma.InputJsonObject;
}

export class CreateCollectionDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  name!: string;
}

export class UpdateCollectionDto extends CreateCollectionDto {}

export class CollectionItemDto extends FavouriteDto {}
