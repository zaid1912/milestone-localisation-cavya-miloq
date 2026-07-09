import {
  Controller,
  Get,
  Put,
  Post,
  Body,
  Param,
  UseGuards,
  ForbiddenException,
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { AIProvidersService, Vendor } from './ai-providers.service';

// This controller previously had no authentication at all — every route,
// including "which AI provider is active," was reachable by anyone who
// could hit the backend URL. The only thing gating it was a frontend-only
// route guard on the Settings page. Adding real server-side admin auth
// here, matching the inline-check pattern already used elsewhere in this
// codebase (see ProjectsController) — there's no reusable AdminGuard/
// @Roles() decorator to lean on, so this follows the existing convention
// rather than introducing a new one.
@UseGuards(JwtAuthGuard)
@Controller('ai-providers')
export class AIProvidersController {
  constructor(private readonly aiProvidersService: AIProvidersService) {}

  private assertAdmin(role: string) {
    if (role !== 'admin') {
      throw new ForbiddenException('Admin role required');
    }
  }

  @Get()
  async getAllProviders(@GetUser('role') role: string) {
    this.assertAdmin(role);
    return await this.aiProvidersService.getAllProviders();
  }

  @Get('active')
  async getActiveProviders(@GetUser('role') role: string) {
    this.assertAdmin(role);
    return await this.aiProvidersService.getActiveProviders();
  }

  @Post()
  async createProvider(
    @GetUser('role') role: string,
    @Body()
    dto: {
      name: string;
      vendor: Vendor;
      modelName: string;
      description?: string;
      temperature?: number;
      maxTokens?: number;
    },
  ) {
    this.assertAdmin(role);
    return await this.aiProvidersService.createProvider(dto);
  }

  @Put(':id/status')
  async updateProviderStatus(
    @GetUser('role') role: string,
    @Param('id') id: string,
    @Body('isActive') isActive: boolean,
  ) {
    this.assertAdmin(role);
    return await this.aiProvidersService.updateProviderStatus(+id, isActive);
  }

  @Get('settings')
  async getAppSettings(@GetUser('role') role: string) {
    this.assertAdmin(role);
    return await this.aiProvidersService.getAppSettings();
  }

  @Put('settings/ai-mode')
  async updateAIMode(
    @GetUser('role') role: string,
    @Body('aiMode') aiMode: string,
  ) {
    this.assertAdmin(role);
    return await this.aiProvidersService.updateAIMode(aiMode);
  }

  @Put('settings/providers')
  async updateProviderSelection(
    @GetUser('role') role: string,
    @Body()
    dto: {
      aiMode?: string;
      selectedClaudeId?: number | null;
      selectedGeminiId?: number | null;
      fallbackClaudeId?: number | null;
      fallbackGeminiId?: number | null;
    },
  ) {
    this.assertAdmin(role);
    return await this.aiProvidersService.updateProviderSelection(dto);
  }

  @Put('settings/auto-run-rules-checks')
  async updateAutoRunRulesChecks(
    @GetUser('role') role: string,
    @Body('autoRunRulesChecks') autoRunRulesChecks: boolean,
  ) {
    this.assertAdmin(role);
    return await this.aiProvidersService.updateAutoRunRulesChecks(
      autoRunRulesChecks,
    );
  }

  @Get('config')
  async getCurrentConfig(@GetUser('role') role: string) {
    this.assertAdmin(role);
    return await this.aiProvidersService.getCurrentAIConfig();
  }
}
