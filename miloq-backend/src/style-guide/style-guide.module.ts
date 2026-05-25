import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module';
import { AIService } from '../ai-processing/ai.service';
import { AIProvidersService } from '../ai-providers/ai-providers.service';
import { PromptsService } from '../prompts/prompts.service';
import { StyleGuideController } from './style-guide.controller';

@Module({
  imports: [DatabaseModule],
  controllers: [StyleGuideController],
  providers: [AIService, AIProvidersService, PromptsService],
})
export class StyleGuideModule {}
