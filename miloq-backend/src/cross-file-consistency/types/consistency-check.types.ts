export enum CrossFileCheckType {
  CROSS_FILE_TARGET_INCONSISTENCY = 'cross_file_target_inconsistency',
  TERMS_LIST_VIOLATION = 'terms_list_violation',
  CROSS_FILE_SOURCE_INCONSISTENCY = 'cross_file_source_inconsistency',
}

export interface ParsedXLIFFSegment {
  segmentId: string;
  segmentOrder: number;
  sourceText: string;
  targetText: string;
}

export interface XLIFFFileData {
  fileId: string;
  fileName: string;
  segments: ParsedXLIFFSegment[];
}

export interface TermListEntry {
  source: string;
  target: string;
}

export interface AffectedFileInfo {
  fileId: string;
  fileName: string;
  segmentId: string;
  segmentOrder: number;
  targetText: string;
}

export interface CheckResult {
  checkType: CrossFileCheckType;
  severity: 'error' | 'warning' | 'info';
  description: string;
  sourceText: string;
  targetText?: string;
  expectedValue?: string;
  actualValue?: string;
  affectedFiles: AffectedFileInfo[];
  context?: Record<string, any>;
}
