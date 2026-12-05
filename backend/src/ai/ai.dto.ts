import { IsOptional, IsString, IsUUID, Matches, MaxLength, MinLength } from 'class-validator';

export class ChatDto {
  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message!: string;

  @IsOptional()
  @IsUUID()
  conversationId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  context?: string;
}

export class CreateConversationDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  title?: string;
}

export class CurrencyConversionDto {
  @IsString()
  @MaxLength(16)
  @Matches(/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/)
  amount!: string;

  @IsString()
  @Matches(/^[A-Za-z]{3}$/)
  from!: string;

  @IsString()
  @Matches(/^[A-Za-z]{3}$/)
  to!: string;
}
