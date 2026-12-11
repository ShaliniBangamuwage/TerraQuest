import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { FreeProvidersController } from './free-providers.controller';
import { FreeProvidersService } from './free-providers.service';

@Module({
  imports: [AuthModule],
  controllers: [FreeProvidersController],
  providers: [FreeProvidersService],
})
export class FreeProvidersModule {}
