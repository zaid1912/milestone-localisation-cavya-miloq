import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import Anthropic from '@anthropic-ai/sdk';
import { ConfigService } from '@nestjs/config';

export interface Prompt {
  id: number;
  name: string;
  description: string;
  prompt_text: string;
  type: string;
  required_variables: string[];
  required_tags: string[];
  summarizable: boolean;
  ai_summary?: string;
  is_active: boolean;
  is_default: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface UpdatePromptDto {
  prompt_text: string;
  description: string;
  ai_summary?: string;
}

@Injectable()
export class PromptsService {
  private readonly logger = new Logger(PromptsService.name);
  private anthropic: Anthropic;

  constructor(
    private prisma: PrismaService,
    private configService: ConfigService,
  ) {
    const claudeApiKey = this.configService.get<string>('CLAUDE_API_KEY');
    if (claudeApiKey) {
      this.anthropic = new Anthropic({
        apiKey: claudeApiKey,
      });
    }
  }

  async getAllPrompts(): Promise<Prompt[]> {
    try {
      const prompts = await this.prisma.$queryRaw<Prompt[]>`
        SELECT 
          id,
          name,
          description,
          prompt_text,
          type,
          required_variables,
          required_tags,
          summarizable,
          ai_summary,
          is_active,
          is_default,
          created_at,
          updated_at
        FROM prompts 
        WHERE is_active = true 
        ORDER BY is_default DESC, type, name
      `;

      this.logger.log(`Fetched ${prompts.length} active prompts`);
      return prompts;
    } catch (error) {
      this.logger.error('Failed to fetch prompts:', error);
      throw error;
    }
  }

  async getPromptById(id: number): Promise<Prompt | null> {
    try {
      const result = await this.prisma.$queryRaw<Prompt[]>`
        SELECT 
          id,
          name,
          description,
          prompt_text,
          type,
          required_variables,
          required_tags,
          summarizable,
          ai_summary,
          is_active,
          is_default,
          created_at,
          updated_at
        FROM prompts 
        WHERE id = ${id}
      `;

      const prompt = result[0] || null;
      this.logger.log(
        `Fetched prompt with ID ${id}: ${prompt ? 'found' : 'not found'}`,
      );
      return prompt;
    } catch (error) {
      this.logger.error(`Failed to fetch prompt with ID ${id}:`, error);
      throw error;
    }
  }

  async getPromptsByType(type: string): Promise<Prompt[]> {
    try {
      const prompts = await this.prisma.$queryRaw<Prompt[]>`
        SELECT 
          id,
          name,
          description,
          prompt_text,
          type,
          required_variables,
          required_tags,
          summarizable,
          ai_summary,
          is_active,
          is_default,
          created_at,
          updated_at
        FROM prompts 
        WHERE type = ${type} AND is_active = true
        ORDER BY is_default DESC, name
      `;

      this.logger.log(`Fetched ${prompts.length} prompts for type ${type}`);
      return prompts;
    } catch (error) {
      this.logger.error(`Failed to fetch prompts for type ${type}:`, error);
      throw error;
    }
  }

  async getDefaultPrompt(type: string): Promise<Prompt | null> {
    try {
      const result = await this.prisma.$queryRaw<Prompt[]>`
        SELECT 
          id,
          name,
          description,
          prompt_text,
          type,
          required_variables,
          required_tags,
          summarizable,
          ai_summary,
          is_active,
          is_default,
          created_at,
          updated_at
        FROM prompts 
        WHERE type = ${type} AND is_default = true AND is_active = true
        LIMIT 1
      `;

      const prompt = result[0] || null;
      this.logger.log(
        `Fetched default prompt for type ${type}: ${prompt ? 'found' : 'not found'}`,
      );
      return prompt;
    } catch (error) {
      this.logger.error(
        `Failed to fetch default prompt for type ${type}:`,
        error,
      );
      throw error;
    }
  }

