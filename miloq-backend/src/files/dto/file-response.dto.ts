import { ApiProperty } from '@nestjs/swagger';

export class FileResponseDto {
  @ApiProperty({
    description: 'File ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  id: string;

  @ApiProperty({
    description: 'Project ID',
    example: '456e7890-e89b-12d3-a456-426614174000',
  })
  projectId: string;

  @ApiProperty({
    description: 'User ID',
    example: '789e0123-e89b-12d3-a456-426614174000',
  })
  userId: string;

  @ApiProperty({
    description: 'File type',
    enum: ['xliff', 'termList', 'result', 'intermediate'],
    example: 'xliff',
  })
  type: string;

  @ApiProperty({
    description: 'File URL in Supabase storage',
    example:
      'https://supabase.co/storage/v1/object/public/files/xliff-file.xml',
  })
  fileUrl: string;

  @ApiProperty({
    description: 'File creation timestamp',
    example: '2024-01-01T00:00:00.000Z',
  })
  createdAt: Date;

  @ApiProperty({
    description: 'File last update timestamp',
    example: '2024-01-01T00:00:00.000Z',
  })
  updatedAt: Date;

  @ApiProperty({
    description: 'Associated project information',
    required: false,
    example: {
      id: '456e7890-e89b-12d3-a456-426614174000',
      title: 'Website Translation Project',
    },
  })
  project?: {
    id: string;
    title: string;
  };
}

export class XLIFFUploadResponseDto {
  @ApiProperty({
    description: 'Input file record (XLIFF file)',
    type: FileResponseDto,
  })
  inputFile: FileResponseDto;

  @ApiProperty({
    description: 'Result file record (AI analysis)',
    type: FileResponseDto,
    required: false,
  })
  resultFile?: FileResponseDto;

  @ApiProperty({
    description: 'AI analysis result in markdown format',
    required: false,
    example:
      '# Translation Quality Assessment\n\n## Overall Assessment\n\n## Segment Analysis\n\n## Recommendations',
  })
  aiResult?: string;

  @ApiProperty({
    description: 'Processing message',
    example: 'XLIFF file processed successfully with AI QA analysis',
  })
  message: string;

  @ApiProperty({
    description: 'Error message if AI processing failed',
    required: false,
    example: 'AI processing failed',
  })
  error?: string;
}
