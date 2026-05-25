import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { DatabaseModule } from './database/database.module';
import { AuthModule } from './auth/auth.module';
import { ProjectsModule } from './projects/projects.module';
import { FilesModule } from './files/files.module';
import { SupabaseModule } from './supabase/supabase.module';
import { QAAnalysisModule } from './qa-analysis/qa-analysis.module';
import { ClientsModule } from './clients/clients.module';
import { AIProvidersModule } from './ai-providers/ai-providers.module';
import { PromptsModule } from './prompts/prompts.module';
import { QAChecksModule } from './qa-checks/qa-checks.module';
import { CrossFileConsistencyModule } from './cross-file-consistency/cross-file-consistency.module';
import { FileBasedChecksModule } from './file-based-checks/file-based-checks.module';
import { StyleGuideModule } from './style-guide/style-guide.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: process.env.NODE_ENV === 'production' ? undefined : '.env',
      ignoreEnvFile: process.env.NODE_ENV === 'production',
    }),
    SupabaseModule,
    DatabaseModule,
    AuthModule,
    ProjectsModule,
    FilesModule,
    QAAnalysisModule,
    QAChecksModule,
    CrossFileConsistencyModule,
    FileBasedChecksModule,
    StyleGuideModule,
    ClientsModule,
    AIProvidersModule,
    PromptsModule,
  ],
})
export class AppModule {}
