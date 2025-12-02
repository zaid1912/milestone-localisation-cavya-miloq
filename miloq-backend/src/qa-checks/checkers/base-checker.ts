import { CheckCategory, Severity } from '@prisma/client';
import { SegmentData, CheckResult } from '../types/check-result.interface';

export abstract class BaseChecker {
  protected abstract checkCategory: CheckCategory;
  protected abstract checkName: string;

  /**
   * Run all checks for this checker type
   * @param segments Array of segment data to check
   * @returns Array of check results
   */
  abstract check(segments: SegmentData[]): Promise<CheckResult[]>;

  /**
   * Helper method to create a check result
   */
  protected createCheckResult(
    segment: SegmentData,
    checkType: string,
    description: string,
    severity: Severity = 'warning',
    options?: {
      expectedValue?: string;
      actualValue?: string;
      position?: number;
      context?: Record<string, any>;
    }
  ): CheckResult {
    return {
      segmentId: segment.segmentId,
      segmentOrder: segment.segmentOrder,
      checkCategory: this.checkCategory,
      checkType,
      severity,
      description,
      sourceText: segment.sourceText,
      targetText: segment.targetText,
      expectedValue: options?.expectedValue,
      actualValue: options?.actualValue,
      position: options?.position,
      context: options?.context,
    };
  }

  /**
   * Get the checker name
   */
  getName(): string {
    return this.checkName;
  }

  /**
   * Get the check category
   */
  getCategory(): CheckCategory {
    return this.checkCategory;
  }
}
