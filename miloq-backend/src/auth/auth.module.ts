import { Module, forwardRef, Global } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { SupabaseJwtStrategy } from './strategies/supabase-jwt.strategy';
import { SupabaseAuthService } from './supabase-auth.service';
import { EmailService } from '../common/services/email.service';
import { AIProvidersModule } from '../ai-providers/ai-providers.module';

@Global()
@Module({
  imports: [
    PassportModule,
    forwardRef(() => AIProvidersModule),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      useFactory: async (configService: ConfigService) => ({
        secret: configService.get<string>('JWT_SECRET'),
        signOptions: {
          expiresIn: configService.get<string>('JWT_EXPIRES_IN', '7d'),
        },
      }),
      inject: [ConfigService],
    }),
  ],
  controllers: [AuthController],
  providers: [
    AuthService,
    JwtStrategy,
    SupabaseJwtStrategy,
    SupabaseAuthService,
    EmailService,
  ],
  exports: [AuthService, SupabaseAuthService],
})
export class AuthModule {}
