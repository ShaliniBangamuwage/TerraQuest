import { Body, Controller, Get, Post, Query, Req, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request } from 'express';
import { GoogleService } from './google.service';
import { AuthGuard, getAuthenticatedUser } from '../auth/auth.guard';
import type { AuthenticatedUser } from '../auth/auth.types';
import { NearbyPlacesQueryDto, RouteQueryDto, TranslateTextDto } from './google.dto';
import { GoogleOAuthService } from './google-oauth.service';

type UserRequest = Request & { user?: AuthenticatedUser };

@ApiTags('google')
@UseGuards(AuthGuard)
@Controller('google')
export class GoogleController {
  constructor(
    private readonly google: GoogleService,
    private readonly googleOAuth: GoogleOAuthService,
  ) {}

  @Get('nearby')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Find nearby places with Google Places' })
  nearby(@Query() query: NearbyPlacesQueryDto) {
    return this.google.nearbyPlaces(query.latitude, query.longitude, query.category);
  }

  @Get('route')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Calculate a Google Maps route summary' })
  route(@Query() query: RouteQueryDto) {
    return this.google.route(query.origin, query.destination, query.mode);
  }

  @Post('translate')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  @ApiOperation({ summary: 'Translate travel text with Google Cloud Translation' })
  translate(@Body() body: TranslateTextDto) {
    return this.google.translate(body.text, body.source ?? '', body.target);
  }

  @Get('oauth/status')
  @ApiOperation({ summary: 'Get the authenticated user’s Google integration status' })
  oauthStatus(@Req() request: UserRequest) {
    return this.googleOAuth.status(getAuthenticatedUser(request).id);
  }
}