  async updatePrompt(
    id: number,
    updateData: UpdatePromptDto,
  ): Promise<Prompt | null> {
    try {
      const result = await this.prisma.$queryRaw<Prompt[]>`
        UPDATE prompts 
        SET 
          description = ${updateData.description},
          prompt_text = ${updateData.prompt_text},
          ai_summary = ${updateData.ai_summary || null},
          updated_at = NOW()
        WHERE id = ${id}
        RETURNING 
          id,
          name,
          description,
          prompt_text,
          type,
          required_variables,
          required_tags,
          summarizable,
          ai_summary,
          is_active,
          is_default,
          created_at,
          updated_at
      `;

      const updatedPrompt = result[0] || null;
      this.logger.log(
        `Updated prompt with ID ${id}: ${updatedPrompt ? 'success' : 'not found'}`,
      );
      return updatedPrompt;
    } catch (error) {
      this.logger.error(`Failed to update prompt with ID ${id}:`, error);
      throw error;
    }
  }

  // Method to get the prompt text with variables substituted and tags processed
  async getPromptWithVariables(
    type: string,
    variables: Record<string, string>,
    tagParams?: Record<string, any>,
  ): Promise<string> {
    try {
      const prompt = await this.getDefaultPrompt(type);
      if (!prompt) {
        throw new Error(`No default prompt found for type: ${type}`);
      }

      let promptText = prompt.prompt_text;
      // Process conditional tags using variables to determine inclusion
      promptText = this.processConditionalTags(promptText, variables);

      // Replace variables in the format ${variableName}
      for (const [key, value] of Object.entries(variables)) {
        const regex = new RegExp(`\\$\\{${key}\\}`, 'g');
        promptText = promptText.replace(regex, value);
      }
      // Check for any remaining unreplaced variables
      const unreplacedMatches = promptText.match(/\$\{[^}]+\}/g);
      if (unreplacedMatches) {
        this.logger.warn(
          `Unreplaced variables found in prompt: ${unreplacedMatches.join(', ')}`,
        );
      }

      return promptText;
    } catch (error) {
      this.logger.error(
        `Failed to get prompt with variables for type ${type}:`,
        error,
      );
      throw error;
    }
  }

  // Method to process conditional tag blocks
  processConditionalTags(text: string, variables: Record<string, any>): string {
    let processedText = text;

    // Find all tag blocks in format <TagName>content</TagName>
    const tagBlockRegex = /<([A-Za-z][A-Za-z0-9_]*?)>([\s\S]*?)<\/\1>/g;

    processedText = processedText.replace(
      tagBlockRegex,
      (match, tagName, content) => {
        // Include the content if the variable for this tag is provided and truthy
        if (variables[tagName]) {
          this.logger.log(`Including content for tag: ${tagName}`);
          return content;
        }
        // Remove the entire block if variable is not provided or falsy
        this.logger.log(`Excluding content for tag: ${tagName}`);
        return '';
      },
    );

    return processedText;
  }

  async generateAISummary(promptText: string): Promise<string> {
    try {
      if (!this.anthropic) {
        throw new Error('Claude API key not configured');
      }

      this.logger.log('Generating AI summary for prompt...');

      const response = await this.anthropic.messages.create({
        model: 'claude-sonnet-4-20250514',
        max_tokens: 1000,
        temperature: 0.3,
        messages: [
          {
            role: 'user',
            content: `Please analyze the following AI prompt and create a concise summary that explains:
1. What the prompt does
2. Key rules and criteria it applies
3. The expected input and output format

Prompt to analyze:
${promptText}

Please provide a clear, professional summary in 2-3 paragraphs that would help users understand what this prompt accomplishes.`,
          },
        ],
      });

      const result = response.content[0];
      if (result.type === 'text') {
        this.logger.log('AI summary generated successfully');
        return result.text;
      } else {
        throw new Error('Unexpected response format from Claude AI');
      }
    } catch (error) {
      this.logger.error(`Failed to generate AI summary: ${error.message}`);
      throw new Error(`AI summary generation failed: ${error.message}`);
    }
  }
}
