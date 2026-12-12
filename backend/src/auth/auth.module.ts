import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { GoogleIdentityVerifier } from './google-identity-verifier';

@Module({
  imports: [JwtModule.register({})],
  controllers: [AuthController],
  providers: [AuthService, AuthGuard, GoogleIdentityVerifier],
  exports: [AuthGuard, AuthService, JwtModule],
})
export class AuthModule {}
