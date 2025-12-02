import { Module } from '@nestjs/common';
import { CrossFileConsistencyController } from './cross-file-consistency.controller';
import { CrossFileConsistencyService } from './cross-file-consistency.service';
import { DatabaseModule } from '../database/database.module';
import { SupabaseModule } from '../supabase/supabase.module';
import { FilesModule } from '../files/files.module';

@Module({
  imports: [DatabaseModule, SupabaseModule, FilesModule],
  controllers: [CrossFileConsistencyController],
  providers: [CrossFileConsistencyService],
  exports: [CrossFileConsistencyService],
})
export class CrossFileConsistencyModule {}
