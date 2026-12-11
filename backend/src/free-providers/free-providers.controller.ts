import { Body, Controller, Get, Post, Query, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { AuthGuard } from '../auth/auth.guard';
import { NearbyPlacesQueryDto, ReverseGeocodeQueryDto, RouteQueryDto, TranslateTextDto } from './free-providers.dto';
import { FreeProvidersService } from './free-providers.service';

@ApiTags('free travel providers')
@UseGuards(AuthGuard)
@Controller('providers')
export class FreeProvidersController {
  constructor(private readonly providers: FreeProvidersService) {}

  @Get('nearby')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  nearby(@Query() query: NearbyPlacesQueryDto) {
    return this.providers.nearbyPlaces(query.latitude, query.longitude, query.category);
  }

  @Get('reverse-geocode')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  reverseGeocode(@Query() query: ReverseGeocodeQueryDto) {
    return this.providers.reverseGeocode(query.latitude, query.longitude);
  }

  @Get('route')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  route(@Query() query: RouteQueryDto) {
    return this.providers.route(query.origin, query.destination, query.mode);
  }

  @Post('translate')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  translate(@Body() body: TranslateTextDto) {
    return this.providers.translate(body.text, body.source ?? '', body.target);
  }
}
