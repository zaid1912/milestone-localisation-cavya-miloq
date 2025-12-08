import { Module, forwardRef } from '@nestjs/common';
import { QAAnalysisController } from './qa-analysis.controller';
import { QAAnalysisService } from './qa-analysis.service';
import { DatabaseModule } from '../database/database.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { AIService } from '../ai-processing/ai.service';
import { FileValidationService } from '../files/file-validation.service';
import { AIProvidersService } from '../ai-providers/ai-providers.service';
import { PromptsService } from '../prompts/prompts.service';
import { QAChecksModule } from '../qa-checks/qa-checks.module';
import { AuthModule } from '../auth/auth.module';
import { CreditsModule } from '../credits/credits.module';

@Module({
  imports: [DatabaseModule, SupabaseModule, forwardRef(() => QAChecksModule), forwardRef(() => AuthModule), CreditsModule],
  controllers: [QAAnalysisController],
  providers: [QAAnalysisService, AIService, FileValidationService, AIProvidersService, PromptsService],
  exports: [QAAnalysisService],
})
export class QAAnalysisModule {}
