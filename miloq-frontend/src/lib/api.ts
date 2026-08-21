import axios from "axios";
import { getActiveToken, isEmbeddedMode } from "@/utils/embeddedMode";

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || "/api";

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
  // withCredentials: true,
});

// Request interceptor to add auth token
api.interceptors.request.use(
  (config) => {
    // Priority: supabase-token > auth-token
    const token = getActiveToken();
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => {
    return Promise.reject(error);
  },
);

// Response interceptor to handle token expiry
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      // Different behavior for embedded vs standalone mode
      if (isEmbeddedMode()) {
        // In embedded mode: clear tokens but don't redirect
        // (Let components show "Session expired" message)
        localStorage.removeItem("supabase-token");
        localStorage.removeItem("supabase-user-id");
        localStorage.removeItem("supabase-user-email");
        localStorage.removeItem("auth-store");
      } else {
        // In standalone mode: clear tokens and redirect to login
        localStorage.removeItem("auth-token");
        localStorage.removeItem("auth-store");
        window.location.href = "/login";
      }
    }
    return Promise.reject(error);
  },
);

export interface SignupData {
  name: string;
  email: string;
  password: string;
}

export interface LoginData {
  email: string;
  password: string;
}

export interface AuthResponse {
  status: number;
  message: string;
  data: {
    accessToken: string;
    user: {
      id: string;
      name: string;
      email: string;
      role: string;
    };
  };
  timestamp: string;
}

export interface InviteUserData {
  email: string;
}

export interface SignupWithInvitationData {
  name: string;
  password: string;
  token: string;
}

export interface Invitation {
  id: string;
  email: string;
  status: string;
  createdAt: string;
  expiresAt: string;
  inviter: {
    name: string;
    email: string;
  };
}

export const authApi = {
  signup: async (data: SignupData): Promise<AuthResponse> => {
    const response = await api.post<AuthResponse>("/auth/signup", data);
    return response.data;
  },

  login: async (data: LoginData): Promise<AuthResponse> => {
    const response = await api.post<AuthResponse>("/auth/login", data);
    return response.data;
  },

  inviteUser: async (data: InviteUserData) => {
    const response = await api.post("/auth/invite", data);
    return response.data;
  },

  signupWithInvitation: async (
    data: SignupWithInvitationData,
  ): Promise<AuthResponse> => {
    const response = await api.post<AuthResponse>(
      "/auth/signup-with-invitation",
      data,
    );
    return response.data;
  },

  getInvitations: async (): Promise<{ status: number; data: Invitation[] }> => {
    const response = await api.get("/auth/invitations");
    return response.data;
  },

  getInvitationByToken: async (token: string) => {
    const response = await api.get(`/auth/invitation/${token}`);
    return response.data;
  },
};

export interface CreateProjectRequest {
  title: string;
  description?: string;
  clientName: string;
  domain: string;
  creator: string;
  status?: string;
  progress?: number;
  projectInstructions?: string;
}

export interface ProjectResponse {
  id: string;
  title: string;
  description?: string;
  clientName: string;
  domain: string;
  creator: string;
  status: string;
  progress: number;
  createdAt: string;
  updatedAt: string;
  userId: string;
  projectInstructions?: string;
}

export interface ArchivedProject {
  id: string;
  title: string;
  sourceLanguage: string | null;
  targetLanguage: string | null;
  clientName: string | null;
  userId: string;
  userName: string;
  userEmail: string;
  createdAt: string;
  deletedAt: string;
  deletedBy: string;
  totalCostUSD: number;
  qaAnalysisCount: number;
  fileCount: number;
}

