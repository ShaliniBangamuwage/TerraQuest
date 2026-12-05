import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { UsersController } from './users.controller';
import { UsersService } from './users.service';
import { PersonalDataController } from './personal-data.controller';
import { PersonalDataService } from './personal-data.service';

@Module({
  imports: [AuthModule],
  controllers: [UsersController, PersonalDataController],
  providers: [UsersService, PersonalDataService],
  exports: [UsersService, PersonalDataService],
})
export class UsersModule {}
