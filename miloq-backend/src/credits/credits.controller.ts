import { Controller, Get, Param, UseGuards, Logger } from '@nestjs/common';
import { CreditsService } from './credits.service';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@Controller('credits')
export class CreditsController {
  private readonly logger = new Logger(CreditsController.name);

  constructor(private readonly creditsService: CreditsService) {}

  /**
   * Get credit balance for a user
   * GET /credits/:userId
   */
  @Get(':userId')
  @UseGuards(JwtAuthGuard)
  async getUserCredits(@Param('userId') userId: string) {
    this.logger.log(`Fetching credits for user ${userId}`);

    try {
      const credits = await this.creditsService.getUserCredits(userId);

      return {
        credits,
        userId,
      };
    } catch (error) {
      this.logger.error(`Failed to fetch credits for user ${userId}:`, error);
      throw error;
    }
  }

  /**
   * Get comprehensive credit and free analyses info
   * GET /credits/:userId/info
   */
  @Get(':userId/info')
  @UseGuards(JwtAuthGuard)
  async getUserCreditsInfo(@Param('userId') userId: string) {
    this.logger.log(`Fetching comprehensive credit info for user ${userId}`);

    try {
      const info = await this.creditsService.getUserFreeAnalysesInfo(userId);

      return {
        ...info,
        userId,
      };
    } catch (error) {
      this.logger.error(`Failed to fetch credit info for user ${userId}:`, error);
      throw error;
    }
  }
}
