import { CheckCategory, Severity, QACheckStatus } from '@prisma/client';
import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, IsArray, IsNotEmpty, IsEnum, IsOptional, ArrayMinSize } from 'class-validator';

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
    description: 'Array of check categories to run. If not provided, all categories will be run.',
    enum: CheckCategory,
    isArray: true,
    required: false
  })
  @IsArray()
  @IsEnum(CheckCategory, { each: true })
  @ArrayMinSize(1, { message: 'At least one category must be selected' })
  @IsOptional()
  categories?: CheckCategory[];
}
