import { ApiProperty } from '@nestjs/swagger';
import { IsString, IsOptional, IsInt, Min, Max, IsEnum } from 'class-validator';
import { ProjectStatus } from '@prisma/client';

export class CreateProjectDto {
  @ApiProperty({
    description: 'Project title (must be unique within your own projects)',
    example: 'Website Translation Project',
  })
  @IsString()
  title: string;

  @ApiProperty({
    description: 'Project description',
    example: 'Translation of company website from English to Spanish',
    required: false,
  })
  @IsOptional()
  @IsString()
  description?: string;

  @ApiProperty({
    description: 'Source language code',
    example: 'en-US',
    required: false,
  })
  @IsOptional()
  @IsString()
  sourceLanguage?: string;

  @ApiProperty({
    description: 'Target language code',
    example: 'es-ES', 
    required: false,
  })
  @IsOptional()
  @IsString()
  targetLanguage?: string;

  @ApiProperty({
    description: 'Client name',
    example: 'Acme Corp',
  })
  @IsString()
  clientName: string;

  @ApiProperty({
    description: 'Project status',
    enum: ProjectStatus,
    example: ProjectStatus.draft,
    default: ProjectStatus.draft,
    required: false,
  })
  @IsOptional()
  @IsEnum(ProjectStatus)
  status?: ProjectStatus;

  @ApiProperty({
    description: 'Project progress percentage',
    example: 0,
    default: 0,
    required: false,
  })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(100)
  progress?: number;

  @ApiProperty({
    description: 'Creator name',
    example: 'John Doe',
  })
  @IsString()
  creator: string;

  @ApiProperty({
    description: 'Project instructions in JSON format containing projectContext, tone, genderHandling, styleGuideHighlights, and audience',
    example: '{"projectContext":"for construction workers","tone":"informal","genderHandling":"be gender neutral","styleGuideHighlights":"use simple language","audience":"construction workers"}',
    required: false,
  })
  @IsOptional()
  @IsString()
  projectInstructions?: string;
}
