import {
  BadRequestException,
  Body,
  Controller,
  Logger,
  Post,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { randomUUID } from 'crypto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { AIService } from '../ai-processing/ai.service';
import { PrismaService } from '../database/prisma.service';
import { GetUser } from '../auth/decorators/get-user.decorator';

@ApiTags('Style Guide')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('style-guide')
export class StyleGuideController {
  private readonly logger = new Logger(StyleGuideController.name);

  constructor(
    private readonly aiService: AIService,
    private readonly prisma: PrismaService,
  ) {}

  @Post('analyze')
  @ApiOperation({
    summary: 'Analyze an uploaded style guide and return auto-fill suggestions',
    description:
      'Accepts a PDF or DOCX style guide and returns four strings (tone, ' +
      'genderHandling, styleGuideHighlights, audience) suitable for ' +
      'pre-filling the Project Instructions form. The file is not stored. ' +
      'Token usage is recorded in style_guide_analyses for admin billing.',
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'Style guide (.pdf or .docx, max 10 MB)',
        },
        projectId: {
          type: 'string',
          description:
            'Optional project this auto-fill is for; used to attribute the cost.',
        },
      },
    },
  })
  @ApiResponse({
    status: 201,
    description: 'Auto-fill suggestions',
    schema: {
      type: 'object',
      properties: {
        tone: { type: 'string', maxLength: 350 },
        genderHandling: { type: 'string', maxLength: 350 },
        styleGuideHighlights: { type: 'string', maxLength: 500 },
        audience: { type: 'string', maxLength: 350 },
      },
    },
  })
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  async analyze(
    @UploadedFile() file: Express.Multer.File,
    @Body('projectId') projectId: string | undefined,
    @GetUser('id') userId: string,
  ) {
    if (!file) {
      throw new BadRequestException('Style guide file is required');
    }

    const { fields, usage } = await this.aiService.analyzeStyleGuide(file);

    try {
      await this.prisma.style_guide_analyses.create({
        data: {
          id: randomUUID(),
          userId,
          projectId: projectId || null,
          model: usage.model,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          costUSD: usage.costUSD,
        },
      });
    } catch (err) {
      this.logger.warn(
        `[style-guide] failed to record usage row: ${(err as Error).message}`,
      );
    }

    return fields;
  }
}
