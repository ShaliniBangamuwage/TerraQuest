import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { GoogleService } from './google.service';
import { AuthGuard } from '../auth/auth.guard';

@ApiTags('google')
@UseGuards(AuthGuard)
@Controller('google')
export class GoogleController {
  constructor(private readonly google: GoogleService) {}

  @Get('nearby')
  @ApiOperation({ summary: 'Find nearby places with Google Places' })
  nearby(
    @Query('latitude') latitude: string,
    @Query('longitude') longitude: string,
    @Query('category') category?: string,
  ) {
    return this.google.nearbyPlaces(Number(latitude), Number(longitude), category);
  }

  @Get('route')
  @ApiOperation({ summary: 'Calculate a Google Maps route summary' })
  route(
    @Query('origin') origin: string,
    @Query('destination') destination: string,
    @Query('mode') mode: 'walking' | 'driving',
  ) {
    return this.google.route(origin, destination, mode ?? 'driving');
  }

  @Post('translate')
  @ApiOperation({ summary: 'Translate travel text with Google Cloud Translation' })
  translate(@Body() body: { text: string; source?: string; target: string }) {
    return this.google.translate(body.text, body.source ?? '', body.target);
  }
}
