// Core types for the AI-QA Workflow application

export interface Project {
  id: string;
  name: string;
  title?: string; // Backend uses 'title', frontend uses 'name'
  description?: string;
  clientName: string;
  domain?: string;
  createdAt: Date;
  updatedAt: Date;
  status: "draft" | "active" | "inProgress" | "completed" | "cancelled";
  creator: string;
  progress: number; // 0-100 percentage

  // File references
  xliffFileId?: string;
  termListId?: string;
  styleGuideId?: string;

  // Project Instructions (Assets)
  projectInstructions?: {
    projectContext?: string;
    tone?: string;
    genderHandling?: string;
    styleGuideHighlights?: string;
  };
  audience?: string;
}

export interface FileUpload {
  id: string;
  projectId: string;
  name: string;
  type: "xliff" | "termlist" | "styleguide";
  size: number;
  content: string | ArrayBuffer;
  uploadedAt: Date;
}

export interface Segment {
  id: string;
  projectId: string;
  index: number;
  source: string;
  target: string;
  note?: string;
  status: "new" | "confirmed" | "needs-review" | "rejected";

  // QA Results
  qaResults?: QAResult[];
  finalVerdict?: "confirmed" | "needs-review";
  userOverride?: boolean;
}

export interface QAResult {
  toolName: "Tool A" | "Tool B";
  verdict: "YES" | "NO";
  suggestion: string;
  explanation: string;
  ruleViolations: RuleViolation[];
  tokensUsed: number;
  estimatedCost: number;
}

export interface RuleViolation {
  type:
    | "term-adherence"
    | "placeholder"
    | "numeral"
    | "punctuation"
    | "capitalization"
    | "length-delta"
    | "style-guide";
  severity: "low" | "medium" | "high";
  description: string;
  suggestion?: string;
}

export interface QArun {
  id: string;
  projectId: string;
  name: string;
  status: "queued" | "running" | "completed" | "failed";
  progress: number;
  startedAt: Date;
  completedAt?: Date;

  // Statistics
  totalSegments: number;
  processedSegments: number;
  issuesFound: number;
  tokensUsed: number;
  estimatedCost: number;

  // Settings
  enabledRules: string[];
  selectedTools: string[];
}

export interface TermEntry {
  source: string;
  target: string;
  note?: string;
  caseSensitive?: boolean;
}

export interface StyleGuide {
  tone: string;
  capitalization: string;
  numerals: string;
  formatting: string;
}

export interface ExportConfig {
  format: "csv" | "xlsx";
  includeConfirmed: boolean;
  includeNeedsReview: boolean;
  includeMetadata: boolean;
  groupByRule: boolean;
}

// Store types
export interface ProjectsState {
  projects: Project[];
  currentProject: Project | null;
  isLoading: boolean;
  error: string | null;
}

export interface FilesState {
  files: Record<string, FileUpload>;
  isUploading: boolean;
  uploadProgress: number;
}

export interface SegmentsState {
  segments: Record<string, Segment[]>; // keyed by projectId
  isLoading: boolean;
  currentRun: QArun | null;
  runs: Record<string, QArun[]>; // keyed by projectId
}
