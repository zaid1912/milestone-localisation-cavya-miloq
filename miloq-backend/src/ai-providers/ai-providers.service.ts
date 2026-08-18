import { Injectable, BadRequestException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import Anthropic from '@anthropic-ai/sdk';
import { GoogleGenerativeAI } from '@google/generative-ai';
import { PrismaService } from '../database/prisma.service';
import { selectRate } from '../ai-processing/pricing';

export interface AIProvider {
  id: number;
  name: string;
  providerKey: string;
  description: string | null;
  modelName: string;
  isActive: boolean;
  config?: any;
}

export interface AppSettings {
  id: number;
  aiMode: string; // 'dual' | 'claude' | 'gemini'
  selectedClaudeId: number | null;
  selectedGeminiId: number | null;
  fallbackClaudeId: number | null;
  fallbackGeminiId: number | null;
  autoRunRulesChecks: boolean;
  /** Pre-flight spend gate; Prisma returns Decimal, hence the widened type. */
  costGateThresholdUsd?: unknown;
  estOutputTokensPerSegment?: unknown;
}

export type Vendor = 'claude' | 'gemini';

@Injectable()
export class AIProvidersService {
  // Used only to validate a candidate model when an admin adds a new
  // provider — the actual QA-analysis calls live in AIService, which has
  // its own clients built from the same env vars.
  private readonly anthropic: Anthropic;
  private readonly gemini: GoogleGenerativeAI;

  constructor(
    private readonly prisma: PrismaService,
    private readonly configService: ConfigService,
  ) {
    // Same required-env-var pattern AIService uses — throw at boot rather
    // than surfacing a confusing error the first time Add Provider is used.
    const claudeApiKey = this.configService.get<string>('CLAUDE_API_KEY');
    const geminiApiKey = this.configService.get<string>('GEMINI_API_KEY');
    if (!claudeApiKey) {
      throw new Error('CLAUDE_API_KEY must be defined in environment variables');
    }
    if (!geminiApiKey) {
      throw new Error('GEMINI_API_KEY must be defined in environment variables');
    }
    this.anthropic = new Anthropic({ apiKey: claudeApiKey });
    this.gemini = new GoogleGenerativeAI(geminiApiKey);
  }

  async getAllProviders(): Promise<AIProvider[]> {
    return await this.prisma.aIProviders.findMany({
      orderBy: { id: 'asc' },
    });
  }

  async getActiveProviders(): Promise<AIProvider[]> {
    return await this.prisma.aIProviders.findMany({
      where: { isActive: true },
      orderBy: { id: 'asc' },
    });
  }

  async getAppSettings(): Promise<AppSettings> {
    let settings = await this.prisma.appSettings.findFirst();

    // Create default settings if none exist
    if (!settings) {
      settings = await this.prisma.appSettings.create({
        data: { aiMode: 'dual' },
      });
    }

    return settings;
  }

  async updateAIMode(aiMode: string): Promise<AppSettings> {
    const settings = await this.getAppSettings();

    return await this.prisma.appSettings.update({
      where: { id: settings.id },
      data: { aiMode, updatedAt: new Date() },
    });
  }

  async updateAutoRunRulesChecks(
    autoRunRulesChecks: boolean,
  ): Promise<AppSettings> {
    const settings = await this.getAppSettings();

    return await this.prisma.appSettings.update({
      where: { id: settings.id },
      data: { autoRunRulesChecks, updatedAt: new Date() },
    });
  }

  // Get current AI configuration for processing
  async getCurrentAIConfig(): Promise<{
    mode: string;
    activeProviders: AIProvider[];
  }> {
    const settings = await this.getAppSettings();
    const activeProviders = await this.getActiveProviders();

    return {
      mode: settings.aiMode,
      activeProviders,
    };
  }

  /**
   * The admin-selected primary provider row for a vendor, or null if
   * nothing is explicitly selected yet. Falls back to "any active provider
   * whose key mentions the vendor" — the same heuristic AIService's
   * processWithClaude/processWithGemini used before this feature — only
   * when nothing has been explicitly picked, so existing deployments keep
   * working unchanged until an admin sets one via Settings.
   */
  async getSelectedProvider(vendor: Vendor): Promise<AIProvider | null> {
    const settings = await this.getAppSettings();
    const selectedId =
      vendor === 'claude'
        ? settings.selectedClaudeId
        : settings.selectedGeminiId;

    if (selectedId) {
      const provider = await this.prisma.aIProviders.findUnique({
        where: { id: selectedId },
      });
      if (provider) {
        return provider;
      }
      // Selected row no longer exists — fall through to the legacy
      // heuristic below rather than silently resolving to nothing.
    }

    const activeProviders = await this.getActiveProviders();
    return (
      activeProviders.find((p) =>
        p.providerKey.toLowerCase().includes(vendor),
      ) || null
    );
  }

  /**
   * The admin-configured fallback provider row for a vendor, or null if
   * none is configured — a normal, expected state, not an error.
   */
  async getFallbackProvider(vendor: Vendor): Promise<AIProvider | null> {
    const settings = await this.getAppSettings();
    const fallbackId =
      vendor === 'claude'
        ? settings.fallbackClaudeId
        : settings.fallbackGeminiId;

    if (!fallbackId) {
      return null;
    }

    return await this.prisma.aIProviders.findUnique({
      where: { id: fallbackId },
    });
  }

  /**
   * Resolves a display label for record-keeping (e.g. the "AI Provider"
   * column on a QA analysis) from an effective AI mode string. The admin
   * Settings mode selector only ever writes 'dual' | 'claude' | 'gemini'
   * into ai_mode now — the specific model is chosen separately via
   * primary/fallback provider selection — so a generic 'claude'/'gemini'
   * mode is expanded to the actual selected provider's key here to keep
   * the specific-model visibility that the old flat per-model mode list
   * used to provide. Any other value (e.g. 'dual', or a legacy specific
   * provider_key still set as a per-user preference) passes through
   * unchanged.
   */
  async resolveProviderLabel(mode: string): Promise<string> {
    if (mode !== 'claude' && mode !== 'gemini') {
      return mode;
    }
    const provider = await this.getSelectedProvider(mode);
    return provider?.providerKey ?? mode;
  }

  /**
   * Updates ai_mode and/or the primary/fallback provider selection in one
   * call. Rejects setting the same provider as both primary and fallback
   * for the same vendor.
   */
  async updateProviderSelection(dto: {
    aiMode?: string;
    selectedClaudeId?: number | null;
    selectedGeminiId?: number | null;
    fallbackClaudeId?: number | null;
    fallbackGeminiId?: number | null;
  }): Promise<AppSettings> {
    const settings = await this.getAppSettings();

    const nextSelectedClaudeId =
      dto.selectedClaudeId !== undefined
        ? dto.selectedClaudeId
        : settings.selectedClaudeId;
    const nextFallbackClaudeId =
      dto.fallbackClaudeId !== undefined
        ? dto.fallbackClaudeId
        : settings.fallbackClaudeId;
    if (
      nextSelectedClaudeId &&
      nextFallbackClaudeId &&
      nextSelectedClaudeId === nextFallbackClaudeId
    ) {
      throw new BadRequestException(
        'The Claude fallback must be a different provider from the selected primary.',
      );
    }

    const nextSelectedGeminiId =
      dto.selectedGeminiId !== undefined
        ? dto.selectedGeminiId
        : settings.selectedGeminiId;
    const nextFallbackGeminiId =
      dto.fallbackGeminiId !== undefined
        ? dto.fallbackGeminiId
        : settings.fallbackGeminiId;
    if (
      nextSelectedGeminiId &&
      nextFallbackGeminiId &&
      nextSelectedGeminiId === nextFallbackGeminiId
    ) {
      throw new BadRequestException(
        'The Gemini fallback must be a different provider from the selected primary.',
      );
    }

    // A provider can only be *newly* selected as primary/fallback if its model
    // is priced. Deliberately scoped to ids this request is actually changing:
    // validating the whole resulting config would let one pre-existing unpriced
    // provider block every unrelated settings edit (e.g. flipping aiMode).
    for (const id of [
      dto.selectedClaudeId,
      dto.fallbackClaudeId,
      dto.selectedGeminiId,
      dto.fallbackGeminiId,
    ]) {
      if (id === undefined || id === null) continue;
      const provider = await this.prisma.aIProviders.findUnique({
        where: { id },
        select: { modelName: true },
      });
      if (provider) await this.assertPriced(provider.modelName);
    }

    return await this.prisma.appSettings.update({
      where: { id: settings.id },
      data: {
        ...(dto.aiMode !== undefined ? { aiMode: dto.aiMode } : {}),
        ...(dto.selectedClaudeId !== undefined
          ? { selectedClaudeId: dto.selectedClaudeId }
          : {}),
        ...(dto.selectedGeminiId !== undefined
          ? { selectedGeminiId: dto.selectedGeminiId }
          : {}),
        ...(dto.fallbackClaudeId !== undefined
          ? { fallbackClaudeId: dto.fallbackClaudeId }
          : {}),
        ...(dto.fallbackGeminiId !== undefined
          ? { fallbackGeminiId: dto.fallbackGeminiId }
          : {}),
        updatedAt: new Date(),
      },
    });
  }

  /**
   * Toggles isActive on a provider row. Blocks deactivating a row that's
   * currently referenced as a primary or fallback selection anywhere in
   * app_settings — deactivating it out from under an active selection
   * would silently break QA analysis exactly the way this feature exists
   * to prevent.
   */
  async updateProviderStatus(
    id: number,
    isActive: boolean,
  ): Promise<AIProvider> {
    if (!isActive) {
      const settings = await this.getAppSettings();
      const referencedAs: string[] = [];
      if (settings.selectedClaudeId === id)
        referencedAs.push('the primary Claude provider');
      if (settings.selectedGeminiId === id)
        referencedAs.push('the primary Gemini provider');
      if (settings.fallbackClaudeId === id)
        referencedAs.push('the Claude fallback provider');
      if (settings.fallbackGeminiId === id)
        referencedAs.push('the Gemini fallback provider');
      if (referencedAs.length > 0) {
        throw new BadRequestException(
          `Cannot deactivate — this is currently set as ${referencedAs.join(' and ')}. Choose a different provider first.`,
        );
      }
    }

    return await this.prisma.aIProviders.update({
      where: { id },
      data: { isActive, updatedAt: new Date() },
    });
  }

  /**
   * Creates a new AI provider row after validating the candidate model
   * with a real, minimal API call to the actual vendor — catches a
   * typo'd/nonexistent model before it can ever be selected as primary or
   * fallback. provider_key is auto-derived from vendor + model name
   * (never admin-typed) so it always satisfies the substring-match
   * convention getSelectedProvider's legacy-heuristic fallback relies on.
   */
  async createProvider(dto: {
    name: string;
    vendor: Vendor;
    modelName: string;
    description?: string;
    temperature?: number;
    maxTokens?: number;
  }): Promise<AIProvider> {
    await this.validateModel(dto.vendor, dto.modelName);
    await this.assertPriced(dto.modelName);

    const providerKey = await this.generateProviderKey(
      dto.vendor,
      dto.modelName,
    );

    return await this.prisma.aIProviders.create({
      data: {
        name: dto.name,
        providerKey,
        description: dto.description ?? null,
        modelName: dto.modelName,
        isActive: true,
        config: {
          temperature: dto.temperature ?? 0.1,
          maxTokens: dto.maxTokens ?? 16000,
        },
      },
    });
  }

  private async generateProviderKey(
    vendor: Vendor,
    modelName: string,
  ): Promise<string> {
    const slug = modelName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '');
    const base = `${vendor}-${slug}`;
    let candidate = base;
    let suffix = 1;
    // provider_key is globally unique — disambiguate on the rare collision
    // (e.g. re-adding a previously-deactivated model under the same name).
    // eslint-disable-next-line no-await-in-loop
    while (
      await this.prisma.aIProviders.findUnique({
        where: { providerKey: candidate },
      })
    ) {
      suffix++;
      candidate = `${base}-${suffix}`;
    }
    return candidate;
  }

  /**
   * Refuse to put a model into rotation with no price.
   *
   * Cost is computed from the model_pricing table; a model with no covering
   * row would run and report an unknown cost. Catching that here — when an
   * admin adds or selects the model — keeps the runtime path free of a
   * decision it cannot make, and makes the gap loud instead of silent.
   */
  private async assertPriced(modelName: string): Promise<void> {
    const rows = await this.prisma.modelPricing.findMany({
      where: { modelName },
    });
    const rate = selectRate(
      rows.map((r) => ({
        inputPerMTok: Number(r.inputPerMTok),
        outputPerMTok: Number(r.outputPerMTok),
        cacheReadPerMTok:
          r.cacheReadPerMTok === null ? null : Number(r.cacheReadPerMTok),
        cacheWrite5mPerMTok:
          r.cacheWrite5mPerMTok === null ? null : Number(r.cacheWrite5mPerMTok),
        effectiveFrom: r.effectiveFrom,
        effectiveTo: r.effectiveTo,
      })),
      new Date(),
    );
    if (!rate) {
      throw new BadRequestException(
        `No pricing is configured for model "${modelName}". Add a model_pricing ` +
          `row covering today before using this model, otherwise its analyses ` +
          `would be recorded with an unknown cost.`,
      );
    }
  }

  private async validateModel(
    vendor: Vendor,
    modelName: string,
  ): Promise<void> {
    if (vendor === 'claude') {
      try {
        await this.anthropic.messages.create({
          model: modelName,
          max_tokens: 1,
          messages: [{ role: 'user', content: 'Hi' }],
        });
      } catch (error: any) {
        throw new BadRequestException(
          `Anthropic rejected "${modelName}": ${error?.message || 'unknown error'}`,
        );
      }
    } else {
      try {
        const model = this.gemini.getGenerativeModel({
          model: modelName,
          generationConfig: { maxOutputTokens: 1 },
        });
        await model.generateContent('Hi');
      } catch (error: any) {
        throw new BadRequestException(
          `Gemini rejected "${modelName}": ${error?.message || 'unknown error'}`,
        );
      }
    }
  }
}
