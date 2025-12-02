import {
  Controller,
  Get,
  Put,
  Post,
  Param,
  Body,
  HttpException,
  HttpStatus,
  ParseIntPipe,
} from '@nestjs/common';
import { PromptsService } from './prompts.service';

export interface UpdatePromptDto {
  prompt_text: string;
  description: string;
  ai_summary?: string;
}

export interface GenerateSummaryDto {
  prompt_text: string;
}

@Controller('prompts')
export class PromptsController {
  constructor(private readonly promptsService: PromptsService) {}

  @Get()
  async getAllPrompts() {
    try {
      return await this.promptsService.getAllPrompts();
    } catch (error) {
      throw new HttpException(
        'Failed to fetch prompts',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get(':id')
  async getPromptById(@Param('id', ParseIntPipe) id: number) {
    try {
      const prompt = await this.promptsService.getPromptById(id);
      if (!prompt) {
        throw new HttpException('Prompt not found', HttpStatus.NOT_FOUND);
      }
      return prompt;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        'Failed to fetch prompt',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('type/:type')
  async getPromptsByType(@Param('type') type: string) {
    try {
      return await this.promptsService.getPromptsByType(type);
    } catch (error) {
      throw new HttpException(
        'Failed to fetch prompts by type',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Get('default/:type')
  async getDefaultPrompt(@Param('type') type: string) {
    try {
      const prompt = await this.promptsService.getDefaultPrompt(type);
      if (!prompt) {
        throw new HttpException(
          'Default prompt not found for type',
          HttpStatus.NOT_FOUND,
        );
      }
      return prompt;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        'Failed to fetch default prompt',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Put(':id')
  async updatePrompt(
    @Param('id', ParseIntPipe) id: number,
    @Body() updateData: UpdatePromptDto,
  ) {
    try {
      const updatedPrompt = await this.promptsService.updatePrompt(
        id,
        updateData,
      );
      if (!updatedPrompt) {
        throw new HttpException('Prompt not found', HttpStatus.NOT_FOUND);
      }
      return updatedPrompt;
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }
      throw new HttpException(
        'Failed to update prompt',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  @Post('generate-summary')
  async generateSummary(@Body() data: GenerateSummaryDto) {
    try {
      const summary = await this.promptsService.generateAISummary(data.prompt_text);
      return { summary };
    } catch (error) {
      throw new HttpException(
        'Failed to generate summary',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }
}