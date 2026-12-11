import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export const googleIntegrations = ['calendar', 'drive', 'gmail'] as const;
export type GoogleIntegration = typeof googleIntegrations[number];

export class GoogleConnectDto {
  @IsIn(googleIntegrations)
  integration!: GoogleIntegration;
}

export class GoogleOAuthCallbackDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{40,64}$/)
  state!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(2048)
  code!: string;
}

export class GoogleUnlinkDto {
  @IsIn(googleIntegrations)
  integration!: GoogleIntegration;
}

export class GoogleDriveRestoreDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,256}$/)
  fileId!: string;

  @IsBoolean()
  confirm!: boolean;
}

export class GoogleDriveBackupDto {
  @IsBoolean()
  confirm!: boolean;
}

export class GoogleGmailPreviewDto {
  @IsBoolean()
  consent!: boolean;
}

export class GoogleCalendarEventDto {
  @IsString()
  @Matches(/^[0-9A-Za-z._:-]{16,64}$/)
  idempotencyKey!: string;

  @IsString()
  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  tripId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  summary!: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/i)
  startAt!: string;

  @IsDateString({ strict: true })
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/i)
  endAt!: string;

  @IsString()
  @MaxLength(300)
  location = '';
}

export class GoogleGmailBookingImportDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{1,256}$/)
  messageId!: string;

  @IsString()
  @Matches(/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)
  tripId!: string;

  @IsBoolean()
  confirm!: boolean;
}

export class GoogleAuthCompletionDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{40,64}$/)
  completionToken!: string;
}