export const projectsApi = {
  create: async (data: CreateProjectRequest): Promise<ProjectResponse> => {
    const response = await api.post<ProjectResponse>("/projects", data);
    return response.data;
  },

  getAll: async (
    page?: number,
    limit?: number,
  ): Promise<
    | ProjectResponse[]
    | {
        data: ProjectResponse[];
        meta: {
          total: number;
          page: number;
          limit: number;
          totalPages: number;
        };
      }
  > => {
    const params = new URLSearchParams();
    if (page) params.append("page", page.toString());
    if (limit) params.append("limit", limit.toString());

    const url = `/projects${params.toString() ? `?${params.toString()}` : ""}`;
    const response = await api.get(url);
    return response.data;
  },

  getOne: async (id: string): Promise<ProjectResponse> => {
    const response = await api.get<ProjectResponse>(`/projects/${id}`);
    console.log("response", response);
    return response.data;
  },

  update: async (
    id: string,
    data: Partial<CreateProjectRequest>,
  ): Promise<ProjectResponse> => {
    const response = await api.patch<ProjectResponse>(`/projects/${id}`, data);
    return response.data;
  },

  delete: async (id: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/projects/${id}`);
    return response.data;
  },

  getArchived: async (): Promise<ArchivedProject[]> => {
    const response = await api.get<ArchivedProject[]>("/projects/archived");
    return response.data;
  },
};

export interface StyleGuideAnalysis {
  tone: string;
  genderHandling: string;
  styleGuideHighlights: string;
  audience: string;
}

export const styleGuideApi = {
  analyze: async (
    file: File,
    projectId?: string,
  ): Promise<StyleGuideAnalysis> => {
    const form = new FormData();
    form.append("file", file);
    if (projectId) form.append("projectId", projectId);
    const response = await api.post<StyleGuideAnalysis>(
      "/style-guide/analyze",
      form,
      { headers: { "Content-Type": "multipart/form-data" } },
    );
    return response.data;
  },
};

export interface RunQARequest {
  projectId: string;
  xliffFile: File;
  termListFile: File; // CSV file
  projectInstructions?: {
    projectContext?: string;
    tone?: string;
    genderHandling?: string;
    styleGuideHighlights?: string;
  };
  audience?: string;
  fileFormat?: 'xliff' | 'csv';
  csvSourceLanguage?: string;
  csvTargetLanguage?: string;
}

export interface RunQAResponse {
  jobId: string;
}

export interface FileUploadResponse {
  id: string;
  projectId: string;
  name: string;
  type: "xliff" | "termlist" | "styleguide" | "csv";
  size: number;
  uploadedAt: string;
  message: string;
}

export interface ProjectFileStatus {
  projectId: string;
  canUpload: boolean;
  hasFiles: boolean;
  projectInstructions?: {
    projectContext?: string;
    tone?: string;
    genderHandling?: string;
    styleGuideHighlights?: string;
  } | null;
  audience?: string | null;
}

export interface ProjectFile {
  id: string;
  fileName: string;
  type: string;
  fileUrl: string;
  fileSize: number;
  mimeType: string;
  createdAt: string;
}

export interface UploadFilesOnlyRequest {
  projectId: string;
  xliffFile: File | File[];
  termListFile?: File;
  fileFormat?: 'xliff' | 'csv';
  csvSourceLanguage?: string;
  csvTargetLanguage?: string;
}

export interface UploadFilesOnlyResponse {
  success: boolean;
  message?: string;
  files?: Array<{
    id: string;
    fileName: string;
    type: string;
    fileUrl: string;
  }>;
  results?: Array<{
    success: boolean;
    files: Array<{
      id: string;
      fileName: string;
      type: string;
      fileUrl: string;
    }>;
  }>;
}

export const filesApi = {
  // Upload files without triggering QA analysis
  uploadFilesOnly: async (
    data: UploadFilesOnlyRequest,
  ): Promise<UploadFilesOnlyResponse> => {
    const formData = new FormData();
    formData.append("projectId", data.projectId);

    // Handle single or multiple XLIFF files
    const xliffFiles = Array.isArray(data.xliffFile)
      ? data.xliffFile
      : [data.xliffFile];
    xliffFiles.forEach((file) => {
      formData.append("xliffFile", file);
    });

    if (data.termListFile) {
      formData.append("termListFile", data.termListFile);
    }

    if (data.fileFormat) {
      formData.append("fileFormat", data.fileFormat);
    }
    if (data.csvSourceLanguage) {
      formData.append("csvSourceLanguage", data.csvSourceLanguage);
    }
    if (data.csvTargetLanguage) {
      formData.append("csvTargetLanguage", data.csvTargetLanguage);
    }

    const response = await api.post<UploadFilesOnlyResponse>(
      "/files/upload-only",
      formData,
      {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      },
    );

    return response.data;
  },

  // Upload files and trigger QA analysis (existing method)
  upload: async (data: RunQARequest): Promise<RunQAResponse> => {
    const formData = new FormData();
    formData.append("projectId", data.projectId);
    formData.append("xliffFile", data.xliffFile);
    formData.append("termListFile", data.termListFile);
    if (data.projectInstructions) {
      formData.append(
        "projectInstructions",
        JSON.stringify(data.projectInstructions),
      );
    }
    if (data.audience) {
      formData.append("audience", data.audience);
    }

    if (data.fileFormat) {
      formData.append("fileFormat", data.fileFormat);
    }
    if (data.csvSourceLanguage) {
      formData.append("csvSourceLanguage", data.csvSourceLanguage);
    }
    if (data.csvTargetLanguage) {
      formData.append("csvTargetLanguage", data.csvTargetLanguage);
    }

    const response = await api.post<RunQAResponse>("/files/upload", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });

    return response.data;
  },

  getProjectFiles: async (projectId: string): Promise<FileUploadResponse[]> => {
    const response = await api.get<FileUploadResponse[]>(
      `/files/project/${projectId}`,
    );
    return response.data;
  },

  deleteFile: async (fileId: string): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(`/files/${fileId}`);
    return response.data;
  },
};

export const projectFilesApi = {
  getProjectStatus: async (projectId: string): Promise<ProjectFileStatus> => {
    const response = await api.get<ProjectFileStatus>(
      `/files/project/${projectId}/status`,
    );
    return response.data;
  },

  getProjectFilesWithUrls: async (
    projectId: string,
  ): Promise<ProjectFile[]> => {
    const response = await api.get<ProjectFile[]>(
      `/files/project/${projectId}`,
    );
    return response.data;
  },

  downloadFile: async (fileUrl: string): Promise<Blob> => {
    const response = await api.get(fileUrl, {
      responseType: "blob",
    });
    return response.data;
  },

  getFileContent: async (fileUrl: string): Promise<string> => {
    const response = await api.get(fileUrl, {
      responseType: "text",
    });
    return response.data;
  },
};

// QA Analysis and Segments API
export interface QAAnalysis {
  id: string;
  projectId: string;
  userId: string;
  aiProvider: "claude" | "gemini" | "dual";
  styleGuide?: string;
  toneInstruction?: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  status: string;
  totalSegments: number;
  confirmedSegments: number;
  issuesFound: number;
  notSureCount?: number;
  checksPerformed?: boolean;
  claudeInputTokens?: number;
  claudeOutputTokens?: number;
  geminiInputTokens?: number;
  geminiOutputTokens?: number;
  totalCostUSD?: string;
  createdAt: string;
  updatedAt: string;
}

export interface QAAnalysisStats extends QAAnalysis {
  stats: {
    total: number;
    confirmed: number;
    issues: number;
    skipped: number;
    notSure: number;
  };
}

export interface ProjectQAAnalysesAggregatedStats {
  totalAnalyses: number;
  tokenUsage: {
    claude: {
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
    };
    gemini: {
      inputTokens: number;
      outputTokens: number;
      totalTokens: number;
    };
    combined: {
      totalTokens: number;
    };
  };
  totalCostUSD: number;
}

export interface IndividualAIResult {
  result: "YES" | "NO" | "SKIPPED";
  details?: string;
  reasons?: string;
  suggestedFix?: string;
}

export interface SegmentComment {
  id: string;
  segmentId: string;
  content: string;
  userId: string;
  user: {
    id: string;
    name: string;
    email: string;
    avatarUrl?: string;
  };
  createdAt: string;
  updatedAt: string;
}

export interface SegmentResult {
  id: string;
  qaAnalysisId: string;
  segmentId: string;
  segmentOrder: number;
  sourceText: string;
  targetText: string;
  result: "YES" | "NO" | "SKIPPED" | "NOT_SURE";
  reasons?: string;
  suggestedFix?: string;
  claudeResult?: IndividualAIResult;
  geminiResult?: IndividualAIResult;
  isConfirmed: boolean;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  comments?: SegmentComment[];
}

export interface UpdateSegmentConfirmationRequest {
  isConfirmed: boolean;
}

export interface UpdateSegmentTargetTextRequest {
  targetText: string;
}

export interface QAAnalysisWithFiles extends QAAnalysis {
  analysisName?: string;
  audience?: string;
  projectInstructions?: string;
  sourceFile?: {
    id: string;
    fileName: string;
    type: string;
  };
  termListFile?: {
    id: string;
    fileName: string;
    type: string;
  };
}

export interface CostEstimateResponse {
  fileId: string;
  fileName: string;
  /** False when the file predates segment stats, or the model has no price. */
  estimable: boolean;
  thresholdUSD: number;
  exceedsThreshold: boolean;
  totalSegments?: number;
  aiSegments?: number;
  batches?: number;
  batchSize?: number;
  inputTokens?: number;
  outputTokens?: number;
  costUSD?: number;
  lowUSD?: number;
  highUSD?: number;
}

export interface StartQAAnalysisRequest {
  sourceFileId: string;
  termListFileId?: string;
  analysisName?: string;
  projectInstructions?: {
    projectContext?: string;
    tone?: string;
    genderHandling?: string;
    styleGuideHighlights?: string;
  };
  audience?: string;
}

export interface StartQAAnalysisResponse {
  jobId: string;
  message: string;
}

// QA Checks Types
export type CheckCategory =
  | "TAGS"
  | "DATES_NUMBERS"
  | "PUNCTUATION"
  | "SPELLING"
  | "CONSISTENCY"
  | "FORMATTING"
  | "TERMINOLOGY"
  | "TRANSLATION_MEMORY"
  | "OTHER";
export type Severity = "error" | "warning" | "info";
export type QACheckStatus =
  | "pending"
  | "reviewed"
  | "ignored"
  | "false_positive";

export type CheckTag =
  | "critical"
  | "recommended"
  | "formatting"
  | "consistency"
  | "optional"
  | "technical";

export interface CheckMetadata {
  checkType: string;
  category: CheckCategory;
  displayName: string;
  description: string;
  tags: CheckTag[];
  severity: Severity;
  defaultEnabled: boolean;
}

export interface CheckMetadataResponse {
  checks: CheckMetadata[];
  categories: CheckCategory[];
  tags: string[];
}

export interface CheckComment {
  id: string;
  checkId: string;
  userId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface QACheck {
  id: string;
  qaAnalysisId: string;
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
  status: QACheckStatus;
  isConfirmed: boolean;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  comments?: CheckComment[];
}

export interface QACheckStats {
  total: number;
  byCategory: Record<CheckCategory, number>;
  bySeverity: Record<Severity, number>;
  byStatus: Record<QACheckStatus, number>;
}

export const qaAnalysisApi = {
  // Get all QA analyses for a project
  getQAAnalysesByProjectId: async (
    projectId: string,
  ): Promise<QAAnalysisWithFiles[]> => {
    const response = await api.get<QAAnalysisWithFiles[]>(
      `/qa-analysis/project/${projectId}/list`,
    );
    return response.data;
  },

  // Get latest QA analysis for a project (backward compatibility)
  getQAAnalysisByProjectId: async (projectId: string): Promise<QAAnalysis> => {
    const response = await api.get<QAAnalysis>(
      `/qa-analysis/project/${projectId}`,
    );
    return response.data;
  },

  getQAAnalysisStats: async (projectId: string): Promise<QAAnalysisStats> => {
    const response = await api.get<QAAnalysisStats>(
      `/qa-analysis/project/${projectId}/stats`,
    );
    return response.data;
  },
  getProjectQAAnalysesAggregatedStats: async (
    projectId: string,
  ): Promise<ProjectQAAnalysesAggregatedStats> => {
    const response = await api.get<ProjectQAAnalysesAggregatedStats>(
      `/qa-analysis/project/${projectId}/aggregated-stats`,
    );
    return response.data;
  },

  getSegmentsByProjectId: async (
    projectId: string,
  ): Promise<SegmentResult[]> => {
    const response = await api.get<SegmentResult[]>(
      `/qa-analysis/project/${projectId}/segments`,
    );
    return response.data;
  },

  getSegmentsByQAAnalysisId: async (
    qaAnalysisId: string,
  ): Promise<SegmentResult[]> => {
    const response = await api.get<SegmentResult[]>(
      `/qa-analysis/${qaAnalysisId}/segments`,
    );
    return response.data;
  },

  updateSegmentConfirmation: async (
    segmentId: string,
    data: UpdateSegmentConfirmationRequest,
  ): Promise<SegmentResult> => {
    const response = await api.patch<SegmentResult>(
      `/qa-analysis/segments/${segmentId}/confirm`,
      data,
    );
    return response.data;
  },

  updateSegmentTargetText: async (
    segmentId: string,
    data: UpdateSegmentTargetTextRequest,
  ): Promise<SegmentResult> => {
    const response = await api.patch<SegmentResult>(
      `/qa-analysis/segments/${segmentId}/target-text`,
      data,
    );
    return response.data;
  },

  exportToExcel: async (
    projectId: string,
    filterType: string = "issues_only",
  ): Promise<Blob> => {
    const response = await api.get(
      `/qa-analysis/project/${projectId}/export/excel`,
      {
        params: { filterType },
        responseType: "blob",
      },
    );
    return response.data;
  },

  exportToExcelByQAAnalysisId: async (
    qaAnalysisId: string,
    filterType: string = "issues_only",
  ): Promise<Blob> => {
    const response = await api.get(
      `/qa-analysis/${qaAnalysisId}/export/excel`,
      {
        params: { filterType },
        responseType: "blob",
      },
    );
    return response.data;
  },

  exportConsolidatedReport: async (qaAnalysisId: string): Promise<Blob> => {
    const response = await api.get(
      `/qa-analysis/${qaAnalysisId}/export/consolidated-report`,
      {
        responseType: "blob",
      },
    );
    return response.data;
  },

  exportConsolidatedProjectReport: async (projectId: string): Promise<Blob> => {
    const response = await api.get(
      `/qa-analysis/project/${projectId}/export/consolidated-project-report`,
      {
        responseType: "blob",
      },
    );
    return response.data;
  },

  exportSelectiveConsolidatedReport: async (
    projectId: string,
    params: {
      qaAnalysisIds?: string[];
      fileBasedCheckRunIds?: string[];
      consistencyAnalysisIds?: string[];
    },
  ): Promise<Blob> => {
    const response = await api.post(
      `/qa-analysis/project/${projectId}/export/selective-consolidated-report`,
      params,
      {
        responseType: "blob",
      },
    );
    return response.data;
  },

  // Segment Comments API
  getSegmentComments: async (segmentId: string): Promise<SegmentComment[]> => {
    const response = await api.get<SegmentComment[]>(
      `/qa-analysis/segments/${segmentId}/comments`,
    );
    return response.data;
  },

  addSegmentComment: async (
    segmentId: string,
    content: string,
  ): Promise<SegmentComment> => {
    const response = await api.post<SegmentComment>(
      `/qa-analysis/segments/${segmentId}/comments`,
      { content },
    );
    return response.data;
  },

  updateSegmentComment: async (
    commentId: string,
    content: string,
  ): Promise<SegmentComment> => {
    const response = await api.patch<SegmentComment>(
      `/qa-analysis/comments/${commentId}`,
      { content },
    );
    return response.data;
  },

  deleteSegmentComment: async (
    commentId: string,
  ): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(
      `/qa-analysis/comments/${commentId}`,
    );
    return response.data;
  },

  // Pre-flight cost estimate for a source file
  estimateAnalysisCost: async (
    projectId: string,
    sourceFileId: string,
    termListFileId?: string,
  ): Promise<CostEstimateResponse> => {
    const response = await api.get<CostEstimateResponse>(
      `/qa-analysis/project/${projectId}/estimate`,
      { params: { sourceFileId, termListFileId } },
    );
    return response.data;
  },

  // Start a new QA analysis
  startQAAnalysis: async (
    projectId: string,
    data: StartQAAnalysisRequest,
  ): Promise<StartQAAnalysisResponse> => {
    const response = await api.post<StartQAAnalysisResponse>(
      `/qa-analysis/project/${projectId}/start`,
      data,
    );
    return response.data;
  },

  // Delete a QA analysis
  deleteQAAnalysis: async (
    qaAnalysisId: string,
  ): Promise<{ message: string }> => {
    const response = await api.delete<{ message: string }>(
      `/qa-analysis/${qaAnalysisId}`,
    );
    return response.data;
  },
};

// Job API for background processing
export interface JobResponse {
  jobId: string;
}

export interface JobStatus {
  id: string;
  userId: string;
  status: "pending" | "in-progress" | "completed" | "failed";
  progress: number;
  createdAt: string;
  completedAt?: string;
}

export const jobsApi = {
  createJob: async (): Promise<JobResponse> => {
    const response = await api.post<JobResponse>("/files/upload");
    return response.data;
  },

  getJobStatus: async (jobId: string): Promise<JobStatus> => {
    const response = await api.get<JobStatus>(`/files/jobs/${jobId}`);
    return response.data;
  },
};

// Clients API
export interface Client {
  id: string;
  name: string;
}

export interface ClientWithStats {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  projectCount: number;
  lastUsedAt: string | null;
}

export interface CreateClientRequest {
  name: string;
}

export const clientsApi = {
  getAll: async (): Promise<Client[]> => {
    const response = await api.get<Client[]>("/clients");
    return response.data;
  },

  getAllWithStats: async (): Promise<ClientWithStats[]> => {
    const response = await api.get<ClientWithStats[]>("/clients/with-stats");
    return response.data;
  },

  create: async (data: CreateClientRequest): Promise<Client> => {
    const response = await api.post<Client>("/clients", data);
    return response.data;
  },

  update: async (id: string, data: CreateClientRequest): Promise<Client> => {
    const response = await api.patch<Client>(`/clients/${id}`, data);
    return response.data;
  },

  delete: async (
    id: string,
  ): Promise<{ message: string; projectCount: number }> => {
    const response = await api.delete<{
      message: string;
      projectCount: number;
    }>(`/clients/${id}`);
    return response.data;
  },
};

// AI Providers API
export interface AIProvider {
  id: number;
  name: string;
  providerKey: string;
  description: string | null;
  modelName: string;
  isActive: boolean;
  config?: Record<string, unknown>;
}

export interface AppSettings {
  id: number;
  aiMode: string; // 'dual' | 'claude' | 'gemini'
  selectedClaudeId: number | null;
  selectedGeminiId: number | null;
  fallbackClaudeId: number | null;
  fallbackGeminiId: number | null;
  autoRunRulesChecks: boolean; // Whether to automatically run rules checks after QA analysis
}

export const aiProvidersApi = {
  getAllProviders: async (): Promise<AIProvider[]> => {
    const response = await api.get<AIProvider[]>("/ai-providers");
    return response.data;
  },

  getActiveProviders: async (): Promise<AIProvider[]> => {
    const response = await api.get<AIProvider[]>("/ai-providers/active");
    return response.data;
  },

  updateProviderStatus: async (
    id: number,
    isActive: boolean,
  ): Promise<AIProvider> => {
    const response = await api.put<AIProvider>(`/ai-providers/${id}/status`, {
      isActive,
    });
    return response.data;
  },

  createProvider: async (dto: {
    name: string;
    vendor: "claude" | "gemini";
    modelName: string;
    description?: string;
    temperature?: number;
  }): Promise<AIProvider> => {
    const response = await api.post<AIProvider>("/ai-providers", dto);
    return response.data;
  },

  updateProviderSelection: async (dto: {
    aiMode?: string;
    selectedClaudeId?: number | null;
    selectedGeminiId?: number | null;
    fallbackClaudeId?: number | null;
    fallbackGeminiId?: number | null;
  }): Promise<AppSettings> => {
    const response = await api.put<AppSettings>(
      "/ai-providers/settings/providers",
      dto,
    );
    return response.data;
  },

  getAppSettings: async (): Promise<AppSettings> => {
    const response = await api.get<AppSettings>("/ai-providers/settings");
    return response.data;
  },

  updateAIMode: async (aiMode: string): Promise<AppSettings> => {
    const response = await api.put<AppSettings>(
      "/ai-providers/settings/ai-mode",
      { aiMode },
    );
    return response.data;
  },

  updateAutoRunRulesChecks: async (
    autoRunRulesChecks: boolean,
  ): Promise<AppSettings> => {
    const response = await api.put<AppSettings>(
      "/ai-providers/settings/auto-run-rules-checks",
      { autoRunRulesChecks },
    );
    return response.data;
  },

  getCurrentConfig: async (): Promise<{
    mode: string;
    activeProviders: AIProvider[];
  }> => {
    const response = await api.get<{
      mode: string;
      activeProviders: AIProvider[];
    }>("/ai-providers/config");
    return response.data;
  },
};

// User AI Preference Types and API
export interface UserAIPreference {
  preferredAiMode: string | null; // User's custom preference (null = use global)
  globalAiMode: string; // Current global admin setting
  effectiveAiMode: string; // The actual mode that will be used
  isUsingGlobal: boolean; // Whether using global or user preference
}

export const userPreferenceApi = {
  getUserAIPreference: async (): Promise<UserAIPreference> => {
    const response = await api.get<{ data: UserAIPreference }>(
      "/auth/user/ai-preference",
    );
    return response.data.data;
  },

  updateUserAIPreference: async (
    aiMode: string | null,
  ): Promise<UserAIPreference> => {
    const response = await api.put<{ data: UserAIPreference }>(
      "/auth/user/ai-preference",
      { aiMode },
    );
    return response.data.data;
  },
};

// User Management Types and API
export interface User {
  id: string;
  name: string;
  email: string;
  role: string;
  preferredAiMode: string | null;
  createdAt: string;
  updatedAt: string;
}

export const adminUserApi = {
  getAllUsers: async (): Promise<User[]> => {
    const response = await api.get<{ data: User[] }>("/auth/users");
    return response.data.data;
  },

  updateUserAIPreference: async (
    userId: string,
    aiMode: string | null,
  ): Promise<UserAIPreference> => {
    const response = await api.put<{ data: UserAIPreference }>(
      `/auth/users/${userId}/ai-preference`,
      { aiMode },
    );
    return response.data.data;
  },
};

// QA Checks API
export const qaChecksApi = {
  // Get all QA checks for a QA analysis
  getChecks: async (
    qaAnalysisId: string,
    filters?: {
      category?: CheckCategory;
      severity?: Severity;
      status?: QACheckStatus;
    },
  ): Promise<QACheck[]> => {
    const params = new URLSearchParams();
    if (filters?.category) params.append("category", filters.category);
    if (filters?.severity) params.append("severity", filters.severity);
    if (filters?.status) params.append("status", filters.status);

    const url = `/qa-checks/qa-analysis/${qaAnalysisId}${params.toString() ? `?${params.toString()}` : ""}`;
    const response = await api.get<QACheck[]>(url);
    return response.data;
  },

  // Get QA check statistics
  getCheckStats: async (qaAnalysisId: string): Promise<QACheckStats> => {
    const response = await api.get<QACheckStats>(
      `/qa-checks/qa-analysis/${qaAnalysisId}/stats`,
    );
    return response.data;
  },

  // Get checks for a specific segment
  getChecksBySegmentId: async (segmentId: string): Promise<QACheck[]> => {
    const response = await api.get<QACheck[]>(
      `/qa-checks/segment/${segmentId}`,
    );
    return response.data;
  },

  // Update check status
  updateCheckStatus: async (
    checkId: string,
    status: QACheckStatus,
  ): Promise<QACheck> => {
    const response = await api.patch<QACheck>(`/qa-checks/${checkId}/status`, {
      status,
    });
    return response.data;
  },

  // Get QA check metadata
  getCheckMetadata: async (): Promise<CheckMetadataResponse> => {
    const response =
      await api.get<CheckMetadataResponse>(`/qa-checks/metadata`);
    return response.data;
  },

  // Re-run QA checks
  rerunChecks: async (
    qaAnalysisId: string,
    categories?: string[],
    checkTypes?: string[],
  ): Promise<{ message: string }> => {
    const response = await api.post<{ message: string }>(
      `/qa-checks/qa-analysis/${qaAnalysisId}/rerun`,
      { categories, checkTypes },
    );
    return response.data;
  },

  // Get a single check by ID with comments
  getCheckById: async (checkId: string): Promise<QACheck> => {
    const response = await api.get<QACheck>(`/qa-checks/${checkId}`);
    return response.data;
  },

  // Update check confirmation status
  updateCheckConfirmation: async (
    checkId: string,
    isConfirmed: boolean,
  ): Promise<QACheck> => {
    const response = await api.patch<QACheck>(`/qa-checks/${checkId}/confirm`, {
      isConfirmed,
    });
    return response.data;
  },

  // Bulk update check confirmation status
  bulkUpdateCheckConfirmation: async (
    checkIds: string[],
    isConfirmed: boolean,
  ): Promise<{ count: number }> => {
    const response = await api.patch<{ count: number }>(
      `/qa-checks/bulk/confirm`,
      { checkIds, isConfirmed },
    );
    return response.data;
  },

  // Get comments for a check
  getCheckComments: async (checkId: string): Promise<CheckComment[]> => {
    const response = await api.get<CheckComment[]>(
      `/qa-checks/${checkId}/comments`,
    );
    return response.data;
  },

  // Add a comment to a check
  addCheckComment: async (
    checkId: string,
    content: string,
  ): Promise<CheckComment> => {
    const response = await api.post<CheckComment>(
      `/qa-checks/${checkId}/comments`,
      { content },
    );
    return response.data;
  },

  // Delete a check comment
  deleteCheckComment: async (commentId: string): Promise<void> => {
    await api.delete(`/qa-checks/comments/${commentId}`);
  },
};

// File-Based QA Checks Types
export type FileBasedCheckRunStatus =
  | "pending"
  | "processing"
  | "completed"
  | "failed";

export interface FileBasedCheckRun {
  id: string;
  projectId: string;
  userId: string;
  runName: string;
  selectedFileIds: string[];
  termListFileId?: string;
  selectedCategories: string[];
  selectedCheckTypes: string[];
  status: FileBasedCheckRunStatus;
  totalChecksFound: number;
  unconfirmedCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface FileBasedQACheck {
  id: string;
  checkRunId: string;
  fileId: string;
  fileName?: string;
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
  context?: any;
  status: QACheckStatus;
  isConfirmed: boolean;
  reviewedBy?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
  file_based_check_comments?: FileBasedCheckComment[];
  files?: {
    id: string;
    fileName: string;
  };
}

export interface FileBasedCheckComment {
  id: string;
  checkId: string;
  userId: string;
  content: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaginatedFileBasedChecks {
  data: FileBasedQACheck[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface FileBasedCheckStats {
  total: number;
  byCategory: Record<string, number>;
  bySeverity: Record<string, number>;
  byStatus: Record<string, number>;
  byFile: Array<{ fileId: string; fileName: string; count: number }>;
}

export interface CreateFileBasedCheckRunDto {
  runName: string;
  selectedFileIds: string[];
  termListFileId?: string;
  selectedCategories?: string[];
  selectedCheckTypes?: string[];
}

// File-Based QA Checks API
export const fileBasedChecksApi = {
  // Create a new file-based check run
  createCheckRun: async (
    projectId: string,
    data: CreateFileBasedCheckRunDto,
  ): Promise<FileBasedCheckRun> => {
    const response = await api.post<FileBasedCheckRun>(
      `/file-based-checks/projects/${projectId}/runs`,
      data,
    );
    return response.data;
  },

  // Get all check runs for a project
  getCheckRunsByProject: async (
    projectId: string,
  ): Promise<FileBasedCheckRun[]> => {
    const response = await api.get<FileBasedCheckRun[]>(
      `/file-based-checks/projects/${projectId}/runs`,
    );
    return response.data;
  },

  // Get a specific check run by ID
  getCheckRunById: async (checkRunId: string): Promise<FileBasedCheckRun> => {
    const response = await api.get<FileBasedCheckRun>(
      `/file-based-checks/runs/${checkRunId}`,
    );
    return response.data;
  },

  // Get all checks for a check run
  getChecksByRunId: async (
    checkRunId: string,
    filters?: {
      category?: CheckCategory;
      severity?: Severity;
      status?: QACheckStatus;
      fileId?: string;
      checkType?: string;
      search?: string;
      isConfirmed?: boolean;
      hasComments?: boolean;
      grouped?: boolean;
      page?: number;
      limit?: number;
    },
  ): Promise<PaginatedFileBasedChecks> => {
    const params = new URLSearchParams();
    if (filters?.category) params.append("category", filters.category);
    if (filters?.severity) params.append("severity", filters.severity);
    if (filters?.status) params.append("status", filters.status);
    if (filters?.fileId) params.append("fileId", filters.fileId);
    if (filters?.checkType) params.append("checkType", filters.checkType);
    if (filters?.search) params.append("search", filters.search);
    if (filters?.isConfirmed !== undefined)
      params.append("isConfirmed", String(filters.isConfirmed));
    if (filters?.hasComments !== undefined)
      params.append("hasComments", String(filters.hasComments));
    if (filters?.grouped !== undefined)
      params.append("grouped", String(filters.grouped));
    if (filters?.page) params.append("page", String(filters.page));
    if (filters?.limit) params.append("limit", String(filters.limit));

    const url = `/file-based-checks/runs/${checkRunId}/checks${params.toString() ? `?${params.toString()}` : ""}`;
    const response = await api.get<PaginatedFileBasedChecks>(url);
    return response.data;
  },

  // Get check statistics for a run
  getCheckStats: async (checkRunId: string): Promise<FileBasedCheckStats> => {
    const response = await api.get<FileBasedCheckStats>(
      `/file-based-checks/runs/${checkRunId}/stats`,
    );
    return response.data;
  },

  // Get a single check by ID
  getCheckById: async (checkId: string): Promise<FileBasedQACheck> => {
    const response = await api.get<FileBasedQACheck>(
      `/file-based-checks/checks/${checkId}`,
    );
    return response.data;
  },

  // Update check confirmation status
  updateCheckConfirmation: async (
    checkId: string,
    isConfirmed: boolean,
  ): Promise<FileBasedQACheck> => {
    const response = await api.patch<FileBasedQACheck>(
      `/file-based-checks/checks/${checkId}/confirm`,
      { isConfirmed },
    );
    return response.data;
  },

  // Bulk update check confirmation status
  bulkUpdateCheckConfirmation: async (
    checkIds: string[],
    isConfirmed: boolean,
  ): Promise<{ count: number }> => {
    const response = await api.patch<{ count: number }>(
      `/file-based-checks/checks/bulk/confirm`,
      { checkIds, isConfirmed },
    );
    return response.data;
  },

  // Update check status
  updateCheckStatus: async (
    checkId: string,
    status: QACheckStatus,
  ): Promise<FileBasedQACheck> => {
    const response = await api.patch<FileBasedQACheck>(
      `/file-based-checks/checks/${checkId}/status`,
      { status },
    );
    return response.data;
  },

  // Get comments for a check
  getCheckComments: async (
    checkId: string,
  ): Promise<FileBasedCheckComment[]> => {
    const response = await api.get<FileBasedCheckComment[]>(
      `/file-based-checks/checks/${checkId}/comments`,
    );
    return response.data;
  },

  // Add a comment to a check
  addCheckComment: async (
    checkId: string,
    content: string,
  ): Promise<FileBasedCheckComment> => {
    const response = await api.post<FileBasedCheckComment>(
      `/file-based-checks/checks/${checkId}/comments`,
      { content },
    );
    return response.data;
  },

  // Delete a check comment
  deleteCheckComment: async (commentId: string): Promise<void> => {
    await api.delete(`/file-based-checks/comments/${commentId}`);
  },

  // Delete a check run
  deleteCheckRun: async (checkRunId: string): Promise<void> => {
    await api.delete(`/file-based-checks/runs/${checkRunId}`);
  },
};

// Cross-File Consistency Types
export type CrossFileCheckType =
  | "cross_file_target_inconsistency"
  | "terms_list_violation"
  | "cross_file_source_inconsistency";

export interface AffectedFileInfo {
  fileId: string;
  fileName: string;
  segmentId: string;
  segmentOrder: number;
  targetText: string;
}

export interface ConsistencyCheckComment {
  id: string;
  userId: string;
  content: string;
  createdAt: string;
}

export interface CrossFileConsistencyCheck {
  id: string;
  consistencyAnalysisId: string;
  checkType: CrossFileCheckType;
  severity: Severity;
  description: string;
  sourceText: string;
  targetText?: string;
  expectedValue?: string;
  actualValue?: string;
  affectedFiles: AffectedFileInfo[];
  context?: Record<string, unknown>;
  status: QACheckStatus;
  isConfirmed: boolean;
  reviewedById?: string;
  reviewedAt?: string;
  comments?: ConsistencyCheckComment[];
  createdAt: string;
  updatedAt: string;
  reviewedBy?: {
    id: string;
    name: string;
    email: string;
  };
}

export interface CrossFileConsistencyAnalysis {
  id: string;
  projectId: string;
  analysisName: string;
  selectedFileIds: string[];
  termListFileId?: string;
  totalIssuesFound: number;
  targetInconsistencies: number;
  sourceInconsistencies: number;
  termListViolations: number;
  status: string;
  createdAt: string;
  createdById: string;
  updatedAt: string;
  createdBy?: {
    id: string;
    name: string;
    email: string;
  };
}

export interface CreateConsistencyAnalysisRequest {
  analysisName: string;
  selectedFileIds: string[];
  termListFileId?: string;
}

export interface UpdateConsistencyCheckRequest {
  status?: QACheckStatus;
  isConfirmed?: boolean;
  comment?: string;
}

export interface ConsistencyAnalysisStats {
  total: number;
  confirmed: number;
  unconfirmed: number;
  bySeverity: Record<Severity, number>;
  byStatus: Record<QACheckStatus, number>;
  byCheckType: Record<CrossFileCheckType, number>;
}

export const consistencyAnalysisApi = {
  // Create and run a new cross-file consistency analysis
  createConsistencyAnalysis: async (
    projectId: string,
    data: CreateConsistencyAnalysisRequest,
  ): Promise<CrossFileConsistencyAnalysis> => {
    const response = await api.post<CrossFileConsistencyAnalysis>(
      `/projects/${projectId}/consistency-analyses`,
      data,
    );
    return response.data;
  },

  // Get all consistency analyses for a project
  getConsistencyAnalyses: async (
    projectId: string,
  ): Promise<CrossFileConsistencyAnalysis[]> => {
    const response = await api.get<CrossFileConsistencyAnalysis[]>(
      `/projects/${projectId}/consistency-analyses`,
    );
    return response.data;
  },

  // Get a specific consistency analysis
  getConsistencyAnalysis: async (
    analysisId: string,
  ): Promise<CrossFileConsistencyAnalysis> => {
    const response = await api.get<CrossFileConsistencyAnalysis>(
      `/consistency-analyses/${analysisId}`,
    );
    return response.data;
  },

  // Get checks for a specific consistency analysis with filters
  getConsistencyChecks: async (
    analysisId: string,
    filters?: {
      checkType?: CrossFileCheckType;
      status?: QACheckStatus;
      severity?: Severity;
      isConfirmed?: boolean;
      search?: string;
    },
  ): Promise<CrossFileConsistencyCheck[]> => {
    const response = await api.get<CrossFileConsistencyCheck[]>(
      `/consistency-analyses/${analysisId}/checks`,
      { params: filters },
    );
    return response.data;
  },

  // Get statistics for a consistency analysis
  getStatistics: async (
    analysisId: string,
  ): Promise<ConsistencyAnalysisStats> => {
    const response = await api.get<ConsistencyAnalysisStats>(
      `/consistency-analyses/${analysisId}/statistics`,
    );
    return response.data;
  },

  // Update check status
  updateCheckStatus: async (
    checkId: string,
    data: UpdateConsistencyCheckRequest,
  ): Promise<CrossFileConsistencyCheck> => {
    const response = await api.patch<CrossFileConsistencyCheck>(
      `/consistency-checks/${checkId}`,
      data,
    );
    return response.data;
  },

  // Bulk confirm/unconfirm checks
  bulkUpdateCheckConfirmation: async (
    checkIds: string[],
    isConfirmed: boolean,
  ): Promise<{ count: number }> => {
    const response = await api.patch<{ count: number }>(
      `/consistency-checks/bulk/confirm`,
      { checkIds, isConfirmed },
    );
    return response.data;
  },
};

// Credits API
export const creditsApi = {
  getUserCredits: async (
    userId: string,
  ): Promise<{ credits: number; userId: string }> => {
    const response = await api.get(`/credits/${userId}`);
    return response.data;
  },

  getUserCreditsInfo: async (
    userId: string,
  ): Promise<{
    userId: string;
    credits: number;
    remaining_free_analyses: number;
    has_free_analyses: boolean;
    is_legacy_user: boolean;
  }> => {
    const response = await api.get(`/credits/${userId}/info`);
    return response.data;
  },
};
