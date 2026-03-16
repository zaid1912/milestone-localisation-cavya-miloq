import { ApiProperty } from '@nestjs/swagger';
import {
  IsArray,
  IsBoolean,
  IsOptional,
  IsString,
  ArrayMinSize,
} from 'class-validator';

export class CreateFileBasedCheckRunDto {
  @ApiProperty({ description: 'Name for this check run' })
  @IsString()
  runName: string;

  @ApiProperty({ description: 'Array of XLIFF file IDs to check' })
  @IsArray()
  @IsString({ each: true })
  selectedFileIds: string[];

  @ApiProperty({ description: 'Optional term list file ID', required: false })
  @IsOptional()
  @IsString()
  termListFileId?: string;

  @ApiProperty({ description: 'Selected check categories', required: false })
  @IsOptional()
  @IsArray()
  @IsString({ each: true })
  selectedCategories?: string[];

  @ApiProperty({
    description: 'Selected specific check types (at least one required)',
    example: ['inconsistency_in_target', 'email_mismatch'],
  })
  @IsArray()
  @ArrayMinSize(1, { message: 'At least one check type must be selected' })
  @IsString({ each: true })
  selectedCheckTypes: string[];
}

export class FileBasedCheckRunDto {
  id: string;
  projectId: string;
  userId: string;
  runName: string;
  selectedFileIds: string[];
  termListFileId?: string;
  selectedCategories: string[];
  selectedCheckTypes: string[];
  status: string;
  totalChecksFound: number;
  createdAt: Date;
  updatedAt: Date;
}

export class FileBasedQACheckDto {
  id: string;
  checkRunId: string;
  fileId: string;
  fileName?: string;
  segmentId: string;
  segmentOrder: number;
  checkCategory: string;
  checkType: string;
  severity: string;
  description: string;
  sourceText: string;
  targetText: string;
  expectedValue?: string;
  actualValue?: string;
  position?: number;
  context?: any;
  status: string;
  isConfirmed: boolean;
  reviewedBy?: string;
  reviewedAt?: Date;
  createdAt: Date;
  updatedAt: Date;
  comments?: FileBasedCheckCommentDto[];
}

export class FileBasedCheckCommentDto {
  id: string;
  checkId: string;
  userId: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}

export class UpdateFileBasedCheckConfirmationDto {
  @ApiProperty()
  @IsBoolean()
  isConfirmed: boolean;
}

export class BulkUpdateFileBasedCheckConfirmationDto {
  @ApiProperty({ type: [String] })
  @IsArray()
  @IsString({ each: true })
  checkIds: string[];

  @ApiProperty()
  @IsBoolean()
  isConfirmed: boolean;
}

export class CreateFileBasedCheckCommentDto {
  @ApiProperty()
  @IsString()
  content: string;
}

export class FileBasedCheckStatsDto {
  total: number;
  byCategory: Record<string, number>;
  bySeverity: Record<string, number>;
  byStatus: Record<string, number>;
  byFile: Array<{ fileId: string; fileName: string; count: number }>;
}
export class PaginatedFileBasedChecksDto {
  data: FileBasedQACheckDto[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export class UpdateFileBasedCheckStatusDto {
  @ApiProperty({ enum: ['pending', 'reviewed', 'ignored', 'false_positive'] })
  @IsString()
  status: string;
}
