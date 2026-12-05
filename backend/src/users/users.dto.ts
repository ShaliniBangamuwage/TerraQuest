import { IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';

export class UpdateProfileDto {
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;
}

export class UpdatePreferencesDto {
  @IsIn(['system', 'light', 'dark'])
  theme!: 'system' | 'light' | 'dark';
}

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(128)
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).+$/)
  newPassword!: string;
}

export class DeleteAccountDto {
  @IsString()
  @IsIn(['DELETE'])
  confirmation!: 'DELETE';

  @IsString()
  @MinLength(1)
  @MaxLength(128)
  password!: string;
}
