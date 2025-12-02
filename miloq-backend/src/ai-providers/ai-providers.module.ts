import { Module } from '@nestjs/common';
import { AIProvidersController } from './ai-providers.controller';
import { AIProvidersService } from './ai-providers.service';
import { PrismaService } from '../database/prisma.service';

@Module({
  controllers: [AIProvidersController],
  providers: [AIProvidersService, PrismaService],
  exports: [AIProvidersService],
})
export class AIProvidersModule {}