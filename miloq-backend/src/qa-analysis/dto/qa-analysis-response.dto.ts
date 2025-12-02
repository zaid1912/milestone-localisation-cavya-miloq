import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsString, IsNotEmpty, IsOptional } from 'class-validator';
import { Transform } from 'class-transformer';
import { AIProvider, SegmentStatus } from '@prisma/client';

export class QAAnalysisResponseDto {
  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  id: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  projectId: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  userId: string;

  @ApiProperty({ enum: AIProvider, example: 'claude' })
  aiProvider: AIProvider;

  @ApiProperty({
    example: 'Use formal language, avoid contractions',
    nullable: true,
  })
  styleGuide?: string;

  @ApiProperty({ example: 'formal, technical', nullable: true })
  toneInstruction?: string;

  @ApiProperty({ example: 'completed' })
  status: string;

  @ApiProperty({ example: 150 })
  totalSegments: number;

  @ApiProperty({ example: 120 })
  confirmedSegments: number;

  @ApiProperty({ example: 30 })
  issuesFound: number;

  @ApiProperty({ example: 5 })
  notSureCount: number;

  @ApiProperty({ example: 15000, nullable: true })
  claudeInputTokens?: number;

  @ApiProperty({ example: 3000, nullable: true })
  claudeOutputTokens?: number;

  @ApiProperty({ example: 12000, nullable: true })
  geminiInputTokens?: number;

  @ApiProperty({ example: 2500, nullable: true })
  geminiOutputTokens?: number;

  @ApiProperty({ example: '0.065000', nullable: true })
  totalCostUSD?: string;

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z' })
  createdAt: string;

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z' })
  updatedAt: string;
}

export class SegmentResultDto {
  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  id: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  qaAnalysisId: string;

  @ApiProperty({ example: 'seg_001' })
  segmentId: string;

  @ApiProperty({ example: 1 })
  segmentOrder: number;

  @ApiProperty({ example: 'Hello world' })
  sourceText: string;

  @ApiProperty({ example: 'Hola mundo' })
  targetText: string;

  @ApiProperty({ enum: SegmentStatus, example: 'NO' })
  result: SegmentStatus;

  @ApiProperty({
    example: 'Grammar issue; Inconsistent terminology',
    nullable: true,
  })
  reasons?: string;

  @ApiProperty({
    example: 'Hola, mundo',
    nullable: true,
  })
  suggestedFix?: string;

  @ApiProperty({ example: false })
  isConfirmed: boolean;

  @ApiProperty({
    example: '123e4567-e89b-12d3-a456-426614174000',
    nullable: true,
  })
  reviewedBy?: string;

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z', nullable: true })
  reviewedAt?: string;

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z' })
  createdAt: string;

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z' })
  updatedAt: string;

  @ApiProperty({
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string', example: '123e4567-e89b-12d3-a456-426614174000' },
        content: { type: 'string', example: 'This segment needs review' },
        userId: { type: 'string', example: '123e4567-e89b-12d3-a456-426614174000' },
        user: {
          type: 'object',
          properties: {
            id: { type: 'string', example: '123e4567-e89b-12d3-a456-426614174000' },
            name: { type: 'string', example: 'John Doe' },
            email: { type: 'string', example: 'john@example.com' },
            avatarUrl: { type: 'string', example: 'https://example.com/avatar.jpg', nullable: true },
          },
        },
        createdAt: { type: 'string', example: '2024-01-01T00:00:00.000Z' },
        updatedAt: { type: 'string', example: '2024-01-01T00:00:00.000Z' },
      },
    },
    nullable: true,
    description: 'Array of comments for this segment',
  })
  comments?: Array<{
    id: string;
    content: string;
    userId: string;
    user: {
      id: string;
      name: string;
      email: string;
      avatarUrl?: string;
    };
    createdAt: string;
    updatedAt: string;
  }>;
}

export class UpdateSegmentConfirmationDto {
  @ApiProperty({
    example: true,
    description: 'Whether to confirm or unconfirm the segment',
  })
  @Transform(({ value }) => {
    if (typeof value === 'string') {
      return value.toLowerCase() === 'true';
    }
    return Boolean(value);
  })
  @IsBoolean()
  isConfirmed: boolean;
}

export class UpdateSegmentTargetTextDto {
  @ApiProperty({
    example: 'Hola mundo actualizado',
    description: 'The new target text for the segment',
  })
  @IsString()
  @IsNotEmpty()
  targetText: string;
}

export class SegmentCommentDto {
  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  id: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  segmentId: string;

  @ApiProperty({ example: 'This segment needs review' })
  content: string;

  @ApiProperty({ example: '123e4567-e89b-12d3-a456-426614174000' })
  userId: string;

  @ApiProperty({
    type: 'object',
    properties: {
      id: { type: 'string', example: '123e4567-e89b-12d3-a456-426614174000' },
      name: { type: 'string', example: 'John Doe' },
      email: { type: 'string', example: 'john@example.com' },
      avatarUrl: { type: 'string', example: 'https://example.com/avatar.jpg', nullable: true },
    },
  })
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string;
  };

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z' })
  createdAt: string;

  @ApiProperty({ example: '2024-01-01T00:00:00.000Z' })
  updatedAt: string;
}

export class CreateSegmentCommentDto {
  @ApiProperty({
    example: 'This segment needs review',
    description: 'The comment content',
  })
  @IsString()
  @IsNotEmpty()
  content: string;
}

export class UpdateSegmentCommentDto {
  @ApiProperty({
    example: 'Updated comment content',
    description: 'The updated comment content',
  })
  @IsString()
  @IsNotEmpty()
  content: string;
}
