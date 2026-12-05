import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { CountriesModule } from '../countries/countries.module';
import { AiController } from './ai.controller';
import { AiService } from './ai.service';
import { CountryToolsService } from './country-tools.service';

@Module({
  imports: [AuthModule, CountriesModule],
  controllers: [AiController],
  providers: [AiService, CountryToolsService],
})
export class AiModule {}
