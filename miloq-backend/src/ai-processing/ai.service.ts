/* eslint-disable @typescript-eslint/no-unsafe-member-access */
/* eslint-disable @typescript-eslint/no-unsafe-assignment */
/* eslint-disable @typescript-eslint/no-unsafe-argument */
import {
  Injectable,
  Logger,
  HttpException,
  HttpStatus,
  BadRequestException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import * as mammoth from 'mammoth';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { ParsedXliffData } from '../files/file-validation.service';
import { AIProvidersService } from '../ai-providers/ai-providers.service';
import { PromptsService } from '../prompts/prompts.service';
import {
  assembleFinalResults,
  prefilterAndDedupeSegments,
} from './segment-prefilter';

export interface IndividualAIResult {
  result: 'YES' | 'NO' | 'SKIPPED';
  reasons?: string;
  details?: string;
  suggestedFix?: string;
}

export interface SegmentAnalysisResult {
  segmentId: string;
  result: 'YES' | 'NO' | 'SKIPPED' | 'NOT_SURE';
  reasons?: string;
  suggestedFix?: string;
  claudeResult: IndividualAIResult;
  geminiResult: IndividualAIResult;
}

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
  costUSD: number;
}

export interface QAAnalysisResult {
  segments: SegmentAnalysisResult[];
  totalSegments: number;
  confirmedSegments: number;
  issuesFound: number;
  notSureCount: number;
  tokenUsage: {
    claude?: TokenUsage;
    gemini?: TokenUsage;
    totalCostUSD: number;
  };
}

@Injectable()
export class AIService {
  private readonly logger = new Logger(AIService.name);
  private anthropic: Anthropic;
  private gemini: GoogleGenerativeAI;

  // Token tracking for current analysis
  private currentAnalysisTokens = {
    claude: { inputTokens: 0, outputTokens: 0, costUSD: 0 },
    gemini: { inputTokens: 0, outputTokens: 0, costUSD: 0 },
  };

  // Model-specific pricing per 1K tokens (divide per-million prices by 1000)
  private readonly PRICING_BY_MODEL: Record<
    string,
    { input: number; output: number }
  > = {
    // Claude Sonnet 4.5 (claude-sonnet-4-5-20250929)
    'claude-sonnet-4-5-20250929': {
      input: 0.003, // $3 per 1M tokens
      output: 0.015, // $15 per 1M tokens
    },
    // Claude Sonnet 3.5 (claude-sonnet-4-20250514) - using Sonnet 4 pricing from image
    'claude-sonnet-4-20250514': {
      input: 0.003, // $3 per 1M tokens
      output: 0.015, // $15 per 1M tokens
    },
    // Claude Haiku 4.5
    'claude-haiku-4-5-20251001': {
      input: 0.001, // $0.1 per 1M tokens
      output: 0.005, // $5 per 1M tokens
    },
    // Gemini 2.5 Flash
    'gemini-2.5-flash': {
      input: 0.0003, // $0.30 per 1M tokens (text/image/video)
      output: 0.0025, // $2.50 per 1M tokens
    },
    'gemini-2.0-flash-exp': {
      input: 0.0003, // $0.30 per 1M tokens (text/image/video)
      output: 0.0025, // $2.50 per 1M tokens
    },
    // Gemini 2.5 Flash Lite
    'gemini-2.5-flash-lite': {
      input: 0.0001, // $0.10 per 1M tokens (text/image/video)
      output: 0.0004, // $0.40 per 1M tokens
    },
  };

  // Fallback pricing for unknown models (use most conservative pricing)
  private readonly DEFAULT_PRICING = {
    claude: {
      input: 0.003, // Default to Sonnet pricing
      output: 0.015,
    },
    gemini: {
      input: 0.0003, // Default to Flash pricing
      output: 0.0025,
    },
  };

  constructor(
    private configService: ConfigService,
    private aiProvidersService: AIProvidersService,
    private promptsService: PromptsService,
  ) {
    const claudeApiKey = this.configService.get<string>('CLAUDE_API_KEY');
    const geminiApiKey = this.configService.get<string>('GEMINI_API_KEY');

    if (!claudeApiKey) {
      throw new Error(
        'CLAUDE_API_KEY must be defined in environment variables',
      );
    }

    if (!geminiApiKey) {
      throw new Error(
        'GEMINI_API_KEY must be defined in environment variables',
      );
    }

    this.anthropic = new Anthropic({
      apiKey: claudeApiKey,
    });

    this.gemini = new GoogleGenerativeAI(geminiApiKey);

    this.logger.log('AI services (Claude & Gemini) initialized');
  }

  private calculateCost(
    inputTokens: number,
    outputTokens: number,
    provider: 'claude' | 'gemini',
    modelName?: string,
  ): number {
    let pricing;

    // Try to get model-specific pricing first
    if (modelName && this.PRICING_BY_MODEL[modelName]) {
      pricing = this.PRICING_BY_MODEL[modelName];
      this.logger.log(`Using specific pricing for model: ${modelName}`);
    } else {
      // Fallback to default provider pricing
      pricing = this.DEFAULT_PRICING[provider];
      if (modelName) {
        this.logger.warn(
          `No specific pricing found for model ${modelName}, using default ${provider} pricing`,
        );
      }
    }

    const inputCost = (inputTokens / 1000) * pricing.input;
    const outputCost = (outputTokens / 1000) * pricing.output;
    return parseFloat((inputCost + outputCost).toFixed(6));
  }

  private resetTokenTracking(): void {
    this.currentAnalysisTokens = {
      claude: { inputTokens: 0, outputTokens: 0, costUSD: 0 },
      gemini: { inputTokens: 0, outputTokens: 0, costUSD: 0 },
    };
  }

  private addTokenUsage(
    provider: 'claude' | 'gemini',
    inputTokens: number,
    outputTokens: number,
    modelName?: string,
  ): void {
    this.currentAnalysisTokens[provider].inputTokens += inputTokens;
    this.currentAnalysisTokens[provider].outputTokens += outputTokens;
    this.currentAnalysisTokens[provider].costUSD += this.calculateCost(
      inputTokens,
      outputTokens,
      provider,
      modelName,
    );
  }

