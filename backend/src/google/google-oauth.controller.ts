import { Body, Controller, Delete, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { AuthGuard, getAuthenticatedUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  GoogleConnectDto,
  GoogleDriveBackupDto,
  GoogleDriveRestoreDto,
  GoogleGmailPreviewDto,
  GoogleUnlinkDto,
} from './google-oauth.dto';
import { GoogleOAuthService } from './google-oauth.service';

type UserRequest = Request & { user?: AuthenticatedUser };

@ApiTags('google account integrations')
@Controller('google/oauth')
export class GoogleOAuthController {
  constructor(private readonly oauth: GoogleOAuthService) {}

  @Post('connect')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Start a PKCE-protected Google integration consent flow' })
  connect(@Req() request: UserRequest, @Body() dto: GoogleConnectDto) {
    return this.oauth.start(getAuthenticatedUser(request).id, dto.integration);
  }

  @Get('callback')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Complete Google OAuth at the fixed configured redirect URI' })
  callback(
    @Query('state') state: string,
    @Query('code') code?: string,
    @Query('error') error?: string,
  ) {
    return this.oauth.callback(code, state, error);
  }

  @Get('connections')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated user’s linked Google integrations' })
  connections(@Req() request: UserRequest) {
    return this.oauth.status(getAuthenticatedUser(request).id);
  }

  @Delete('connect')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Revoke and unlink one Google integration' })
  unlink(@Req() request: UserRequest, @Body() dto: GoogleUnlinkDto) {
    return this.oauth.unlink(getAuthenticatedUser(request).id, dto.integration);
  }

  @Post('integrations/calendar/sync')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Read the authenticated Google Calendar events for the next 90 days' })
  calendarSync(@Req() request: UserRequest) {
    return this.oauth.calendarEvents(getAuthenticatedUser(request).id);
  }

  @Post('integrations/drive/backup')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({ summary: 'Back up this user’s travel data to the Google Drive appData folder' })
  driveBackup(@Req() request: UserRequest, @Body() dto: GoogleDriveBackupDto) {
    return this.oauth.backupToDrive(getAuthenticatedUser(request).id, dto.confirm);
  }

  @Post('integrations/drive/restore')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({ summary: 'Validate and return a confirmed Drive backup for client-side restore' })
  driveRestore(@Req() request: UserRequest, @Body() dto: GoogleDriveRestoreDto) {
    return this.oauth.restoreFromDrive(getAuthenticatedUser(request).id, dto.fileId, dto.confirm);
  }

  @Post('integrations/gmail/booking-preview')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 3, ttl: 60_000 } })
  @ApiOperation({ summary: 'Preview recent Gmail message metadata after explicit user consent' })
  gmailPreview(@Req() request: UserRequest, @Body() dto: GoogleGmailPreviewDto) {
    return this.oauth.gmailBookingPreview(getAuthenticatedUser(request).id, dto.consent);
  }
}
