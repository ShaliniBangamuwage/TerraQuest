import { Controller, Get, Param } from '@nestjs/common';
import { ApiOperation, ApiParam, ApiTags } from '@nestjs/swagger';
import { CountriesService } from './countries.service';

@ApiTags('Countries')
@Controller('countries')
export class CountriesController {
  constructor(private readonly countries: CountriesService) {}

  @Get()
  @ApiOperation({ summary: 'Retrieve the public country catalogue' })
  list() {
    return this.countries.list();
  }

  @Get(':code')
  @ApiOperation({ summary: 'Retrieve public country details by ISO code' })
  @ApiParam({ name: 'code', description: 'ISO 3166-1 alpha-2 or alpha-3 country code' })
  findByCode(@Param('code') code: string) {
    return this.countries.findByCode(code);
  }
}
