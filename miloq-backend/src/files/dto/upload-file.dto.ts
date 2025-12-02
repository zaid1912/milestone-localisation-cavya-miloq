import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsNotEmpty, IsUUID, IsOptional } from 'class-validator';

export class ProjectInstructionsDto {
  @ApiProperty({
    description: 'Project context and background information (optional)',
    example: 'Medical device user manual translation for FDA submission',
    required: false,
  })
  @IsOptional()
  @IsString({ message: 'Project context must be a string' })
  projectContext?: string;

  @ApiProperty({
    description: 'Tone instructions for the translation (optional)',
    example: 'formal, technical, conversational',
    required: false,
  })
  @IsOptional()
  @IsString({ message: 'Tone must be a string' })
  tone?: string;

  @ApiProperty({
    description: 'Guidelines for handling gender-specific language (optional)',
    example:
      'Use gender-neutral language where possible, follow local conventions',
    required: false,
  })
  @IsOptional()
  @IsString({ message: 'Gender handling must be a string' })
  genderHandling?: string;

  @ApiProperty({
    description: 'Key style guide points and specific requirements (optional)',
    example:
      'Follow FDA terminology standards, maintain consistency with brand guidelines',
    required: false,
  })
  @IsOptional()
  @IsString({ message: 'Style guide highlights must be a string' })
  styleGuideHighlights?: string;
}

export class UploadFileDto {
  @ApiProperty({
    description: 'Project ID to associate the files with',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @IsUUID('4', { message: 'Project ID must be a valid UUID' })
  @IsNotEmpty({ message: 'Project ID is required' })
  projectId: string;

  @ApiProperty({
    description:
      'Structured project instructions for AI analysis (optional) - can be JSON string or object',
    oneOf: [
      { type: 'string' },
      { $ref: '#/components/schemas/ProjectInstructionsDto' },
    ],
    required: false,
  })
  @IsOptional()
  projectInstructions?: ProjectInstructionsDto | string;

  @ApiProperty({
    description: 'Target audience for the translations (optional)',
    example: 'Healthcare professionals, general public, technical users',
    required: false,
  })
  @IsOptional()
  @IsString({ message: 'Audience must be a string' })
  audience?: string;
}

export class XLIFFUploadResponseDto {
  @ApiProperty({
    description: 'Success status',
    example: true,
  })
  success: boolean;

  @ApiProperty({
    description: 'AI processing result in markdown format',
    example:
      '# Translation Quality Analysis\n\n## Issues Found\n\n1. **Segment 1**: Grammar issue...',
  })
  aiResult: string;

  @ApiProperty({
    description: 'Uploaded files information',
    type: 'array',
    items: {
      type: 'object',
      properties: {
        id: { type: 'string' },
        fileName: { type: 'string' },
        type: { type: 'string' },
        fileUrl: { type: 'string' },
      },
    },
  })
  files: Array<{
    id: string;
    fileName: string;
    type: string;
    fileUrl: string;
  }>;
}
