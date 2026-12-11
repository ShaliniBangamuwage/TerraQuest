import { Body, Controller, Delete, Get, Post, Query, Req, Res, UnauthorizedException, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthGuard, getAuthenticatedUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import {
  GoogleConnectDto,
  GoogleCalendarEventDto,
  GoogleDriveBackupDto,
  GoogleDriveRestoreDto,
  GoogleGmailBookingImportDto,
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
  async callback(
    @Req() request: Request,
    @Res() response: Response,
    @Query('state') state: string,
    @Query('code') code?: string,
    @Query('error') error?: string,
  ) {
    const userAgent = request.headers['user-agent'];
    const result = await this.oauth.callback(
      code,
      state,
      error,
      Array.isArray(userAgent) ? userAgent.join(', ') : userAgent,
    );
    if (typeof result === 'object' && result !== null && 'flow' in result && result.flow === 'signin') {
      if (result.nativeClient) {
        return response.status(200).type('html').send(
          '<!doctype html><html><meta name="viewport" content="width=device-width,initial-scale=1"><title>TerraQuest sign-in</title><body><main><h1>Sign-in complete</h1><p>Return to TerraQuest to finish signing in.</p></main></body></html>',
        );
      }
      const session = result.session;
      if (!session) throw new UnauthorizedException('Google sign-in session is unavailable.');
      const secure = process.env.NODE_ENV === 'production';
      response.cookie('access_token', session.accessToken, {
        httpOnly: true,
        secure,
        sameSite: 'lax',
        path: '/api',
        maxAge: 15 * 60 * 1000,
      });
      response.cookie('refresh_token', session.refreshToken, {
        httpOnly: true,
        secure,
        sameSite: 'lax',
        path: '/api/auth',
        maxAge: Math.max(0, new Date(session.refreshExpiresAt).getTime() - Date.now()),
      });
      return response.redirect(303, this.oauth.webAuthOrigin());
    }
    return response.json(result);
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

  @Post('integrations/calendar/events')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Create one explicitly requested Google Calendar event for a selected trip' })
  calendarEvent(@Req() request: UserRequest, @Body() dto: GoogleCalendarEventDto) {
    return this.oauth.createCalendarEvent(getAuthenticatedUser(request).id, dto);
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

  @Post('integrations/gmail/booking-import')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  @ApiOperation({ summary: 'Import one selected Gmail message as a user-reviewed trip booking record' })
  gmailBookingImport(@Req() request: UserRequest, @Body() dto: GoogleGmailBookingImportDto) {
    return this.oauth.importGmailBooking(getAuthenticatedUser(request).id, dto);
  }

  @Get('integrations/gmail/booking-records')
  @UseGuards(AuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List the authenticated user’s explicitly imported Gmail booking records' })
  gmailBookingRecords(@Req() request: UserRequest) {
    return this.oauth.listGmailBookingRecords(getAuthenticatedUser(request).id);
  }
}
