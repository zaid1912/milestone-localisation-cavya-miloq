import { Injectable, Logger, NotFoundException, HttpException, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

@Injectable()
export class CreditsService {
  private readonly logger = new Logger(CreditsService.name);
  private supabaseAdmin: SupabaseClient;

  constructor(private configService: ConfigService) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_AUTH_URL');
    const supabaseServiceKey = this.configService.get<string>('SUPABASE_AUTH_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseServiceKey) {
      this.logger.warn('Cavya Supabase credentials not configured - credit checks will be skipped');
      return;
    }

    this.supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    this.logger.log('Credits service initialized successfully');
  }

  /**
   * Deduct credits from Cavya user account for Miloq analysis
   * @param userId - Supabase user ID (from Cavya)
   * @param miloqAnalysisId - QA Analysis ID from Miloq
   * @param creditsToDeduct - Number of credits (default: 1)
   * @returns Remaining credits after deduction
   * @throws HttpException (402) if insufficient credits
   * @throws NotFoundException if user not found
   */
  async deductCreditsForAnalysis(
    userId: string,
    miloqAnalysisId: string,
    creditsToDeduct: number = 1,
  ): Promise<number> {
    if (!this.supabaseAdmin) {
      this.logger.warn('Credits service not configured - skipping credit deduction');
      return -1; // Indicate credits are not being tracked
    }

    try {
      this.logger.log(
        `Deducting ${creditsToDeduct} credit(s) for user ${userId}, analysis ${miloqAnalysisId}`,
      );

      const { data, error } = await this.supabaseAdmin.rpc(
        'deduct_credits_for_miloq_analysis',
        {
          p_user_id: userId,
          p_miloq_analysis_id: miloqAnalysisId,
          p_credits_to_deduct: creditsToDeduct,
        },
      );

      if (error) {
        this.logger.error(`Credit deduction failed: ${error.message}`, error);

        // Check for insufficient credits error
        if (error.message.includes('insufficient credits')) {
          throw new HttpException(
            'Insufficient credits to run QA analysis. Please purchase more credits in Cavya.',
            HttpStatus.PAYMENT_REQUIRED,
          );
        }

        // Check for user not found error
        if (error.message.includes('User not found')) {
          throw new NotFoundException('User not found. Please try logging in again.');
        }

        // Generic error
        throw new Error(`Credit deduction failed: ${error.message}`);
      }

      const result = data as { success: boolean; remaining_credits: number; deducted: number };

      if (!result || !result.success) {
        throw new Error('Credit deduction failed: Invalid response from database');
      }

      this.logger.log(
        `Credits deducted successfully. Deducted: ${result.deducted}, Remaining: ${result.remaining_credits}`,
      );

      return result.remaining_credits;
    } catch (error) {
      // Re-throw known exceptions
      if (error instanceof HttpException || error instanceof NotFoundException) {
        throw error;
      }

      // Log and wrap unexpected errors
      this.logger.error('Unexpected error during credit deduction:', error);
      throw new Error('Failed to process credit deduction. Please try again later.');
    }
  }

  /**
   * Check if user has sufficient credits (without deducting)
   * @param userId - Supabase user ID
   * @param requiredCredits - Number of credits required
   * @returns true if user has sufficient credits, false otherwise
   */
  async checkCredits(userId: string, requiredCredits: number = 1): Promise<boolean> {
    if (!this.supabaseAdmin) {
      this.logger.warn('Credits service not configured - skipping credit check');
      return true; // Allow operation if credits not configured
    }

    try {
      const { data, error } = await this.supabaseAdmin
        .from('user_meta')
        .select('credits')
        .eq('id', userId)
        .single();

      if (error || !data) {
        this.logger.warn(`Could not fetch credits for user ${userId}: ${error?.message}`);
        return false;
      }

      const hasEnoughCredits = data.credits >= requiredCredits;
      this.logger.log(
        `User ${userId} has ${data.credits} credits (requires ${requiredCredits}): ${hasEnoughCredits ? 'sufficient' : 'insufficient'}`,
      );

      return hasEnoughCredits;
    } catch (error) {
      this.logger.error('Error checking credits:', error);
      return false;
    }
  }

  /**
   * Get current credit balance for a user
   * @param userId - Supabase user ID
   * @returns Current credit balance, or -1 if credits not configured
   */
  async getUserCredits(userId: string): Promise<number> {
    if (!this.supabaseAdmin) {
      this.logger.warn('Credits service not configured');
      return -1;
    }

    try {
      const { data, error } = await this.supabaseAdmin
        .from('user_meta')
        .select('credits')
        .eq('id', userId)
        .single();

      if (error || !data) {
        this.logger.warn(`Could not fetch credits for user ${userId}: ${error?.message}`);
        throw new NotFoundException('User credit information not found');
      }

      this.logger.log(`User ${userId} has ${data.credits} credits`);
      return data.credits;
    } catch (error) {
      if (error instanceof NotFoundException) {
        throw error;
      }

      this.logger.error('Error fetching user credits:', error);
      throw new Error('Failed to fetch credit balance');
    }
  }
}