  private getTokenUsageSummary() {
    const claudeUsed =
      this.currentAnalysisTokens.claude.inputTokens > 0 ||
      this.currentAnalysisTokens.claude.outputTokens > 0;
    const geminiUsed =
      this.currentAnalysisTokens.gemini.inputTokens > 0 ||
      this.currentAnalysisTokens.gemini.outputTokens > 0;

    return {
      claude: claudeUsed ? this.currentAnalysisTokens.claude : undefined,
      gemini: geminiUsed ? this.currentAnalysisTokens.gemini : undefined,
      totalCostUSD:
        this.currentAnalysisTokens.claude.costUSD +
        this.currentAnalysisTokens.gemini.costUSD,
    };
  }

  async processQAAnalysis(
    xliffData: ParsedXliffData,
    glossaryPairs: Array<{ source: string; target: string }>,
    project: any,
    projectInstructions?: {
      projectContext?: string;
      tone?: string;
      genderHandling?: string;
      styleGuideHighlights?: string;
    },
    audience?: string,
    progressCallback?: (progress: number) => Promise<void>,
    tagParams?: Record<string, any>,
    userAiModeOverride?: string, // Optional: User's preferred AI mode (overrides global setting)
  ): Promise<QAAnalysisResult> {
    try {
      // Reset token tracking for this analysis
      this.resetTokenTracking();

      // Get current AI configuration from settings (or use user's preference)
      let mode: string;
      if (userAiModeOverride) {
        mode = userAiModeOverride;
        this.logger.log(`Using user's preferred AI mode: ${mode}`);
      } else {
        const aiConfig = await this.aiProvidersService.getCurrentAIConfig();
        mode = aiConfig.mode;
        this.logger.log(`Using global AI mode: ${mode}`);
      }

      this.logger.log(
        `Processing ${xliffData.segments.length} segments with AI mode: ${mode}`,
      );

      // Auto-flag empty-target and source==target rows, and deduplicate
      // identical (source,target) pairs, so the LLM is only billed for
      // segments that actually need judgment.
      const { prefilteredResults, uniqueForAI, duplicateOf } =
        prefilterAndDedupeSegments(xliffData.segments);
      const savedCalls = xliffData.segments.length - uniqueForAI.length;
      this.logger.log(
        `Prefilter: auto-flagged=${prefilteredResults.size}, duplicates=${duplicateOf.size}, sent to AI=${uniqueForAI.length} (saved ${savedCalls} segments)`,
      );

      let aiResults: SegmentAnalysisResult[] = [];

      if (uniqueForAI.length > 0) {
        // Build tag parameters from project instructions and audience
        const processedTagParams = this.buildTagParams(
          projectInstructions,
          audience,
          tagParams,
        );

        // Build batched prompts only for segments that actually need AI
        const aiXliffData: ParsedXliffData = {
          ...xliffData,
          segments: uniqueForAI,
        };
        const { prompts, segmentBatches } = await this.buildBatchPrompts(
          aiXliffData,
          glossaryPairs,
          project,
          projectInstructions,
          audience,
          20, // maxSegmentsPerBatch - aggressively reduced to avoid token limit
          processedTagParams,
        );

        this.logger.log(
          `Received ${prompts.length} prompts and ${segmentBatches.length} batches from buildBatchPrompts`,
        );

        if (mode === 'dual') {
          aiResults = await this.processDualAIBatched(
            prompts,
            segmentBatches,
            progressCallback,
          );
        } else if (
          mode === 'claude-sonnet' ||
          mode === 'claude-sonnet-4.5' ||
          mode === 'claude-haiku' ||
          mode === 'claude'
        ) {
          aiResults = await this.processSingleAIBatched(
            prompts,
            segmentBatches,
            'claude',
            progressCallback,
          );
        } else if (
          mode === 'gemini-flash' ||
          mode === 'gemini-3-flash-preview' ||
          mode === 'gemini-lite' ||
          mode === 'gemini'
        ) {
          aiResults = await this.processSingleAIBatched(
            prompts,
            segmentBatches,
            'gemini',
            progressCallback,
          );
        } else {
          throw new Error(`Unknown AI mode: ${mode}`);
        }
      } else if (progressCallback) {
        // No AI work needed — report completion immediately.
        await progressCallback(100);
      }

      const aiResultsByRepId = new Map<string, SegmentAnalysisResult>();
      for (const r of aiResults) aiResultsByRepId.set(r.segmentId, r);

      const segmentResults = assembleFinalResults(
        xliffData.segments,
        prefilteredResults,
        aiResultsByRepId,
        duplicateOf,
      );

      // Calculate statistics
      const confirmedCount = segmentResults.filter(
        (r) => r.result === 'YES',
      ).length;
      const issuesCount = segmentResults.filter(
        (r) => r.result === 'NO',
      ).length;
      const notSureCount = segmentResults.filter(
        (r) => r.result === 'NOT_SURE',
      ).length;

      const result: QAAnalysisResult = {
        segments: segmentResults,
        totalSegments: xliffData.segments.length,
        confirmedSegments: confirmedCount,
        issuesFound: issuesCount,
        notSureCount: notSureCount,
        tokenUsage: this.getTokenUsageSummary(),
      };

      this.logger.log(
        `AI processing (${mode}) completed: ${confirmedCount} confirmed, ${issuesCount} issues, ${notSureCount} not sure`,
      );
      return result;
    } catch (error: any) {
      console.error('AI processing failed:', error.message, error.stack);
      this.logger.error(`AI processing failed: ${error.message}`);
      throw new HttpException(
        `AI processing failed: ${error.message}`,
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }
  }

  private async processDualAIBatched(
    prompts: string[],
    segmentBatches: any[][],
    progressCallback?: (progress: number) => Promise<void>,
  ): Promise<SegmentAnalysisResult[]> {
    const allResults: SegmentAnalysisResult[] = [];

    this.logger.log(`Processing ${prompts.length} batches with dual AI`);

    for (let i = 0; i < prompts.length; i++) {
      this.logger.log(`Processing batch ${i + 1}/${prompts.length}`);

      // Process batch with both AI providers in parallel
      const [claudeResponse, geminiResponse] = await Promise.all([
        this.processWithClaude(prompts[i]).catch((error) => {
          console.error(
            `Claude processing failed for batch ${i + 1}:`,
            error.message,
          );
          throw error;
        }),
        this.processWithGemini(prompts[i]).catch((error) => {
          console.error(
            `Gemini processing failed for batch ${i + 1}:`,
            error.message,
          );
          throw error;
        }),
      ]);

      // Parse individual AI responses for this batch
      const claudeResults = this.parseIndividualAIResponse(
        claudeResponse,
        segmentBatches[i],
        'Claude',
      );
      const geminiResults = this.parseIndividualAIResponse(
        geminiResponse,
        segmentBatches[i],
        'Gemini',
      );

      // Apply consensus logic and combine results for this batch
      const batchResults = this.applyConsensusLogic(
        segmentBatches[i],
        claudeResults,
        geminiResults,
      );
      allResults.push(...batchResults);

      // Report progress after completing this batch
      if (progressCallback) {
        const progress = Math.round(((i + 1) / prompts.length) * 100);
        await progressCallback(progress);
      }
    }

    return allResults;
  }

  private async processSingleAIBatched(
    prompts: string[],
    segmentBatches: any[][],
    provider: 'claude' | 'gemini',
    progressCallback?: (progress: number) => Promise<void>,
  ): Promise<SegmentAnalysisResult[]> {
    const allResults: SegmentAnalysisResult[] = [];

    this.logger.log(`Processing ${prompts.length} batches with ${provider}`);

    for (let i = 0; i < prompts.length; i++) {
      this.logger.log(`Processing batch ${i + 1}/${prompts.length}`);

      let aiResponse: string;

      if (provider === 'claude') {
        aiResponse = await this.processWithClaude(prompts[i]);
      } else {
        aiResponse = await this.processWithGemini(prompts[i]);
      }

      // Parse AI response for this batch
      const aiResults = this.parseIndividualAIResponse(
        aiResponse,
        segmentBatches[i],
        provider === 'claude' ? 'Claude' : 'Gemini',
      );

      // Convert single AI results to SegmentAnalysisResult format for this batch
      const batchResults = segmentBatches[i].map((segment) => {
        const aiResult = aiResults.get(segment.segmentId) || {
          result: 'SKIPPED',
        };
        const emptyResult: IndividualAIResult = { result: 'SKIPPED' };

        return {
          segmentId: segment.segmentId,
          result: aiResult.result as 'YES' | 'NO' | 'SKIPPED' | 'NOT_SURE',
          reasons: aiResult.reasons,
          suggestedFix: aiResult.suggestedFix,
          claudeResult: provider === 'claude' ? aiResult : emptyResult,
          geminiResult: provider === 'gemini' ? aiResult : emptyResult,
        };
      });

      allResults.push(...batchResults);

      // Report progress after completing this batch
      if (progressCallback) {
        const progress = Math.round(((i + 1) / prompts.length) * 100);
        await progressCallback(progress);
      }
    }

    return allResults;
  }

  private async processDualAI(
    batchPrompt: string,
    segments: any[],
  ): Promise<SegmentAnalysisResult[]> {
    // Process with both AI providers in parallel
    const [claudeResponse, geminiResponse] = await Promise.all([
      this.processWithClaude(batchPrompt).catch((error) => {
        console.error('Claude processing failed:', error.message);
        throw error;
      }),
      this.processWithGemini(batchPrompt).catch((error) => {
        console.error('Gemini processing failed:', error.message);
        throw error;
      }),
    ]);

    // Parse individual AI responses
    const claudeResults = this.parseIndividualAIResponse(
      claudeResponse,
      segments,
      'Claude',
    );
    const geminiResults = this.parseIndividualAIResponse(
      geminiResponse,
      segments,
      'Gemini',
    );

    // Apply consensus logic and combine results
    return this.applyConsensusLogic(segments, claudeResults, geminiResults);
  }

  private async processSingleAI(
    batchPrompt: string,
    segments: any[],
    provider: 'claude' | 'gemini',
  ): Promise<SegmentAnalysisResult[]> {
    let aiResponse: string;

    if (provider === 'claude') {
      aiResponse = await this.processWithClaude(batchPrompt);
    } else {
      aiResponse = await this.processWithGemini(batchPrompt);
    }

    // Parse AI response
    const aiResults = this.parseIndividualAIResponse(
      aiResponse,
      segments,
      provider === 'claude' ? 'Claude' : 'Gemini',
    );

    // Convert single AI results to SegmentAnalysisResult format
    return segments.map((segment) => {
      const aiResult = aiResults.get(segment.segmentId) || {
        result: 'SKIPPED',
      };
      const emptyResult: IndividualAIResult = { result: 'SKIPPED' };

      return {
        segmentId: segment.segmentId,
        result: aiResult.result as 'YES' | 'NO' | 'SKIPPED' | 'NOT_SURE',
        reasons: aiResult.reasons,
        suggestedFix: aiResult.suggestedFix,
        claudeResult: provider === 'claude' ? aiResult : emptyResult,
        geminiResult: provider === 'gemini' ? aiResult : emptyResult,
      };
    });
  }

  private async buildBatchPrompts(
    xliffData: ParsedXliffData,
    glossaryPairs: Array<{ source: string; target: string }>,
    project: any,
    projectInstructions?: {
      projectContext?: string;
      tone?: string;
      genderHandling?: string;
      styleGuideHighlights?: string;
    },
    audience?: string,
    maxSegmentsPerBatch: number = 20,
    tagParams?: Record<string, any>,
  ): Promise<{ prompts: string[]; segmentBatches: any[][] }> {
    this.logger.log(
      `buildBatchPrompts called with maxSegmentsPerBatch: ${maxSegmentsPerBatch}, total segments: ${xliffData.segments.length}`,
    );
    const glossaryJson = JSON.stringify(glossaryPairs, null, 2);

    // Get the QA analysis prompt from database
    const prompt = await this.promptsService.getDefaultPrompt('qa-analysis');
    if (!prompt) {
      throw new Error('No default QA analysis prompt found in database');
    }

    // Determine batch size based on language type
    const isArabic = this.isArabicLanguage(xliffData.targetLanguage);
    const isRoman = this.isRomanLanguage(xliffData.targetLanguage);
    const isNonRoman = this.isNonRomanLanguage(xliffData.targetLanguage);

    let adjustedMaxSegmentsPerBatch: number;

    if (isArabic) {
      // Arabic requires the smallest batch size due to complexity and token usage
      adjustedMaxSegmentsPerBatch = 10;
      this.logger.log(
        `Arabic language detected (${xliffData.targetLanguage}), using batch size: ${adjustedMaxSegmentsPerBatch}`,
      );
    } else if (isNonRoman) {
      // Non-Roman languages (Chinese, Japanese, Korean, Thai, Hindi, etc.) use 15 segments
      adjustedMaxSegmentsPerBatch = 15;
      this.logger.log(
        `Non-Roman language detected (${xliffData.targetLanguage}), using batch size: ${adjustedMaxSegmentsPerBatch}`,
      );
    } else if (isRoman) {
      // Roman/Latin script languages can handle larger batches (120 segments)
      adjustedMaxSegmentsPerBatch = 80;
      this.logger.log(
        `Roman language detected (${xliffData.targetLanguage}), using batch size: ${adjustedMaxSegmentsPerBatch}`,
      );
    } else {
      // Fallback for unknown languages: use conservative batch size
      adjustedMaxSegmentsPerBatch = 15;
      this.logger.log(
        `Unknown language (${xliffData.targetLanguage}), using conservative batch size: ${adjustedMaxSegmentsPerBatch}`,
      );
    }

    // Estimate tokens for dynamic batch sizing
    const basePromptTokens = this.estimateTokens(prompt.prompt_text);
    const glossaryTokens = this.estimateTokens(glossaryJson);
    const avgSegmentTokens =
      xliffData.segments.length > 0
        ? this.estimateSegmentTokens(xliffData.segments[0])
        : 200; // fallback estimate

    // Calculate safe batch size (leaving 50% buffer for Claude's 200K limit)
    const maxTokensPerBatch = 100000; // 50% of 200K limit for safety
    const fixedTokens = basePromptTokens + glossaryTokens;
    const tokensPerSegment = avgSegmentTokens + 100; // +100 for formatting and safety
    const calculatedBatchSize = Math.floor(
      (maxTokensPerBatch - fixedTokens) / tokensPerSegment,
    );
    let safeBatchSize = Math.min(
      Math.max(calculatedBatchSize, 5),
      adjustedMaxSegmentsPerBatch,
    );

    // CRITICAL FIX: Reduce batch size significantly when glossary is present
    // Glossary validation responses are much longer (~5x) than simple YES/NO
    if (glossaryPairs.length > 0) {
      const glossaryAdjustedSize = Math.floor(safeBatchSize * 0.6); // Reduce by 40%
      this.logger.log(
        `Glossary detected (${glossaryPairs.length} terms): reducing batch size from ${safeBatchSize} to ${glossaryAdjustedSize}`,
      );
      safeBatchSize = Math.max(glossaryAdjustedSize, 5); // Minimum 5 segments
    }

    this.logger.log(
      `Token estimation: base=${basePromptTokens}, glossary=${glossaryTokens}, segment=${avgSegmentTokens}, calculated batch size=${calculatedBatchSize}, using=${safeBatchSize}`,
    );

    // Use the safeBatchSize (which respects language-based limits)
    const finalBatchSize = safeBatchSize;

    // Split segments into batches
    const segmentBatches: any[][] = [];
    for (let i = 0; i < xliffData.segments.length; i += finalBatchSize) {
      segmentBatches.push(xliffData.segments.slice(i, i + finalBatchSize));
    }

    this.logger.log(
      `Split ${xliffData.segments.length} segments into ${segmentBatches.length} batches of max ${finalBatchSize} segments`,
    );

    // Build prompts for each batch
    const prompts: string[] = [];
    for (const batch of segmentBatches) {
      // Build segments WITHOUT glossary (glossary will be added once to the prompt template)
      // IMPORTANT: Use format that AI should mimic in response (ID: result)
      const segmentsPrompts = batch
        .map((segment) => {
          return `ID: ${segment.segmentId}
Source: ${segment.sourceText}
Target: ${segment.targetText}`;
        })
        .join('\n\n---SEGMENT_SEPARATOR---\n\n');

      // Use the prompt from database and substitute variables
      // Include glossary ONCE per batch in the template variables
      const variables: any = {
        segmentsPrompts,
        glossaryPairsJson: glossaryJson, // Add glossary as a template variable
      };

      // Add variables based on existing tags
      if (tagParams?.Audience) variables.targetAudience = tagParams.Audience;
      if (tagParams?.Tone) variables.tone = tagParams.Tone;
      if (tagParams?.Gender) variables.gender = tagParams.Gender;
      if (tagParams?.Context) variables.context = tagParams.Context;
      if (tagParams?.Style) variables.styleGuideHighlights = tagParams.Style;

      const batchPrompt = await this.promptsService.getPromptWithVariables(
        'qa-analysis',
        variables,
        tagParams,
      );

      prompts.push(batchPrompt);

      // Log first prompt with glossary for debugging
      if (prompts.length === 1 && glossaryPairs.length > 0) {
        this.logger.log(
          `First prompt with ${glossaryPairs.length} glossary terms:`,
        );
        console.log('=== FIRST PROMPT WITH GLOSSARY ===');
        console.log(batchPrompt.substring(0, 2000));
        console.log('...');
        console.log(batchPrompt.substring(batchPrompt.length - 500));
        console.log('=== END FIRST PROMPT ===');
      }
    }
    this.logger.log(
      `buildBatchPrompts returning ${prompts.length} prompts for ${segmentBatches.length} batches`,
    );
    return { prompts, segmentBatches };
  }

  private async buildBatchPrompt(
    xliffData: ParsedXliffData,
    glossaryPairs: Array<{ source: string; target: string }>,
    project: any,
    projectInstructions?: {
      projectContext?: string;
      tone?: string;
      genderHandling?: string;
      styleGuideHighlights?: string;
    },
    audience?: string,
  ): Promise<string> {
    // Legacy method - use buildBatchPrompts instead
    const { prompts } = await this.buildBatchPrompts(
      xliffData,
      glossaryPairs,
      project,
      projectInstructions,
      audience,
      xliffData.segments.length, // Single batch
    );
    return prompts[0];
  }

  private async processWithClaude(prompt: string): Promise<string> {
    try {
      this.logger.log('Sending batch request to Claude AI...');

      // Admin-selected primary Claude provider (falls back to the legacy
      // "any provider whose key mentions claude" heuristic if nothing has
      // been explicitly selected yet in Settings).
      const claudeProvider =
        await this.aiProvidersService.getSelectedProvider('claude');

      // Fallback to a hardcoded default only if no provider row resolved
      // at all (e.g. a brand-new deployment with no ai_providers rows).
      let modelName = claudeProvider?.modelName || 'claude-sonnet-4-20250514';
      // Increase max tokens significantly for glossary-heavy responses
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
      let maxTokens = (claudeProvider?.config as any)?.maxTokens || 16000;
      // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
      let temperature = (claudeProvider?.config as any)?.temperature || 0.1;

      this.logger.log(`Using Claude model: ${modelName}`);
      this.logger.log(
        `Prompt length: ${prompt.length} characters, estimated ${Math.ceil(prompt.length / 3)} tokens`,
      );

      // Claude Opus 4.7+ and Claude Sonnet 5 reject a non-default
      // temperature outright (400 invalid_request_error: "`temperature`
      // is deprecated for this model"). Rather than hardcoding which
      // model IDs this applies to, react to the rejection and retry once
      // without temperature — same reasoning as the model-not-found
      // fallback below.
      const isTemperatureRejected = (error: unknown): boolean =>
        error instanceof Anthropic.BadRequestError &&
        typeof (error as any)?.message === 'string' &&
        (error as any).message.toLowerCase().includes('temperature');

      const createMessage = async (
        modelToUse: string,
        maxTokensToUse: number,
        temperatureToUse: number | undefined,
      ) => {
        try {
          return await this.anthropic.messages.create({
            model: modelToUse,
            max_tokens: maxTokensToUse,
            ...(temperatureToUse !== undefined
              ? { temperature: temperatureToUse }
              : {}),
            messages: [
              {
                role: 'user',
                content: prompt,
              },
            ],
          });
        } catch (error) {
          if (temperatureToUse !== undefined && isTemperatureRejected(error)) {
            this.logger.warn(
              `[MODEL_FALLBACK] Model "${modelToUse}" rejected the configured temperature (deprecated for this model). Retrying without it.`,
            );
            return await this.anthropic.messages.create({
              model: modelToUse,
              max_tokens: maxTokensToUse,
              messages: [
                {
                  role: 'user',
                  content: prompt,
                },
              ],
            });
          }
          throw error;
        }
      };

      let response;
      try {
        response = await createMessage(modelName, maxTokens, temperature);
      } catch (apiError: any) {
        // Anthropic rejects an invalid/retired model with a 404
        // (not_found_error). Rather than hardcoding which model IDs this
        // applies to, react to the provider's own rejection and retry
        // once against the admin-configured fallback for this vendor, if
        // any — otherwise the original error surfaces exactly as before.
        if (apiError instanceof Anthropic.NotFoundError) {
          const fallbackProvider =
            await this.aiProvidersService.getFallbackProvider('claude');
          if (!fallbackProvider) {
            throw apiError;
          }
          this.logger.warn(
            `[MODEL_FALLBACK] Primary Claude model "${modelName}" was rejected by Anthropic (likely deprecated/retired). Retrying with configured fallback "${fallbackProvider.modelName}".`,
          );
          modelName = fallbackProvider.modelName;
          // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
          maxTokens = (fallbackProvider.config as any)?.maxTokens || maxTokens;
          // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
          temperature =
            (fallbackProvider.config as any)?.temperature ?? temperature;
          response = await createMessage(modelName, maxTokens, temperature);
        } else {
          throw apiError;
        }
      }

      // Claude Sonnet 5 returns a leading `thinking` block ahead of the
      // text response even though this call never requests extended
      // thinking — the text block is no longer reliably at index 0, so
      // find it by type instead of assuming position.
      const result = response.content.find(
        (block): block is Anthropic.TextBlock => block.type === 'text',
      );
      if (result) {
        const inputTokens = response.usage.input_tokens;
        const outputTokens = response.usage.output_tokens;

        this.logger.log(
          `Claude AI batch response received - Input: ${inputTokens} tokens, Output: ${outputTokens} tokens`,
        );

        // Log response preview for debugging
        const responsePreview = result.text.substring(0, 500);
        const responseSuffix = result.text.length > 500 ? '...' : '';
        this.logger.log(
          `Claude response preview: ${responsePreview}${responseSuffix}`,
        );

        // Log full response in development/debugging
        console.log('=== FULL CLAUDE RESPONSE START ===');
        console.log(result.text);
        console.log('=== FULL CLAUDE RESPONSE END ===');

        // Track token usage with model name for accurate pricing
        this.addTokenUsage('claude', inputTokens, outputTokens, modelName);

        return result.text;
      } else {
        throw new Error('Unexpected response format from Claude AI');
      }
    } catch (error) {
      this.logger.error(`Claude API error: ${error.message}`);
      throw new Error(`Claude AI processing failed: ${error.message}`);
    }
  }

  private async processWithGemini(prompt: string): Promise<string> {
    try {
      this.logger.log('Sending batch request to Gemini AI...');

      // Admin-selected primary Gemini provider (falls back to the legacy
      // "any provider whose key mentions gemini" heuristic if nothing has
      // been explicitly selected yet in Settings).
      const geminiProvider =
        await this.aiProvidersService.getSelectedProvider('gemini');

      // Fallback to a hardcoded default only if no provider row resolved
      // at all (e.g. a brand-new deployment with no ai_providers rows).
      let modelName = geminiProvider?.modelName || 'gemini-2.5-flash';

      this.logger.log(`Using Gemini model: ${modelName}`);

      let result;
      try {
        const model = this.gemini.getGenerativeModel({ model: modelName });
        result = await model.generateContent(prompt);
      } catch (apiError: any) {
        // Google rejects an invalid/retired model with a 404. Same
        // reasoning as the Claude path: react to the rejection rather
        // than hardcoding model IDs, and retry once against the
        // admin-configured fallback for this vendor, if any.
        if (apiError?.status === 404) {
          const fallbackProvider =
            await this.aiProvidersService.getFallbackProvider('gemini');
          if (!fallbackProvider) {
            throw apiError;
          }
          this.logger.warn(
            `[MODEL_FALLBACK] Primary Gemini model "${modelName}" was rejected by Google (likely deprecated/retired). Retrying with configured fallback "${fallbackProvider.modelName}".`,
          );
          modelName = fallbackProvider.modelName;
          const fallbackModel = this.gemini.getGenerativeModel({
            model: modelName,
          });
          result = await fallbackModel.generateContent(prompt);
        } else {
          throw apiError;
        }
      }
      const response = result.response;

      this.logger.log('Gemini AI batch response received successfully');

      // Track token usage with model name for accurate pricing
      const usageMetadata = response.usageMetadata;
      const inputTokens = usageMetadata?.promptTokenCount || 0;
      const outputTokens = usageMetadata?.candidatesTokenCount || 0;
      this.addTokenUsage('gemini', inputTokens, outputTokens, modelName);

      return response.text();
    } catch (error) {
      this.logger.error(`Gemini API error: ${error.message}`);
      throw new Error(`Gemini AI processing failed: ${error.message}`);
    }
  }

  private parseIndividualAIResponse(
    aiResponse: string,
    segments: any[],
    providerName: string,
  ): Map<string, IndividualAIResult> {
    console.log(
      `Parsing ${providerName} response for ${segments.length} segments...`,
    );
    const results = new Map<string, IndividualAIResult>();
    const lines = aiResponse.split('\n').filter((line) => line.trim());

    console.log(`Total lines in response: ${lines.length}`);
    let matchedLines = 0;
    let skippedLines = 0;

    for (const line of lines) {
      // CRITICAL FIX: Handle both "segment_id: 12345: YES" and "12345: YES" formats
      // Claude may prefix with "segment_id: " when it sees that in the prompt
      let trimmedLine = line.trim();
      if (trimmedLine.startsWith('segment_id:')) {
        trimmedLine = trimmedLine.replace(/^segment_id:\s*/, '');
      }

      // Use non-greedy match anchored to known result keywords to support segment IDs
      // that contain colons (e.g. Phrase/Memsource format: "taskId:segmentNum: YES")
      const match = trimmedLine.match(
        /^(.+?):\s*(YES|SKIPPED|NOT_SURE|NO:.*)$/,
      );
      if (match) {
        matchedLines++;
        let segmentId = match[1].trim();
        // Handle Gemini returning SEGMENT_ID_ prefix
        if (segmentId.startsWith('SEGMENT_ID_')) {
          segmentId = segmentId.replace('SEGMENT_ID_', '');
        }
        const responseText = match[2].trim();

        let result: IndividualAIResult;

        if (responseText === 'YES') {
          result = { result: 'YES' };
        } else if (responseText === 'SKIPPED') {
          result = { result: 'SKIPPED' };
        } else if (responseText.startsWith('NO:')) {
          // Parse NO response: "NO: reasons=...; details=...; fix=..."
          const reasonsMatch = responseText.match(/reasons=([^;]+);/);
          const detailsMatch = responseText.match(/details=([^;]+);/);
          const fixMatch = responseText.match(/fix=(.+)$/);

          result = {
            result: 'NO',
            reasons: reasonsMatch ? reasonsMatch[1].trim() : 'Issues found',
            details: detailsMatch ? detailsMatch[1].trim() : '',
            suggestedFix: fixMatch ? fixMatch[1].trim() : '',
          };
        } else {
          // Fallback for unexpected format
          console.log(
            `[WARN] Unexpected response format for segment ${segmentId}: "${responseText.substring(0, 100)}"`,
          );
          result = { result: 'SKIPPED' };
        }

        results.set(segmentId, result);
      } else if (line.trim().length > 0) {
        skippedLines++;
        // Log non-matching lines for debugging
        if (skippedLines <= 5) {
          console.log(
            `[WARN] Line doesn't match expected format: "${line.substring(0, 100)}"`,
          );
        }
      }
    }

    console.log(
      `${providerName} parsing stats: ${matchedLines} matched, ${skippedLines} skipped lines`,
    );

    // Ensure all segments have results, add SKIPPED for missing ones
    const missingSegments: string[] = [];
    segments.forEach((segment) => {
      if (!results.has(segment.segmentId)) {
        results.set(segment.segmentId, { result: 'SKIPPED' });
        missingSegments.push(segment.segmentId);
      }
    });

    if (missingSegments.length > 0) {
      console.log(
        `[WARN] ${missingSegments.length} segments missing from AI response:`,
        missingSegments.slice(0, 10),
      );
    }

    console.log(
      `${providerName} parsed ${results.size} segment results (${missingSegments.length} defaulted to SKIPPED)`,
    );
    return results;
  }

  private applyConsensusLogic(
    segments: any[],
    claudeResults: Map<string, IndividualAIResult>,
    geminiResults: Map<string, IndividualAIResult>,
  ): SegmentAnalysisResult[] {
    console.log('Applying consensus logic...');
    const consensusResults: SegmentAnalysisResult[] = [];

    for (const segment of segments) {
      const segmentId = segment.segmentId;
      const claudeResult = claudeResults.get(segmentId) || {
        result: 'SKIPPED',
      };
      const geminiResult = geminiResults.get(segmentId) || {
        result: 'SKIPPED',
      };

      // Apply consensus logic:
      // - Both YES → YES
      // - Either NO → NO
      // - Both NO → NOT_SURE
      // - Any SKIPPED → Use the other's result, or SKIPPED if both
      let consensusResult: 'YES' | 'NO' | 'SKIPPED' | 'NOT_SURE';
      let consensusReasons: string | undefined;
      let consensusFix: string | undefined;

      if (claudeResult.result === 'YES' && geminiResult.result === 'YES') {
        consensusResult = 'YES';
      } else if (claudeResult.result === 'NO' && geminiResult.result === 'NO') {
        consensusResult = 'NOT_SURE';
        consensusReasons = `${claudeResult.reasons || 'Issues found'} | ${geminiResult.reasons || 'Issues found'}`;
        consensusFix = claudeResult.suggestedFix || geminiResult.suggestedFix;
      } else if (claudeResult.result === 'NO' || geminiResult.result === 'NO') {
        consensusResult = 'NO';
        const noResult =
          claudeResult.result === 'NO' ? claudeResult : geminiResult;
        consensusReasons = noResult.reasons || 'Issues found';
        consensusFix = noResult.suggestedFix;
      } else if (
        claudeResult.result === 'SKIPPED' &&
        geminiResult.result === 'SKIPPED'
      ) {
        consensusResult = 'SKIPPED';
      } else if (claudeResult.result === 'SKIPPED') {
        consensusResult = geminiResult.result;
        consensusReasons = geminiResult.reasons;
        consensusFix = geminiResult.suggestedFix;
      } else if (geminiResult.result === 'SKIPPED') {
        consensusResult = claudeResult.result;
        consensusReasons = claudeResult.reasons;
        consensusFix = claudeResult.suggestedFix;
      } else {
        // Default fallback
        consensusResult = 'SKIPPED';
      }

      consensusResults.push({
        segmentId,
        result: consensusResult,
        reasons: consensusReasons,
        suggestedFix: consensusFix,
        claudeResult,
        geminiResult,
      });
    }

    console.log(`Consensus applied to ${consensusResults.length} segments`);
    return consensusResults;
  }

  // Token estimation helper methods
  private estimateTokens(text: string): number {
    // More conservative estimation: ~3 characters per token (Claude tends to use more tokens)
    return Math.ceil(text.length / 3);
  }

  private estimateSegmentTokens(segment: any): number {
    const sourceTokens = this.estimateTokens(segment.sourceText || '');
    const targetTokens = this.estimateTokens(segment.targetText || '');
    const idTokens = this.estimateTokens(segment.segmentId || '');
    return sourceTokens + targetTokens + idTokens + 20; // +20 for labels and formatting
  }

  // Language detection helper methods
  private isArabicLanguage(languageCode: string): boolean {
    if (!languageCode) return false;

    const normalizedCode = languageCode.toLowerCase().trim();

    // Check for Arabic language codes (ISO 639-1: 'ar', and variants like 'ar-SA', 'ar-EG', etc.)
    return normalizedCode === 'ar' || normalizedCode.startsWith('ar-');
  }

  private isRomanLanguage(languageCode: string): boolean {
    if (!languageCode) return false;

    const normalizedCode = languageCode.toLowerCase().trim();

    // Extract base language code (e.g., 'en' from 'en-US')
    const baseCode = normalizedCode.split('-')[0];

    // List of Roman/Latin script languages (ISO 639-1 codes)
    const romanLanguages = new Set([
      'en', // English
      'es', // Spanish
      'fr', // French
      'de', // German
      'it', // Italian
      'pt', // Portuguese
      'nl', // Dutch
      'pl', // Polish
      'ro', // Romanian
      'cs', // Czech
      'sk', // Slovak
      'hu', // Hungarian
      'da', // Danish
      'sv', // Swedish
      'no', // Norwegian
      'fi', // Finnish
      'tr', // Turkish
      'id', // Indonesian
      'ms', // Malay
      'tl', // Tagalog
      'vi', // Vietnamese (uses Latin script with diacritics)
      'sq', // Albanian
      'hr', // Croatian
      'sl', // Slovenian
      'et', // Estonian
      'lv', // Latvian
      'lt', // Lithuanian
      'mt', // Maltese
      'ga', // Irish
      'cy', // Welsh
      'eu', // Basque
      'ca', // Catalan
      'gl', // Galician
      'af', // Afrikaans
      'sw', // Swahili
      'zu', // Zulu
      'xh', // Xhosa
      'sn', // Shona
      'st', // Sotho
      'rw', // Kinyarwanda
      'ny', // Chichewa
      'mg', // Malagasy
      'sm', // Samoan
      'to', // Tongan
      'fj', // Fijian
      'haw', // Hawaiian
      'is', // Icelandic
      'fo', // Faroese
      'lb', // Luxembourgish
    ]);

    return romanLanguages.has(baseCode);
  }

  private isNonRomanLanguage(languageCode: string): boolean {
    if (!languageCode) return false;

    const normalizedCode = languageCode.toLowerCase().trim();

    // Extract base language code
    const baseCode = normalizedCode.split('-')[0];

    // List of non-Roman script languages
    const nonRomanLanguages = new Set([
      'ar', // Arabic
      'he', // Hebrew
      'fa', // Persian (Farsi)
      'ur', // Urdu
      'ps', // Pashto
      'yi', // Yiddish
      'zh', // Chinese
      'ja', // Japanese
      'ko', // Korean
      'th', // Thai
      'lo', // Lao
      'my', // Burmese
      'km', // Khmer
      'ru', // Russian
      'uk', // Ukrainian
      'bg', // Bulgarian
      'sr', // Serbian (Cyrillic)
      'mk', // Macedonian
      'be', // Belarusian
      'kk', // Kazakh
      'ky', // Kyrgyz
      'tg', // Tajik
      'mn', // Mongolian
      'hi', // Hindi
      'bn', // Bengali
      'pa', // Punjabi
      'gu', // Gujarati
      'or', // Oriya
      'ta', // Tamil
      'te', // Telugu
      'kn', // Kannada
      'ml', // Malayalam
      'si', // Sinhala
      'ne', // Nepali
      'mr', // Marathi
      'sd', // Sindhi
      'as', // Assamese
      'ks', // Kashmiri
      'dz', // Dzongkha
      'bo', // Tibetan
      'am', // Amharic
      'ti', // Tigrinya
      'om', // Oromo
      'so', // Somali (can use both scripts, but often non-Roman)
      'el', // Greek
      'hy', // Armenian
      'ka', // Georgian
      'iu', // Inuktitut
      'chr', // Cherokee
    ]);

    return nonRomanLanguages.has(baseCode);
  }

  async analyzeStyleGuide(file: Express.Multer.File): Promise<{
    fields: {
      tone: string;
      genderHandling: string;
      styleGuideHighlights: string;
      audience: string;
    };
    usage: {
      model: string;
      inputTokens: number;
      outputTokens: number;
      costUSD: number;
    };
  }> {
    const model = 'claude-sonnet-4-5-20250929';
    if (!file || !file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('Style guide file appears to be empty');
    }

    const lowerName = (file.originalname || '').toLowerCase();
    const isPdf = lowerName.endsWith('.pdf');
    const isDocx = lowerName.endsWith('.docx');
    if (!isPdf && !isDocx) {
      throw new BadRequestException('Style guide must be a PDF or DOCX');
    }

    const promptRow = await this.promptsService.getDefaultPrompt(
      'style-guide-analysis',
    );
    if (!promptRow) {
      this.logger.error(
        'No active default prompt found for type style-guide-analysis',
      );
      throw new HttpException(
        'Style guide analysis is not configured. Contact admin.',
        HttpStatus.INTERNAL_SERVER_ERROR,
      );
    }

    let content: Anthropic.MessageParam['content'];
    if (isPdf) {
      content = [
        {
          type: 'document',
          source: {
            type: 'base64',
            media_type: 'application/pdf',
            data: file.buffer.toString('base64'),
          },
        },
        { type: 'text', text: promptRow.prompt_text },
      ];
    } else {
      const extracted = await mammoth.extractRawText({ buffer: file.buffer });
      const text = (extracted.value || '').trim();
      if (!text) {
        throw new BadRequestException(
          'Could not extract any text from this style guide',
        );
      }
      content = [
        {
          type: 'text',
          text: `${text}\n\n${promptRow.prompt_text}`,
        },
      ];
    }

    const tool = {
      name: 'auto_fill_instructions',
      description: 'Return extracted project instructions',
      input_schema: {
        type: 'object' as const,
        properties: {
          tone: { type: 'string', maxLength: 350 },
          genderHandling: { type: 'string', maxLength: 350 },
          styleGuideHighlights: { type: 'string', maxLength: 500 },
          audience: { type: 'string', maxLength: 350 },
        },
        required: [
          'tone',
          'genderHandling',
          'styleGuideHighlights',
          'audience',
        ],
      },
    };

    let response: Anthropic.Message;
    try {
      response = await this.anthropic.messages.create({
        model,
        max_tokens: 1024,
        tools: [tool],
        tool_choice: { type: 'tool', name: 'auto_fill_instructions' },
        messages: [{ role: 'user', content }],
      });
    } catch (err) {
      this.logger.error(
        `Claude call failed during style guide analysis: ${(err as Error).message}`,
      );
      throw new HttpException(
        'AI analysis failed. Please try again or fill the fields manually.',
        HttpStatus.BAD_GATEWAY,
      );
    }

    const toolUse = response.content.find(
      (block): block is Anthropic.ToolUseBlock => block.type === 'tool_use',
    );
    const input = toolUse?.input as
      | {
          tone?: unknown;
          genderHandling?: unknown;
          styleGuideHighlights?: unknown;
          audience?: unknown;
        }
      | undefined;
    if (
      !input ||
      typeof input.tone !== 'string' ||
      typeof input.genderHandling !== 'string' ||
      typeof input.styleGuideHighlights !== 'string' ||
      typeof input.audience !== 'string'
    ) {
      this.logger.error(
        `Claude returned malformed tool input: ${JSON.stringify(response.content)}`,
      );
      throw new HttpException(
        'AI analysis failed. Please try again or fill the fields manually.',
        HttpStatus.BAD_GATEWAY,
      );
    }

    const inputTokens = response.usage?.input_tokens ?? 0;
    const outputTokens = response.usage?.output_tokens ?? 0;
    const costUSD = this.calculateCost(
      inputTokens,
      outputTokens,
      'claude',
      model,
    );

    return {
      fields: {
        tone: this.fitToCap(input.tone, 350),
        genderHandling: this.fitToCap(input.genderHandling, 350),
        styleGuideHighlights: this.fitToCap(input.styleGuideHighlights, 500),
        audience: this.fitToCap(input.audience, 350),
      },
      usage: { model, inputTokens, outputTokens, costUSD },
    };
  }

  private fitToCap(text: string, cap: number): string {
    if (text.length <= cap) return text;
    const truncated = text.slice(0, cap);
    const half = Math.floor(cap * 0.5);

    const lastSentence = truncated.lastIndexOf('. ');
    if (lastSentence >= half) {
      return truncated.slice(0, lastSentence + 1).trimEnd();
    }
    const lastSpace = truncated.lastIndexOf(' ');
    if (lastSpace >= half) {
      return truncated.slice(0, lastSpace).trimEnd();
    }
    return truncated;
  }

  // Method to build tag parameters from project instructions
  private buildTagParams(
    projectInstructions?: {
      projectContext?: string;
      tone?: string;
      genderHandling?: string;
      styleGuideHighlights?: string;
    },
    audience?: string,
    additionalTagParams?: Record<string, any>,
  ): Record<string, any> {
    const tagParams: Record<string, any> = {};

    // Map project instruction fields to tag parameters
    if (projectInstructions?.projectContext?.trim()) {
      tagParams.Context = projectInstructions.projectContext.trim();
    }

    if (projectInstructions?.tone?.trim()) {
      tagParams.Tone = projectInstructions.tone.trim();
    }

    if (projectInstructions?.genderHandling?.trim()) {
      tagParams.Gender = projectInstructions.genderHandling.trim();
    }

    if (projectInstructions?.styleGuideHighlights?.trim()) {
      tagParams.Style = projectInstructions.styleGuideHighlights.trim();
    }

    if (audience?.trim()) {
      tagParams.Audience = audience.trim();
    }

    // Merge with any additional tag parameters
    if (additionalTagParams) {
      Object.assign(tagParams, additionalTagParams);
    }

    this.logger.log(`Built tag parameters: ${JSON.stringify(tagParams)}`);
    return tagParams;
  }
}
