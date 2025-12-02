import { Module } from '@nestjs/common';
import { QAChecksController } from './qa-checks.controller';
import { QAChecksService } from './qa-checks.service';
import { DatabaseModule } from '../database/database.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { FilesModule } from '../files/files.module';
import { HunspellService } from './services/hunspell.service';

@Module({
  imports: [DatabaseModule, SupabaseModule, FilesModule],
  controllers: [QAChecksController],
  providers: [QAChecksService, HunspellService],
  exports: [QAChecksService],
})
export class QAChecksModule {}
