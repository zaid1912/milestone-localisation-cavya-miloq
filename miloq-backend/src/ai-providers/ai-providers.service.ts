import { Injectable } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';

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
  autoRunRulesChecks: boolean; // Whether to automatically run rules checks after QA analysis
}

@Injectable()
export class AIProvidersService {
  constructor(private readonly prisma: PrismaService) {}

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

  async updateProviderStatus(id: number, isActive: boolean): Promise<AIProvider> {
    return await this.prisma.aIProviders.update({
      where: { id },
      data: { isActive, updatedAt: new Date() },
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

  async updateAutoRunRulesChecks(autoRunRulesChecks: boolean): Promise<AppSettings> {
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
}