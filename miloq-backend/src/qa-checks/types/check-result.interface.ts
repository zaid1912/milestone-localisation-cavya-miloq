import { CheckCategory, Severity, QACheckStatus } from '@prisma/client';

export interface SegmentData {
  segmentId: string;
  segmentOrder: number;
  sourceText: string;
  targetText: string;
  targetLanguage?: string;
}

export interface CheckResult {
  segmentId: string;
  segmentOrder: number;
  checkCategory: CheckCategory;
  checkType: string;
  severity: Severity;
  description: string;
  sourceText: string;
  targetText: string;
  expectedValue?: string;
  actualValue?: string;
  position?: number;
  context?: Record<string, any>;
}

export interface CheckStats {
  total: number;
  byCategory: Record<CheckCategory, number>;
  bySeverity: Record<Severity, number>;
  byStatus: Record<QACheckStatus, number>;
  checksPerformed: boolean;
}
