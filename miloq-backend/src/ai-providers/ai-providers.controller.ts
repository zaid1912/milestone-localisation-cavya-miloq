import { Controller, Get, Put, Body, Param } from '@nestjs/common';
import { AIProvidersService } from './ai-providers.service';

@Controller('ai-providers')
export class AIProvidersController {
  constructor(private readonly aiProvidersService: AIProvidersService) {}

  @Get()
  async getAllProviders() {
    return await this.aiProvidersService.getAllProviders();
  }

  @Get('active')
  async getActiveProviders() {
    return await this.aiProvidersService.getActiveProviders();
  }

  @Put(':id/status')
  async updateProviderStatus(
    @Param('id') id: string,
    @Body('isActive') isActive: boolean,
  ) {
    return await this.aiProvidersService.updateProviderStatus(+id, isActive);
  }

  @Get('settings')
  async getAppSettings() {
    return await this.aiProvidersService.getAppSettings();
  }

  @Put('settings/ai-mode')
  async updateAIMode(@Body('aiMode') aiMode: string) {
    return await this.aiProvidersService.updateAIMode(aiMode);
  }

  @Put('settings/auto-run-rules-checks')
  async updateAutoRunRulesChecks(@Body('autoRunRulesChecks') autoRunRulesChecks: boolean) {
    return await this.aiProvidersService.updateAutoRunRulesChecks(autoRunRulesChecks);
  }

  @Get('config')
  async getCurrentConfig() {
    return await this.aiProvidersService.getCurrentAIConfig();
  }
}