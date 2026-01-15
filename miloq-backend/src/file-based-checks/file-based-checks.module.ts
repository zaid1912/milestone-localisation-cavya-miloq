import { Module } from '@nestjs/common';
import { FileBasedChecksController } from './file-based-checks.controller';
import { FileBasedChecksService } from './file-based-checks.service';
import { DatabaseModule } from '../database/database.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { FilesModule } from '../files/files.module';

@Module({
  imports: [DatabaseModule, SupabaseModule, FilesModule],
  controllers: [FileBasedChecksController],
  providers: [FileBasedChecksService],
  exports: [FileBasedChecksService],
})
export class FileBasedChecksModule {}
