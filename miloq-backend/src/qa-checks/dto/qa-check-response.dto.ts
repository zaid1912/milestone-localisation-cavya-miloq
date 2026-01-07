import { CheckCategory, Severity, QACheckStatus } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsString,
  IsArray,
  IsNotEmpty,
  IsEnum,
  IsOptional,
  ArrayMinSize,
} from 'class-validator';

export class CheckCommentDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  checkId: string;

  @ApiProperty()
  userId: string;

  @ApiProperty()
  content: string;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;
}

export class QACheckDto {
  @ApiProperty()
  id: string;

  @ApiProperty()
  qaAnalysisId: string;

  @ApiProperty()
  segmentId: string;

  @ApiProperty()
  segmentOrder: number;

  @ApiProperty({ enum: CheckCategory })
  checkCategory: CheckCategory;

  @ApiProperty()
  checkType: string;

  @ApiProperty({ enum: Severity })
  severity: Severity;

  @ApiProperty()
  description: string;

  @ApiProperty()
  sourceText: string;

  @ApiProperty()
  targetText: string;

  @ApiProperty({ required: false })
  expectedValue?: string;

  @ApiProperty({ required: false })
  actualValue?: string;

  @ApiProperty({ required: false })
  position?: number;

  @ApiProperty({ required: false })
  context?: any;

  @ApiProperty({ enum: QACheckStatus })
  status: QACheckStatus;

  @ApiProperty()
  isConfirmed: boolean;

  @ApiProperty({ required: false })
  reviewedBy?: string;

  @ApiProperty({ required: false })
  reviewedAt?: Date;

  @ApiProperty()
  createdAt: Date;

  @ApiProperty()
  updatedAt: Date;

  @ApiProperty({ required: false, type: [CheckCommentDto] })
  comments?: CheckCommentDto[];
}

export class UpdateCheckStatusDto {
  @ApiProperty({ enum: ['pending', 'reviewed', 'ignored', 'false_positive'] })
  @IsEnum(QACheckStatus)
  status: QACheckStatus;
}

export class CheckStatsDto {
  @ApiProperty()
  total: number;

  @ApiProperty()
  byCategory: Record<CheckCategory, number>;

  @ApiProperty()
  bySeverity: Record<Severity, number>;

  @ApiProperty()
  byStatus: Record<QACheckStatus, number>;
}

export class UpdateCheckConfirmationDto {
  @ApiProperty({ description: 'Whether the check is confirmed' })
  @IsBoolean()
  isConfirmed: boolean;
}

export class BulkUpdateCheckConfirmationDto {
  @ApiProperty({ description: 'Array of check IDs to update', type: [String] })
  @IsArray()
  @IsString({ each: true })
  checkIds: string[];

  @ApiProperty({ description: 'Whether the checks are confirmed' })
  @IsBoolean()
  isConfirmed: boolean;
}

export class CreateCheckCommentDto {
  @ApiProperty({ description: 'Comment content' })
  @IsString()
  @IsNotEmpty()
  content: string;
}

export class RerunChecksDto {
  @ApiProperty({
    description:
      'Array of check categories to run. If not provided, all categories will be run.',
    enum: CheckCategory,
    isArray: true,
    required: false,
  })
  @IsArray()
  @IsEnum(CheckCategory, { each: true })
  @ArrayMinSize(1, { message: 'At least one category must be selected' })
  @IsOptional()
  categories?: CheckCategory[];

  @ApiProperty({
    description:
      'Array of specific check types to run (e.g., ["tag_count_mismatch", "number_value_mismatch"]). Takes precedence over categories if provided.',
    type: [String],
    required: false,
  })
  @IsArray()
  @IsString({ each: true })
  @ArrayMinSize(1, { message: 'At least one check type must be selected' })
  @IsOptional()
  checkTypes?: string[];
}

export class CheckMetadataDto {
  @ApiProperty({ description: 'Unique identifier for the check type' })
  checkType: string;

  @ApiProperty({
    enum: CheckCategory,
    description: 'Category this check belongs to',
  })
  category: CheckCategory;

  @ApiProperty({ description: 'Display name for the check' })
  displayName: string;

  @ApiProperty({ description: 'Detailed description of what this check does' })
  description: string;

  @ApiProperty({
    description: 'Tags for grouping and filtering',
    type: [String],
  })
  tags: string[];

  @ApiProperty({ enum: Severity, description: 'Default severity level' })
  severity: Severity;

  @ApiProperty({ description: 'Whether this check is enabled by default' })
  defaultEnabled: boolean;
}

export class GetCheckMetadataResponseDto {
  @ApiProperty({
    description: 'All available check metadata',
    type: [CheckMetadataDto],
  })
  checks: CheckMetadataDto[];

  @ApiProperty({
    description: 'All available categories',
    enum: CheckCategory,
    isArray: true,
  })
  categories: CheckCategory[];

  @ApiProperty({ description: 'All available tags', type: [String] })
  tags: string[];
}
