import { IsBoolean, IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';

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
