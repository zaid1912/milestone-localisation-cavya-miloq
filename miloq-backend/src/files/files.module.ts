import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { FilesService } from './files.service';
import { FilesController } from './files.controller';
import { SupabaseModule } from '../supabase/supabase.module';
import { FileValidationService } from './file-validation.service';
import { AIService } from '../ai-processing/ai.service';
import { PrismaService } from '../database/prisma.service';
import { AIProvidersService } from '../ai-providers/ai-providers.service';
import { PromptsService } from '../prompts/prompts.service';
import { AuthModule } from '../auth/auth.module';

@Module({
  imports: [
    SupabaseModule,
    AuthModule,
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
  controllers: [FilesController],
  providers: [
    FilesService,
    FileValidationService,
    AIService,
    PrismaService,
    AIProvidersService,
    PromptsService,
  ],
  exports: [FilesService, FileValidationService],
})
export class FilesModule {}
