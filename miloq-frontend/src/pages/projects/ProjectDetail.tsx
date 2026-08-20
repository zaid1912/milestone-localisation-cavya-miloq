/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState, useCallback, useMemo } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import { useProjectStore } from "@/store/useProjectStore";
import { useRunStore } from "@/store/useRunStore";
import { useAuthStore } from "@/store/useAuthStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { getProjectStatusConfig } from "@/lib/statusConfig";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  ArrowLeft,
  FileText,
  Download,
  BarChart3,
  CheckCircle,
  Check,
  XCircle,
  Search,
  ChevronDown,
  GitCompare,
  Loader2,
  ClipboardList,
  Lock,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { ProjectAssetsTab } from "@/components/ProjectAssetsTab";
import { DeleteConfirmationDialog } from "@/components/ui/DeleteConfirmationDialog";
import { ProjectQAAnalysesTab } from "@/components/ProjectQAAnalysesTab";
// import { QAChecksTab } from "@/components/QAChecksTab";
import { UnifiedChecksTab } from "@/components/unifiedChecksTab";
import { CrossFileConsistencyTab } from "@/components/CrossFileConsistencyTab";
import { ConsolidatedReportTab } from "@/components/ConsolidatedReportTab";
import { jobTracker } from "@/lib/jobTracker";
import SegmentDetailPanel from "@/components/projects/SegmentDetailPanel";
import { CommentIndicator } from "@/components/CommentIndicator";
import {
  filesApi,
  FileUploadResponse,
  RunQARequest,
  projectFilesApi,
  ProjectFileStatus,
  ProjectFile,
  qaAnalysisApi,
  QAAnalysisStats,
  SegmentResult,
  QAAnalysisWithFiles,
  projectsApi,
  userPreferenceApi,
  UserAIPreference,
  styleGuideApi,
} from "@/lib/api";
import { extractErrorMessage } from "@/utils/errorUtils";

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const [activeTab, setActiveTab] = useState("assets");
  const { user } = useAuthStore();
  const navigate = useNavigate();

  const [selectedXliffFile, setSelectedXliffFile] = useState<
    File | File[] | null
  >(null);
  const [selectedCsvFile, setSelectedCsvFile] = useState<File | null>(null);
  const [csvSourceLanguage, setCsvSourceLanguage] = useState<string>("");
  const [csvTargetLanguage, setCsvTargetLanguage] = useState<string>("");
  const [projectInstructions, setProjectInstructions] = useState({
    projectContext: "",
    tone: "",
    genderHandling: "",
    styleGuideHighlights: "",
  });
  const [audience, setAudience] = useState("");
  const [isAnalyzingStyleGuide, setIsAnalyzingStyleGuide] = useState(false);
  const [uploadedFiles, setUploadedFiles] = useState<FileUploadResponse[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isRunningQA, setIsRunningQA] = useState(false);
  const [projectStatus, setProjectStatus] = useState<ProjectFileStatus | null>(
    null,
  );
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  const [fileDeleteDialogOpen, setFileDeleteDialogOpen] = useState(false);
  const [fileToDelete, setFileToDelete] = useState<ProjectFile | null>(null);
  const [isDeletingFile, setIsDeletingFile] = useState(false);
  const [resultContent, setResultContent] = useState<string>("");
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
  const [isPrivate, setIsPrivate] = useState(false);
  const [isPollingForResults, setIsPollingForResults] = useState(false);
  const [pollingTimeoutId, setPollingTimeoutId] =
    useState<NodeJS.Timeout | null>(null);

  // QA Analysis Management state
  const [selectedQAAnalysis, setSelectedQAAnalysis] =
    useState<QAAnalysisWithFiles | null>(null);

  // Segments state
  const [availableQAAnalyses, setAvailableQAAnalyses] = useState<
    QAAnalysisWithFiles[]
  >([]);
  const [selectedQAAnalysisForSegments, setSelectedQAAnalysisForSegments] =
    useState<string>("");
  const [qaAnalysisStats, setQaAnalysisStats] =
    useState<QAAnalysisStats | null>(null);
  const [segments, setSegments] = useState<SegmentResult[]>([]);
  const [filteredSegments, setFilteredSegments] = useState<SegmentResult[]>([]);
  const [segmentFilter, setSegmentFilter] = useState<
    "all" | "issues" | "confirmed" | "not_sure"
  >("all");
  // Kept separate from segmentFilter so "confirmed and commented" stays
  // reachable; the status filter is single-select.
  const [commentFilter, setCommentFilter] = useState<
    "all" | "with" | "without"
  >("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoadingSegments, setIsLoadingSegments] = useState(false);

  // User AI Preference state
  const [userAIPreference, setUserAIPreference] =
    useState<UserAIPreference | null>(null);
  const [isLoadingAIPreference, setIsLoadingAIPreference] = useState(false);
  const [isUpdatingAIPreference, setIsUpdatingAIPreference] = useState(false);
  const [selectedSegment, setSelectedSegment] = useState<SegmentResult | null>(
    null,
  );
  const [isSegmentSheetOpen, setIsSegmentSheetOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Multiple selection state
  const [selectedSegmentIds, setSelectedSegmentIds] = useState<Set<string>>(
    new Set(),
  );
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  // Individual segment confirmation loading state
  const [confirmingSegmentId, setConfirmingSegmentId] = useState<string | null>(
    null,
  );

  // Comments state
  const [newComment, setNewComment] = useState<string>("");
  const [isAddingComment, setIsAddingComment] = useState(false);
  const [isLoadingComments, setIsLoadingComments] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(
    null,
  );

  // Job tracking state
  const [currentJobId, setCurrentJobId] = useState<string | null>(null);
  const [jobStartTime, setJobStartTime] = useState<number | null>(null);
  const [jobDuration, setJobDuration] = useState<string>("");

  // Panel resize state
  const [panelHeight, setPanelHeight] = useState(70); // percentage
  const [isResizing, setIsResizing] = useState(false);

  const {
    projects,
    currentProject,
    setCurrentProject,
    loadProjects,
    loadProject,
  } = useProjectStore();
  const { loadRuns, startQAProcess, runs } = useRunStore();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [project, setProject] = useState<any>(null);
  const projectRuns = runs[id!] || [];

  // Set dynamic page title based on project
  usePageTitle(project ? `${project.title} - Project` : "Project Details");

  // Load user's AI preference
  const loadUserAIPreference = useCallback(async () => {
    setIsLoadingAIPreference(true);
    try {
      const preference = await userPreferenceApi.getUserAIPreference();
      setUserAIPreference(preference);
    } catch (error) {
      console.error("Failed to load user AI preference:", error);
    } finally {
      setIsLoadingAIPreference(false);
    }
  }, []);

  // Update user's AI preference
  const handleAIModelChange = async (aiMode: string | null) => {
    setIsUpdatingAIPreference(true);
    try {
      const updatedPreference =
        await userPreferenceApi.updateUserAIPreference(aiMode);
      setUserAIPreference(updatedPreference);

      const modeLabels: Record<string, string> = {
        dual: "Dual AI Mode",
        "claude-sonnet": "Claude Sonnet 4",
        "claude-haiku": "Claude 4.5 Haiku",
        "gemini-flash": "Gemini 2.5 Flash",
        "gemini-lite": "Gemini 2.5 Flash Lite",
      };

      toast({
        title: aiMode ? "AI Model Preference Updated" : "Using Admin Default",
        description: aiMode
          ? `You will now use ${modeLabels[aiMode] || aiMode} for QA analysis.`
          : `You will use the admin's default setting (${modeLabels[updatedPreference.globalAiMode] || updatedPreference.globalAiMode}).`,
      });
    } catch (error) {
      console.error("Failed to update AI preference:", error);
      toast({
        title: "Failed to update preference",
        description: "Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsUpdatingAIPreference(false);
    }
  };

  useEffect(() => {
    loadUserAIPreference();
  }, [loadUserAIPreference]);

  useEffect(() => {
    const initializeProject = async () => {
      if (!id) return;

      setIsLoadingProject(true);

      try {
        // Always try to load the project directly from API
        const loadedProject = await loadProject(id);
        console.log("Loaded project:", loadedProject);

        setProject(loadedProject);
        setCurrentProject(loadedProject);
        loadRuns(loadedProject.id);
        loadProjectStatus(loadedProject.id);
        loadSegmentsData(loadedProject.id);

        // Load saved project instructions if they exist
        if (loadedProject.projectInstructions) {
          try {
            const savedInstructions = JSON.parse(
              loadedProject.projectInstructions,
            );
            setProjectInstructions({
              projectContext: savedInstructions.projectContext || "",
              tone: savedInstructions.tone || "",
              genderHandling: savedInstructions.genderHandling || "",
              styleGuideHighlights:
                savedInstructions.styleGuideHighlights || "",
            });
            setAudience(savedInstructions.audience || "");
          } catch (e) {
            console.error("Failed to parse project instructions:", e);
          }
        }
      } catch (error) {
        console.error("Failed to load project:", error);
        if ((error as any)?.response?.status === 403) {
          setIsPrivate(true);
          setIsLoadingProject(false);
          return;
        }
        // If loading fails, try to find in existing projects
        const existingProject =
          projects.find((p) => p.id === id) || currentProject;
        if (existingProject && existingProject.id === id) {
          setProject(existingProject);
          setCurrentProject(existingProject);
          loadRuns(existingProject.id);
          loadProjectStatus(existingProject.id);
          loadSegmentsData(existingProject.id);

          // Load saved project instructions if they exist
          if (existingProject.projectInstructions) {
            try {
              const savedInstructions = JSON.parse(
                existingProject.projectInstructions,
              );
              setProjectInstructions({
                projectContext: savedInstructions.projectContext || "",
                tone: savedInstructions.tone || "",
                genderHandling: savedInstructions.genderHandling || "",
                styleGuideHighlights:
                  savedInstructions.styleGuideHighlights || "",
              });
              setAudience(savedInstructions.audience || "");
            } catch (e) {
              console.error("Failed to parse project instructions:", e);
            }
          }
        }
      } finally {
        setIsLoadingProject(false);
      }
    };

    initializeProject();
  }, [id]); // Only depend on id to avoid infinite re-renders

  // Add event listeners for job status updates
  useEffect(() => {
    const handleJobStarted = async (event: CustomEvent) => {
      const { projectId } = event.detail;
      if (projectId === project?.id) {
        // Immediately refresh project status when job starts
        const updatedProject = await loadProject(projectId);
        setProject(updatedProject);
        setCurrentProject(updatedProject);
      }
    };

    const handleJobCompleted = async (event: CustomEvent) => {
      const { jobId, success } = event.detail;
      if (project?.id) {
        // Refresh project status and data when job completes
        const updatedProject = await loadProject(project.id);
        setProject(updatedProject);
        setCurrentProject(updatedProject);
        loadProjectStatus(project.id);
        loadSegmentsData(project.id);

        // Navigate to AI QA tab to view results
        setActiveTab("qa-analyses");
      }
    };

    // Add event listeners
    window.addEventListener("job-started", handleJobStarted as EventListener);
    window.addEventListener(
      "job-completed",
      handleJobCompleted as EventListener,
    );

    // Cleanup
    return () => {
      window.removeEventListener(
        "job-started",
        handleJobStarted as EventListener,
      );
      window.removeEventListener(
        "job-completed",
        handleJobCompleted as EventListener,
      );
    };
  }, [project?.id]);

  // Load available QA analyses for segments tab
  const loadAvailableQAAnalyses = async (projectId: string) => {
    if (!projectId) return;

    try {
      const analyses = await qaAnalysisApi.getQAAnalysesByProjectId(projectId);
      setAvailableQAAnalyses(analyses);

      // Auto-select the latest analysis if none is selected
      if (analyses.length > 0 && !selectedQAAnalysisForSegments) {
        setSelectedQAAnalysisForSegments(analyses[0].id);
      }
    } catch (error) {
      console.error("Failed to load QA analysis:", error);
      setAvailableQAAnalyses([]);
    }
  };

  // Load segments data for selected QA analysis
  const loadSegmentsData = async (projectId: string, qaAnalysisId?: string) => {
    if (!projectId) return;

    const targetQAAnalysisId = qaAnalysisId || selectedQAAnalysisForSegments;
    if (!targetQAAnalysisId) {
      // Load available analyses first
      await loadAvailableQAAnalyses(projectId);
      return;
    }

    setIsLoadingSegments(true);
    try {
      const [statsData, segmentsData] = await Promise.all([
        qaAnalysisApi.getQAAnalysisStats(projectId).catch(() => null),
        qaAnalysisApi
          .getSegmentsByQAAnalysisId(targetQAAnalysisId)
          .catch(() => []),
      ]);

      if (statsData) {
        setQaAnalysisStats(statsData);
      }

      setSegments(segmentsData);
      setFilteredSegments(segmentsData);
    } catch (error) {
      console.error("Failed to load segments data:", error);
      setSegments([]);
      setFilteredSegments([]);
    } finally {
      setIsLoadingSegments(false);
    }
  };

  // Load segments when QA analysis selection changes
  useEffect(() => {
    if (project?.id && selectedQAAnalysisForSegments) {
      loadSegmentsData(project.id, selectedQAAnalysisForSegments);
    }
  }, [selectedQAAnalysisForSegments]);

  // Load available QA analyses when project changes
  useEffect(() => {
    if (project?.id) {
      loadAvailableQAAnalyses(project.id);
    }
  }, [project?.id]);

  // Filter segments based on current filter and search term
  useEffect(() => {
    let filtered = segments;

    // Apply filter
    switch (segmentFilter) {
      case "issues":
        // Show segments that have actual issues (exclude SKIPPED segments)
        filtered = segments.filter(
          (s) => !s.isConfirmed && s.result !== "SKIPPED",
        );
        break;
      case "confirmed":
        filtered = segments.filter((s) => s.isConfirmed);
        break;
      case "not_sure":
        filtered = segments.filter(
          (s) =>
            (s.result === "NOT_SURE" || s.result === "SKIPPED") &&
            !s.isConfirmed,
        );
        break;
      default: // 'all'
        break;
    }

    // Apply comment filter. Comments live on the segment as a JSON array and
    // the full segment list is already loaded, so this needs no server round
    // trip.
    if (commentFilter !== "all") {
      const wantsComments = commentFilter === "with";
      filtered = filtered.filter(
        (s) => ((s.comments?.length ?? 0) > 0) === wantsComments,
      );
    }

    // Apply search
    if (searchTerm) {
      filtered = filtered.filter(
        (s) =>
          s.sourceText.toLowerCase().includes(searchTerm.toLowerCase()) ||
          s.targetText.toLowerCase().includes(searchTerm.toLowerCase()) ||
          s.segmentId.toLowerCase().includes(searchTerm.toLowerCase()) ||
          s.reasons?.toLowerCase().includes(searchTerm.toLowerCase()),
      );
    }

    setFilteredSegments(filtered);
  }, [segments, segmentFilter, commentFilter, searchTerm]);

  const commentedSegmentCount = useMemo(
    () => segments.filter((s) => (s.comments?.length ?? 0) > 0).length,
    [segments],
  );

  // Handle segment row click to open detail panel
  const handleSegmentRowClick = (segment: SegmentResult, index: number) => {
    setSelectedSegment({ ...segment, index });
    setIsSegmentSheetOpen(true);

    // Scroll the clicked row into view after a small delay to account for height change
    setTimeout(() => {
      const row = document.getElementById(`segment-row-${index}`);
      if (row) {
        row.scrollIntoView({ behavior: "smooth", block: "center" });
      }
    }, 100);
  };

  // Handle panel resize
  const handleResizeStart = (e: React.MouseEvent) => {
    setIsResizing(true);
    const startY = e.clientY;
    const startHeight = panelHeight;
    const viewportHeight = window.innerHeight;

    const handleMouseMove = (e: MouseEvent) => {
      const deltaY = startY - e.clientY;
      const deltaPercent = (deltaY / viewportHeight) * 100;
      const newHeight = Math.min(Math.max(startHeight + deltaPercent, 20), 90);
      setPanelHeight(newHeight);
    };

    const handleMouseUp = () => {
      setIsResizing(false);
      document.removeEventListener("mousemove", handleMouseMove);
      document.removeEventListener("mouseup", handleMouseUp);
    };

    document.addEventListener("mousemove", handleMouseMove);
    document.addEventListener("mouseup", handleMouseUp);
  };

  // Handle segment confirmation toggle
  const handleSegmentConfirmation = async (
    segment: SegmentResult,
    isConfirmed: boolean,
  ) => {
    if (confirmingSegmentId === segment.id) return; // Prevent double-click

    setConfirmingSegmentId(segment.id);
    try {
      await qaAnalysisApi.updateSegmentConfirmation(segment.id, {
        isConfirmed,
      });

      // Update local state
      setSegments((prev) =>
        prev.map((s) =>
          s.id === segment.id
            ? { ...s, isConfirmed, reviewedAt: new Date().toISOString() }
            : s,
        ),
      );

      // Reload QA analyses list to reflect updated stats in the QA tab
      if (project?.id) {
        await loadAvailableQAAnalyses(project.id);
      }

      toast({
        title: isConfirmed ? "Segment confirmed" : "Segment unconfirmed",
        description: `Segment ${segment.segmentOrder} has been ${
          isConfirmed ? "confirmed" : "marked as unconfirmed"
        }.`,
      });
    } catch (error: any) {
      console.error("Failed to update segment confirmation:", error);
      toast({
        title: "Update failed",
        description: "Failed to update segment confirmation. Please try again.",
        variant: "destructive",
      });
    } finally {
      setConfirmingSegmentId(null);
    }
  };

  // Handle target text editing
  const handleEditTargetText = (segment: SegmentResult) => {
    setEditingSegmentId(segment.id);
    setEditedTargetText(segment.targetText);
  };

  const handleSaveTargetText = async (segmentId: string) => {
    if (savingTargetText === segmentId) return; // Prevent double-click

    setSavingTargetText(segmentId);
    try {
      const updatedSegment = await qaAnalysisApi.updateSegmentTargetText(
        segmentId,
        {
          targetText: editedTargetText,
        },
      );

      // Update local state
      setSegments((prev) =>
        prev.map((s) =>
          s.id === segmentId
            ? {
                ...s,
                targetText: updatedSegment.targetText,
                updatedAt: updatedSegment.updatedAt,
              }
            : s,
        ),
      );

      // Update selected segment if it's the one being edited
      if (selectedSegment && selectedSegment.id === segmentId) {
        setSelectedSegment({
          ...selectedSegment,
          targetText: updatedSegment.targetText,
          updatedAt: updatedSegment.updatedAt,
        });
      }

      setEditingSegmentId(null);
      setEditedTargetText("");

      toast({
        title: "Target text updated",
        description: "The translation has been saved successfully.",
      });
    } catch (error: any) {
      console.error("Failed to update target text:", error);
      toast({
        title: "Update failed",
        description: "Failed to update target text. Please try again.",
        variant: "destructive",
      });
    } finally {
      setSavingTargetText(null);
    }
  };

  const handleCancelEdit = () => {
    setEditingSegmentId(null);
    setEditedTargetText("");
  };

  // Comment management functions
  const loadSegmentComments = useCallback(async (segmentId: string) => {
    setIsLoadingComments(true);
    try {
      const comments = await qaAnalysisApi.getSegmentComments(segmentId);

      // Update the selectedSegment with the loaded comments
      if (selectedSegment && selectedSegment.id === segmentId) {
        setSelectedSegment({
          ...selectedSegment,
          comments: comments,
        });
      }

      // Also update the segment in the segments array
      setSegments((prev) =>
        prev.map((segment) =>
          segment.id === segmentId
            ? { ...segment, comments: comments }
            : segment,
        ),
      );
    } catch (error) {
      console.error("Failed to load comments:", error);
      /*toast({
        title: "Error loading comments",
        description: "Failed to load comments for this segment.",
        variant: "destructive",
      });*/
    } finally {
      setIsLoadingComments(false);
    }
  }, []);

  const handleAddComment = async () => {
    if (!selectedSegment || !newComment.trim()) return;

    setIsAddingComment(true);
    try {
      const newCommentData = await qaAnalysisApi.addSegmentComment(
        selectedSegment.id,
        newComment.trim(),
      );

      // Update selectedSegment with the new comment
      const updatedComments = [
        ...(selectedSegment.comments || []),
        newCommentData,
      ];
      setSelectedSegment({
        ...selectedSegment,
        comments: updatedComments,
      });

      // Update segments array
      setSegments((prev) =>
        prev.map((segment) =>
          segment.id === selectedSegment.id
            ? { ...segment, comments: updatedComments }
            : segment,
        ),
      );

      setNewComment("");
      toast({
        title: "Comment added",
        description: "Your comment has been added successfully.",
      });
    } catch (error) {
      console.error("Failed to add comment:", error);
      toast({
        title: "Error adding comment",
        description: "Failed to add your comment. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsAddingComment(false);
    }
  };

  const handleDeleteComment = async (commentId: string) => {
    if (!selectedSegment) return;

    setDeletingCommentId(commentId);
    try {
      await qaAnalysisApi.deleteSegmentComment(commentId);

      // Update selectedSegment by removing the deleted comment
      const updatedComments = (selectedSegment.comments || []).filter(
        (comment) => comment.id !== commentId,
      );
      setSelectedSegment({
        ...selectedSegment,
        comments: updatedComments,
      });

      // Update segments array
      setSegments((prev) =>
        prev.map((segment) =>
          segment.id === selectedSegment.id
            ? { ...segment, comments: updatedComments }
            : segment,
        ),
      );

      toast({
        title: "Comment deleted",
        description: "The comment has been deleted successfully.",
      });
    } catch (error) {
      console.error("Failed to delete comment:", error);
      toast({
        title: "Error deleting comment",
        description: "Failed to delete the comment. Please try again.",
        variant: "destructive",
      });
    } finally {
      setDeletingCommentId(null);
    }
  };

  // Load comments when a segment is selected
  useEffect(() => {
    if (selectedSegment && !selectedSegment.comments) {
      loadSegmentComments(selectedSegment.id);
    }
  }, [selectedSegment, loadSegmentComments]);

  // Handle multiple segment selection
  const handleSegmentSelect = (segmentId: string) => {
    const newSelectedIds = new Set(selectedSegmentIds);
    if (newSelectedIds.has(segmentId)) {
      newSelectedIds.delete(segmentId);
    } else {
      newSelectedIds.add(segmentId);
    }
    setSelectedSegmentIds(newSelectedIds);
  };

  // Handle select all segments (only unconfirmed segments)
  const handleSelectAll = () => {
    if (filteredSegments.length === 0) {
      return;
    }

    const allSelected = filteredSegments.every((s) =>
      selectedSegmentIds.has(s.id),
    );

    if (allSelected) {
      // Unselect all segments
      const newSelectedIds = new Set(selectedSegmentIds);
      filteredSegments.forEach((s) => newSelectedIds.delete(s.id));
      setSelectedSegmentIds(newSelectedIds);
    } else {
      // Select all segments
      const newSelectedIds = new Set(selectedSegmentIds);
      filteredSegments.forEach((s) => newSelectedIds.add(s.id));
      setSelectedSegmentIds(newSelectedIds);
    }
  };

  // Handle bulk confirm
  const handleBulkConfirm = async () => {
    if (selectedSegmentIds.size === 0 || isBulkUpdating) return;

    setIsBulkUpdating(true);
    try {
      // Only confirm segments that are not already confirmed
      const selectedSegments = segments.filter(
        (segment) => selectedSegmentIds.has(segment.id) && !segment.isConfirmed,
      );

      if (selectedSegments.length === 0) {
        setIsBulkUpdating(false);
        return;
      }

      // Update each selected segment
      await Promise.all(
        selectedSegments.map((segment) =>
          qaAnalysisApi.updateSegmentConfirmation(segment.id, {
            isConfirmed: true,
          }),
        ),
      );

      // Update local state
      setSegments((prev) =>
        prev.map((segment) =>
          selectedSegmentIds.has(segment.id)
            ? {
                ...segment,
                isConfirmed: true,
                reviewedAt: new Date().toISOString(),
              }
            : segment,
        ),
      );

      // Reload QA analyses list to reflect updated stats in the QA tab
      if (project?.id) {
        await loadAvailableQAAnalyses(project.id);
      }

      // Clear selection
      setSelectedSegmentIds(new Set());

      toast({
        title: "Bulk confirmation successful",
        description: `${selectedSegments.length} segments have been confirmed.`,
      });
    } catch (error: any) {
      console.error("Failed to bulk confirm segments:", error);
      toast({
        title: "Bulk confirmation failed",
        description: "Failed to confirm selected segments. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsBulkUpdating(false);
    }
  };

  // Handle bulk unconfirm
  const handleBulkUnconfirm = async () => {
    if (selectedSegmentIds.size === 0 || isBulkUpdating) return;

    setIsBulkUpdating(true);
    try {
      // Only unconfirm segments that are already confirmed
      const selectedSegments = segments.filter(
        (segment) => selectedSegmentIds.has(segment.id) && segment.isConfirmed,
      );

      if (selectedSegments.length === 0) {
        setIsBulkUpdating(false);
        return;
      }

      // Update each selected segment
      await Promise.all(
        selectedSegments.map((segment) =>
          qaAnalysisApi.updateSegmentConfirmation(segment.id, {
            isConfirmed: false,
          }),
        ),
      );

      // Update local state
      setSegments((prev) =>
        prev.map((segment) =>
          selectedSegmentIds.has(segment.id)
            ? {
                ...segment,
                isConfirmed: false,
                reviewedAt: new Date().toISOString(),
              }
            : segment,
        ),
      );

      // Reload QA analyses list to reflect updated stats in the QA tab
      if (project?.id) {
        await loadAvailableQAAnalyses(project.id);
      }

      // Clear selection
      setSelectedSegmentIds(new Set());

      toast({
        title: "Bulk unconfirm successful",
        description: `${selectedSegments.length} segments have been unconfirmed.`,
      });
    } catch (error: any) {
      console.error("Failed to bulk unconfirm segments:", error);
      toast({
        title: "Bulk unconfirm failed",
        description: "Failed to unconfirm selected segments. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsBulkUpdating(false);
    }
  };

  // Handle Excel export
  const handleExportExcel = async (filterType: string = "issues_only") => {
    if (!project?.id || isExporting) return;

    setIsExporting(true);
    try {
      let blob: Blob;

      // Use the selected QA analysis for segments export, or fallback to latest for project
      if (selectedQAAnalysisForSegments) {
        blob = await qaAnalysisApi.exportToExcelByQAAnalysisId(
          selectedQAAnalysisForSegments,
          filterType,
        );
      } else {
        blob = await qaAnalysisApi.exportToExcel(project.id, filterType);
      }

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `AI-QA-${project.title}-${
        new Date().toISOString().split("T")[0]
      }.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast({
        title: "Export successful",
        description: "QA analysis report has been downloaded as Excel file.",
      });
    } catch (error: any) {
      console.error("Failed to export Excel:", error);
      toast({
        title: "Export failed",
        description: "Failed to export QA analysis. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  const loadProjectStatus = async (projectId?: string) => {
    const targetProjectId = projectId || project?.id;
    if (!targetProjectId) return;

    setIsLoadingStatus(true);
    try {
      const status = await projectFilesApi.getProjectStatus(targetProjectId);
      setProjectStatus(status);

      // If files exist, load them
      if (status.hasFiles) {
        const files =
          await projectFilesApi.getProjectFilesWithUrls(targetProjectId);
        setProjectFiles(files);

        // If there's a result file, load its content
        const resultFile = files.find((file) => file.type === "result");
        if (resultFile) {
          const content = await projectFilesApi.getFileContent(
            resultFile.fileUrl,
          );
          setResultContent(content);
          return true; // Return true if result file was found and loaded
        }
      }
      return false; // Return false if no result file found
    } catch (error) {
      console.error("Failed to load project status:", error);
      return false;
    } finally {
      setIsLoadingStatus(false);
    }
  };

  // Polling function to check for QA results
  const pollForResults = async (
    projectId: string,
    maxAttempts: number = 30,
    intervalMs: number = 2000,
  ) => {
    setIsPollingForResults(true);
    let attempts = 0;

    const poll = async (): Promise<void> => {
      if (attempts >= maxAttempts) {
        setIsPollingForResults(false);
        setPollingTimeoutId(null);
        toast({
          title: "QA Analysis Timeout",
          description:
            "The QA analysis is taking longer than expected. Please check back later.",
          variant: "destructive",
        });
        return;
      }

      attempts++;
      console.log(`Polling for results - attempt ${attempts}/${maxAttempts}`);

      try {
        const hasResults = await loadProjectStatus(projectId);

        if (hasResults) {
          // Results found, stop polling and reload segments and project data
          setIsPollingForResults(false);
          setPollingTimeoutId(null);
          if (project?.id) {
            // Reload project data to get updated status
            const updatedProject = await loadProject(project.id);
            setProject(updatedProject);
            setCurrentProject(updatedProject);

            // Reload segments data
            loadSegmentsData(project.id);
          }
          toast({
            title: "QA Analysis Complete",
            description:
              "Your QA analysis results are now available. Project status updated to Completed.",
          });
          return;
        }

        // No results yet, continue polling
        const timeoutId = setTimeout(poll, intervalMs);
        setPollingTimeoutId(timeoutId);
      } catch (error) {
        console.error("Error while polling for results:", error);
        const timeoutId = setTimeout(poll, intervalMs);
        setPollingTimeoutId(timeoutId);
      }
    };

    // Start polling after a short delay to allow backend processing to begin
    const initialTimeoutId = setTimeout(poll, 3000);
    setPollingTimeoutId(initialTimeoutId);
  };

  // Cleanup polling on component unmount
  useEffect(() => {
    return () => {
      if (pollingTimeoutId) {
        clearTimeout(pollingTimeoutId);
      }
    };
  }, [pollingTimeoutId]);

  // Update job duration every second when job is running
  useEffect(() => {
    let interval: NodeJS.Timeout;

    if (currentJobId && jobStartTime) {
      interval = setInterval(() => {
        const elapsed = Date.now() - jobStartTime;
        const minutes = Math.floor(elapsed / 60000);
        const seconds = Math.floor((elapsed % 60000) / 1000);
        setJobDuration(`${minutes}:${seconds.toString().padStart(2, "0")}`);
      }, 1000);
    }

    return () => {
      if (interval) {
        clearInterval(interval);
      }
    };
  }, [currentJobId, jobStartTime]);

  const handleXliffFileSelect = (file: File | File[]) => {
    setSelectedXliffFile(file);
  };

  const handleXliffFileRemove = (index?: number) => {
    if (index !== undefined && Array.isArray(selectedXliffFile)) {
      // Remove specific file from array
      const updatedFiles = selectedXliffFile.filter((_, i) => i !== index);
      setSelectedXliffFile(updatedFiles.length > 0 ? updatedFiles : null);
    } else {
      // Remove all files
      setSelectedXliffFile(null);
    }
  };

  const handleStyleGuideSelect = async (fileOrFiles: File | File[]) => {
    const file = Array.isArray(fileOrFiles) ? fileOrFiles[0] : fileOrFiles;
    if (!file) return;
    setIsAnalyzingStyleGuide(true);
    try {
      const data = await styleGuideApi.analyze(file, id);
      setProjectInstructions((prev) => ({
        ...prev,
        tone: data.tone,
        genderHandling: data.genderHandling,
        styleGuideHighlights: data.styleGuideHighlights,
      }));
      setAudience(data.audience);
      toast({
        title: "Instructions filled",
        description: "Review the values below and save when ready.",
      });
    } catch (err: any) {
      toast({
        title: "Style guide analysis failed",
        description: extractErrorMessage(
          err,
          "Please try again or fill the fields manually.",
        ),
        variant: "destructive",
      });
    } finally {
      setIsAnalyzingStyleGuide(false);
    }
  };

  const handleCsvFileSelect = (file: File) => {
    setSelectedCsvFile(file);
  };

  const handleCsvFileRemove = () => {
    setSelectedCsvFile(null);
  };

  const handleFileUpload = async (file: File, fileType: "xliff" | "csv") => {
    if (!project?.id) return;

    setIsUploading(true);
    setUploadProgress(0);

    try {
      // Simulate upload progress
      const progressInterval = setInterval(() => {
        setUploadProgress((prev) => {
          if (prev >= 90) {
            clearInterval(progressInterval);
            return 90;
          }
          return prev + 10;
        });
      }, 200);

      // For now, just simulate a successful upload
      // In a real implementation, you would call the appropriate upload API
      await new Promise((resolve) => setTimeout(resolve, 1000));

      clearInterval(progressInterval);
      setUploadProgress(100);

      // Clear the selected file
      if (fileType === "xliff") {
        setSelectedXliffFile(null);
      } else {
        setSelectedCsvFile(null);
      }

      toast({
        title: "File uploaded successfully",
        description: `${file.name} has been uploaded to the project.`,
      });

      // Reload project status to reflect the changes
      loadProjectStatus();
    } catch (error: any) {
      console.error("Upload failed:", error);
      toast({
        title: "Upload failed",
        description:
          error.response?.data?.message ||
          "Failed to upload file. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDeleteFileClick = (file: ProjectFile) => {
    setFileToDelete(file);
    setFileDeleteDialogOpen(true);
  };

  const handleDeleteFileConfirm = async () => {
    if (!fileToDelete) return;
    setIsDeletingFile(true);
    try {
      await filesApi.deleteFile(fileToDelete.id);
      setUploadedFiles((prev) =>
        prev.filter((file) => file.id !== fileToDelete.id),
      );
      setProjectFiles((prev) =>
        prev.filter((file) => file.id !== fileToDelete.id),
      );
      toast({
        title: "File removed",
        description: "The file has been removed from this project.",
      });
    } catch (error: any) {
      console.error("Delete failed:", error);
      toast({
        title: "Failed to remove file",
        description:
          error?.response?.data?.message ||
          "Failed to remove file. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsDeletingFile(false);
      setFileDeleteDialogOpen(false);
      setFileToDelete(null);
    }
  };

  const handleDownloadFile = async (file: ProjectFile) => {
    try {
      const blob = await projectFilesApi.downloadFile(file.fileUrl);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = file.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast({
        title: "File downloaded",
        description: `${file.fileName} has been downloaded successfully.`,
      });
    } catch (error: any) {
      console.error("Download failed:", error);
      toast({
        title: "Download failed",
        description: "Failed to download file. Please try again.",
        variant: "destructive",
      });
    }
  };

  if (isLoadingProject) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  if (isPrivate) {
    return (
      <div className="container mx-auto p-6">
        <Card className="mx-auto mt-8 max-w-xl">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Lock className="h-5 w-5 text-muted-foreground" />
              Project is private
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <p className="text-sm text-muted-foreground">
              This project's content is private to its creator. Even admins
              cannot view files, analyses, or reports inside a project they
              did not create.
            </p>
            <Button variant="outline" onClick={() => navigate("/projects")}>
              Back to Projects
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="pt-4">
        <div className="text-center py-8">
          <h1 className="text-xl sm:text-2xl font-bold text-foreground mb-4">
            Project Not Found
          </h1>
          <p className="text-muted-foreground mb-4 text-sm sm:text-base px-4">
            The project you're looking for doesn't exist or you don't have
            access to it.
          </p>
          <Button asChild>
            <Link to="/projects">Back to Projects</Link>
          </Button>
        </div>
      </div>
    );
  }

  const handleUploadFiles = async () => {
    try {
      setIsUploading(true);

      // Check if any files are selected
      if (!selectedXliffFile && !selectedCsvFile) {
        toast({
          title: "No files selected",
          description: "Please select at least one file to upload.",
          variant: "destructive",
        });
        return;
      }

      if (!project?.id) {
        toast({
          title: "Project not found",
          description: "Unable to identify the current project.",
          variant: "destructive",
        });
        return;
      }

      // Detect if the selected source file is a bilingual CSV
      const firstSourceFile = Array.isArray(selectedXliffFile)
        ? selectedXliffFile[0]
        : selectedXliffFile;
      const isCsvSource =
        firstSourceFile && /\.csv$/i.test(firstSourceFile.name);

      // Upload files only (no QA analysis)
      const uploadRequest = {
        projectId: project.id,
        xliffFile: selectedXliffFile,
        termListFile: selectedCsvFile || undefined,
        fileFormat: (isCsvSource ? "csv" : "xliff") as "xliff" | "csv",
        csvSourceLanguage: isCsvSource ? csvSourceLanguage : undefined,
        csvTargetLanguage: isCsvSource ? csvTargetLanguage : undefined,
      };

      const result = await filesApi.uploadFilesOnly(uploadRequest);

      const fileCount = Array.isArray(selectedXliffFile)
        ? selectedXliffFile.length
        : 1;

      toast({
        title: "Success",
        description:
          result.message ||
          `${fileCount} file(s) uploaded successfully. You can now add project instructions and save them.`,
      });

      // Clear selected files after successful upload
      setSelectedXliffFile(null);
      setSelectedCsvFile(null);
      setCsvSourceLanguage("");
      setCsvTargetLanguage("");

      // Refresh project status and files
      loadProjectStatus();

      // Stay on Assets tab - do not navigate away
    } catch (error: any) {
      console.error("File upload failed:", error);
      toast({
        title: "Failed to upload files",
        description: error.response?.data?.message || "Please try again later.",
        variant: "destructive",
      });
    } finally {
      setIsUploading(false);
    }
  };

  const handleSaveInstructions = async () => {
    try {
      if (!project?.id) {
        toast({
          title: "Project not found",
          description: "Unable to identify the current project.",
          variant: "destructive",
        });
        return;
      }

      // Build the project instructions JSON string
      const instructionsData = {
        projectContext: projectInstructions.projectContext.trim() || undefined,
        tone: projectInstructions.tone.trim() || undefined,
        genderHandling: projectInstructions.genderHandling.trim() || undefined,
        styleGuideHighlights:
          projectInstructions.styleGuideHighlights.trim() || undefined,
        audience: audience.trim() || undefined,
      };

      // Remove undefined values
      const cleanedInstructions = Object.fromEntries(
        Object.entries(instructionsData).filter(([_, v]) => v !== undefined),
      );

      // Save to project
      await projectsApi.update(project.id, {
        projectInstructions:
          Object.keys(cleanedInstructions).length > 0
            ? JSON.stringify(cleanedInstructions)
            : undefined,
      });

      // Reload project to get updated data
      const updatedProject = await loadProject(project.id);
      setProject(updatedProject);
      setCurrentProject(updatedProject);

      toast({
        title: "Instructions saved",
        description: "Project instructions have been saved successfully.",
      });
    } catch (error: any) {
      console.error("Failed to save instructions:", error);
      toast({
        title: "Failed to save instructions",
        description: error.response?.data?.message || "Please try again later.",
        variant: "destructive",
      });
    }
  };

  const handleRunQA = async () => {
    try {
      setIsRunningQA(true);

      // Check if required files are selected
      if (!selectedXliffFile) {
        toast({
          title: "XLIFF file required",
          description:
            "Please select an XLIFF file before running QA analysis.",
          variant: "destructive",
        });
        return;
      }

      // Note: Term list is now optional - QA analysis can run without it

      if (!project?.id) {
        toast({
          title: "Project not found",
          description: "Unable to identify the current project.",
          variant: "destructive",
        });
        return;
      }

      // Extract the first XLIFF file if multiple files are selected
      const xliffFileToUse = Array.isArray(selectedXliffFile)
        ? selectedXliffFile[0]
        : selectedXliffFile;

      // Detect if the selected source file is a bilingual CSV
      const isCsvSourceQA = xliffFileToUse && /\.csv$/i.test(xliffFileToUse.name);

      // Prepare the payload for the API (now includes file uploads AND job creation)
      const runQARequest: RunQARequest = {
        projectId: project.id,
        xliffFile: xliffFileToUse,
        termListFile: selectedCsvFile || undefined, // Make optional
        projectInstructions: {
          projectContext:
            projectInstructions.projectContext.trim() || undefined,
          tone: projectInstructions.tone.trim() || undefined,
          genderHandling:
            projectInstructions.genderHandling.trim() || undefined,
          styleGuideHighlights:
            projectInstructions.styleGuideHighlights.trim() || undefined,
        },
        audience: audience.trim() || undefined,
        fileFormat: (isCsvSourceQA ? "csv" : "xliff") as "xliff" | "csv",
        csvSourceLanguage: isCsvSourceQA ? csvSourceLanguage : undefined,
        csvTargetLanguage: isCsvSourceQA ? csvTargetLanguage : undefined,
      };

      // Create the job by uploading files (which now returns a jobId)
      const { jobId } = await filesApi.upload(runQARequest);
      const startTime = Date.now();
      setCurrentJobId(jobId);
      setJobStartTime(startTime);

      // Switch to runs tab to show the progress
      setActiveTab("qa-analyses");

      // Start tracking the job with the global job tracker
      // This will handle SSE, persistence, error recovery, etc.
      await jobTracker.startTracking(
        jobId,
        project.id,
        (completedJobId, success) => {
          // Clear the local job ID when job completes
          setCurrentJobId(null);
          setJobStartTime(null);
          setJobDuration("");
          setIsRunningQA(false);

          if (success && project?.id) {
            // Reload project data on success
            loadRuns(project.id);
            loadProjectStatus();
            loadSegmentsData(project.id);

            // Navigate to AI QA tab to view results
            setActiveTab("qa-analyses");
          }
        },
      );
    } catch (error: any) {
      console.error("QA run failed:", error);
      toast({
        title: "Failed to start QA run",
        description: error.response?.data?.message || "Please try again later.",
        variant: "destructive",
      });
      setIsRunningQA(false);
    }
  };

  return (
    <>
      <div
        className={`pt-4 ${isSegmentSheetOpen ? "h-screen overflow-hidden" : ""}`}
      >
        {/* Main content wrapper */}
        <div
          className={`${isSegmentSheetOpen ? "h-[50vh] overflow-y-auto" : ""}`}
        >
          {/* Header */}
          <div className="flex flex-col gap-4 mb-6 md:flex-row md:items-center md:gap-2">
            <Button variant="ghost" size="icon" asChild className="self-start">
              <Link to="/projects">
                <ArrowLeft className="h-4 w-4 max-sm:mb-3" />
              </Link>
            </Button>
            <div className="flex-1 min-w-0">
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 mb-2">
                <h1 className="text-2xl max-sm:text-lg font-bold text-foreground truncate">
                  {project.name}
                </h1>
                <Badge
                  variant={getProjectStatusConfig(project.status).variant}
                  className="self-start"
                >
                  {getProjectStatusConfig(project.status).label}
                </Badge>
              </div>
              {project.description && (
                <p className="text-muted-foreground text-sm sm:text-base break-words">
                  {project.description}
                </p>
              )}
              <p className="text-muted-foreground text-xs sm:text-sm mt-1">
                Created: {project.createdAt.toLocaleDateString()}
              </p>
            </div>
          </div>

          {/* Tabs */}
          <Tabs value={activeTab} onValueChange={setActiveTab}>
            <TabsList id="tour-project-tabs" className="grid w-full grid-cols-5">
              <TabsTrigger
                id="tour-tab-assets"
                value="assets"
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
              >
                <FileText className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">Project Information</span>
                <span className="xs:hidden">Project Information</span>
              </TabsTrigger>
              <TabsTrigger
                id="tour-tab-qa"
                value="qa-analyses"
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
              >
                <BarChart3 className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">AI QA</span>
                <span className="xs:hidden">AI QA</span>
              </TabsTrigger>
              {/* <TabsTrigger
                value="segments"
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
              >
                <FileText className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">Segments</span>
                <span className="xs:hidden">Segments</span>
              </TabsTrigger> */}
              <TabsTrigger
                id="tour-tab-checks"
                value="qa-checks"
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
              >
                <CheckCircle className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">Traditional Checks</span>
                <span className="xs:hidden">Traditional Checks</span>
              </TabsTrigger>
              <TabsTrigger
                id="tour-tab-consistency"
                value="consistency"
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
              >
                <GitCompare className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">
                  Consistency Between Files
                </span>
                <span className="xs:hidden">Consistency Between Files</span>
              </TabsTrigger>
              <TabsTrigger
                id="tour-tab-report"
                value="consolidated-report"
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
              >
                <ClipboardList className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">Consolidated Report</span>
                <span className="xs:hidden">Consolidated Report</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="assets" className="py-4 sm:py-6">
              <ProjectAssetsTab
                isLoadingStatus={isLoadingStatus}
                selectedXliffFile={selectedXliffFile}
                selectedCsvFile={selectedCsvFile}
                csvSourceLanguage={csvSourceLanguage}
                setCsvSourceLanguage={setCsvSourceLanguage}
                csvTargetLanguage={csvTargetLanguage}
                setCsvTargetLanguage={setCsvTargetLanguage}
                isUploading={isUploading}
                uploadProgress={uploadProgress}
                projectFiles={projectFiles}
                projectInstructions={projectInstructions}
                audience={audience}
                projectStatus={projectStatus}
                currentJobId={currentJobId}
                jobStartTime={jobStartTime}
                jobDuration={jobDuration}
                isRunningQA={isRunningQA}
                project={project}
                userAIPreference={userAIPreference}
                isLoadingAIPreference={isLoadingAIPreference}
                isUpdatingAIPreference={isUpdatingAIPreference}
                isAdmin={user?.role === "admin"}
                onXliffFileSelect={handleXliffFileSelect}
                onXliffFileRemove={handleXliffFileRemove}
                onCsvFileSelect={handleCsvFileSelect}
                onCsvFileRemove={handleCsvFileRemove}
                onUploadFiles={handleUploadFiles}
                onDownloadFile={handleDownloadFile}
                onDeleteFile={handleDeleteFileClick}
                onProjectInstructionsChange={setProjectInstructions}
                onAudienceChange={setAudience}
                onStyleGuideSelect={handleStyleGuideSelect}
                isAnalyzingStyleGuide={isAnalyzingStyleGuide}
                onSaveInstructions={handleSaveInstructions}
                onAIModelChange={handleAIModelChange}
              />
            </TabsContent>

            <TabsContent value="qa-analyses" className="py-4 sm:py-6">
              <ProjectQAAnalysesTab
                projectId={id}
                selectedQAAnalysis={selectedQAAnalysis}
                project={project}
                onAnalysisSelect={setSelectedQAAnalysis}
                onActiveTabChange={(tab, qaAnalysisId) => {
                  setActiveTab(tab);
                  if (qaAnalysisId) {
                    setSelectedQAAnalysisForSegments(qaAnalysisId);
                  }
                }}
              />
            </TabsContent>

            <TabsContent value="segments" className="mt-4 sm:mt-6">
              <div className="space-y-4 sm:space-y-6">
                {/* QA Analysis Selector */}
                {availableQAAnalyses.length > 0 && (
                  <Card className="bg-transparent">
                    <CardContent className="p-4">
                      <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
                        <Label
                          htmlFor="qa-analysis-select"
                          className="text-sm font-medium whitespace-nowrap"
                        >
                          View Segments from:
                        </Label>
                        <Select
                          value={selectedQAAnalysisForSegments}
                          onValueChange={setSelectedQAAnalysisForSegments}
                        >
                          <SelectTrigger className="w-full sm:max-w-md text-xs">
                            <SelectValue placeholder="Select QA Analysis..." />
                          </SelectTrigger>
                          <SelectContent>
                            {availableQAAnalyses.map((analysis) => (
                              <SelectItem key={analysis.id} value={analysis.id}>
                                <div className="flex items-center justify-between w-full">
                                  <span>
                                    {analysis.analysisName ||
                                      `Analysis ${new Date(analysis.createdAt).toLocaleDateString()}`}
                                  </span>
                                  <span className="text-xs text-gray-500 ml-2">
                                    {analysis.totalSegments} segments •{" "}
                                    {analysis.issuesFound} issues
                                  </span>
                                </div>
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        {availableQAAnalyses.length > 1 && (
                          <Badge variant="secondary" className="text-xs">
                            {availableQAAnalyses.length} analysis available
                          </Badge>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                )}

                {isLoadingSegments ? (
                  <Card>
                    <CardContent className="p-4 sm:p-6">
                      <div className="text-center">
                        <Loader2 className="h-8 w-8 animate-spin text-primary mx-auto mb-4" />
                        <p className="text-muted-foreground text-sm sm:text-base">
                          Loading segments...
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ) : availableQAAnalyses.length === 0 ? (
                  <Card>
                    <CardHeader className="p-4 sm:p-6">
                      <CardTitle className="text-base sm:text-lg">
                        Segments
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 sm:p-6">
                      <div className="text-center py-6 sm:py-8">
                        <BarChart3 className="mx-auto h-8 w-8 sm:h-12 sm:w-12 text-muted-foreground mb-4" />
                        <h3 className="text-base sm:text-lg font-medium text-foreground mb-2">
                          No QA Analysis Found
                        </h3>
                        <p className="text-muted-foreground text-sm sm:text-base mb-4">
                          Upload files and create QA analysis to view segments.
                        </p>
                        <Button
                          variant="outline"
                          onClick={() => setActiveTab("qa-analyses")}
                          className="mt-2"
                        >
                          <BarChart3 className="h-4 w-4 mr-2" />
                          Go to QA Analysis
                        </Button>
                      </div>
                    </CardContent>
                  </Card>
                ) : !selectedQAAnalysisForSegments || segments.length === 0 ? (
                  <Card>
                    <CardHeader className="p-4 sm:p-6">
                      <CardTitle className="text-base sm:text-lg">
                        Segments
                      </CardTitle>
                    </CardHeader>
                    <CardContent className="p-4 sm:p-6">
                      <div className="text-center py-6 sm:py-8">
                        <FileText className="mx-auto h-8 w-8 sm:h-12 sm:w-12 text-muted-foreground mb-4" />
                        <h3 className="text-base sm:text-lg font-medium text-foreground mb-2">
                          No Segments Available
                        </h3>
                        <p className="text-muted-foreground text-sm sm:text-base">
                          {selectedQAAnalysisForSegments
                            ? "This QA analysis has no segments."
                            : "Select a QA analysis to view segments."}
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  <>
                    {/* Segments Header with Stats and Controls */}
                    <Card className="bg-transparent">
                      <CardHeader className="p-4 sm:p-6">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 sm:h-5 sm:w-5" />
                            <CardTitle className="text-base sm:text-lg">
                              Segments Review
                            </CardTitle>
                          </div>
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3">
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button
                                  disabled={isExporting}
                                  variant="outline"
                                  size="sm"
                                  className="w-full sm:w-auto"
                                >
                                  {isExporting ? (
                                    <>
                                      <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary mr-2"></div>
                                      <span className="text-xs sm:text-sm">
                                        Exporting...
                                      </span>
                                    </>
                                  ) : (
                                    <>
                                      <Download className="mr-2 h-4 w-4" />
                                      <span className="text-xs sm:text-sm">
                                        Export Excel
                                      </span>
                                      <ChevronDown className="ml-2 h-4 w-4" />
                                    </>
                                  )}
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() =>
                                    handleExportExcel("issues_only")
                                  }
                                  disabled={isExporting}
                                >
                                  <Download className="mr-2 h-4 w-4" />
                                  Export Segments with Issues
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  onClick={() => handleExportExcel("all")}
                                  disabled={isExporting}
                                >
                                  <Download className="mr-2 h-4 w-4" />
                                  Export All Segments
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                            {(() => {
                              const selectedSegmentsList = segments.filter(
                                (s) => selectedSegmentIds.has(s.id),
                              );
                              const unconfirmedCount =
                                selectedSegmentsList.filter(
                                  (s) => !s.isConfirmed,
                                ).length;
                              const confirmedCount =
                                selectedSegmentsList.filter(
                                  (s) => s.isConfirmed,
                                ).length;

                              return (
                                <>
                                  {unconfirmedCount > 0 && (
                                    <Button
                                      onClick={handleBulkConfirm}
                                      disabled={isBulkUpdating}
                                      size="sm"
                                      className="w-full sm:w-auto"
                                    >
                                      {isBulkUpdating ? (
                                        <>
                                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                                          <span className="text-xs sm:text-sm">
                                            Updating...
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <CheckCircle className="mr-2 h-4 w-4" />
                                          <span className="text-xs sm:text-sm">
                                            Confirm ({unconfirmedCount})
                                          </span>
                                        </>
                                      )}
                                    </Button>
                                  )}
                                  {confirmedCount > 0 && (
                                    <Button
                                      onClick={handleBulkUnconfirm}
                                      disabled={isBulkUpdating}
                                      size="sm"
                                      variant="outline"
                                      className="w-full sm:w-auto"
                                    >
                                      {isBulkUpdating ? (
                                        <>
                                          <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary mr-2"></div>
                                          <span className="text-xs sm:text-sm">
                                            Updating...
                                          </span>
                                        </>
                                      ) : (
                                        <>
                                          <XCircle className="mr-2 h-4 w-4" />
                                          <span className="text-xs sm:text-sm">
                                            Unconfirm ({confirmedCount})
                                          </span>
                                        </>
                                      )}
                                    </Button>
                                  )}
                                </>
                              );
                            })()}
                          </div>
                        </div>

                        {/* Filter Controls */}
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 mb-4">
                          <div className="flex items-center gap-2">
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={handleSelectAll}
                              disabled={filteredSegments.length === 0}
                            >
                              {filteredSegments.every((s) =>
                                selectedSegmentIds.has(s.id),
                              ) && filteredSegments.length > 0
                                ? "Deselect All"
                                : "Select All"}
                            </Button>
                            <Select
                              value={segmentFilter}
                              onValueChange={(
                                value:
                                  | "all"
                                  | "issues"
                                  | "confirmed"
                                  | "not_sure",
                              ) => setSegmentFilter(value)}
                            >
                              <SelectTrigger className="w-full sm:w-48">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">
                                  All ({segments.length} segments)
                                </SelectItem>
                                <SelectItem value="issues">
                                  Issues Only
                                </SelectItem>
                                <SelectItem value="confirmed">
                                  Confirmed
                                </SelectItem>
                                <SelectItem value="not_sure">
                                  Not Sure
                                </SelectItem>
                              </SelectContent>
                            </Select>
                            <Select
                              value={commentFilter}
                              onValueChange={(
                                value: "all" | "with" | "without",
                              ) => setCommentFilter(value)}
                            >
                              <SelectTrigger className="w-full sm:w-48">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="all">
                                  All Comments
                                </SelectItem>
                                <SelectItem value="with">
                                  With comments ({commentedSegmentCount})
                                </SelectItem>
                                <SelectItem value="without">
                                  Without comments
                                </SelectItem>
                              </SelectContent>
                            </Select>
                          </div>
                          <div className="flex-1">
                            <div className="relative">
                              <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
                              <Input
                                placeholder="Search in source | Search in target"
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="pl-8"
                              />
                            </div>
                          </div>
                        </div>
                      </CardHeader>
                      <CardContent className="p-4 sm:p-6">
                        <div className="space-y-4 sm:space-y-6">
                          {/* Segments Table */}
                          <div className="border rounded-lg">
                            <div className="overflow-x-auto">
                              {/* Table Header (Fixed) */}
                              <div className="border-b bg-muted/50">
                                <table className="w-full table bg-transparent">
                                  <thead>
                                    <tr>
                                      <th
                                        className="p-2 sm:p-3 text-left text-xs sm:text-sm w-10"
                                        onClick={(e) => e.stopPropagation()}
                                      >
                                        <Checkbox
                                          checked={
                                            filteredSegments.length > 0 &&
                                            filteredSegments.every((s) =>
                                              selectedSegmentIds.has(s.id),
                                            )
                                          }
                                          onCheckedChange={handleSelectAll}
                                          aria-label="Select all segments"
                                        />
                                      </th>
                                      <th className="p-2 sm:p-3 text-left text-xs sm:text-sm">
                                        #
                                      </th>
                                      <th className="p-2 sm:p-3 text-left text-xs sm:text-sm">
                                        <span className="hidden sm:inline">
                                          Source Text
                                        </span>
                                        <span className="sm:hidden">
                                          Source
                                        </span>
                                        {qaAnalysisStats?.sourceLanguage && (
                                          <span className="text-muted-foreground font-normal text-xs">
                                            <span className="hidden sm:inline">{` (${qaAnalysisStats.sourceLanguage})`}</span>
                                            <span className="sm:hidden">{` (${qaAnalysisStats.sourceLanguage.slice(0, 2)})`}</span>
                                          </span>
                                        )}
                                      </th>
                                      <th className="p-2 sm:p-3 text-left text-xs sm:text-sm">
                                        <span className="hidden sm:inline">
                                          Target Text
                                        </span>
                                        <span className="sm:hidden">
                                          Target
                                        </span>
                                        {qaAnalysisStats?.targetLanguage && (
                                          <span className="text-muted-foreground font-normal text-xs">
                                            <span className="hidden sm:inline">{` (${qaAnalysisStats.targetLanguage})`}</span>
                                            <span className="sm:hidden">{` (${qaAnalysisStats.targetLanguage.slice(0, 2)})`}</span>
                                          </span>
                                        )}
                                      </th>
                                      <th className="p-2 sm:p-3 text-left text-xs sm:text-sm">
                                        <span className="hidden sm:inline">
                                          QA Status
                                        </span>
                                        <span className="sm:hidden">
                                          Status
                                        </span>
                                      </th>
                                    </tr>
                                  </thead>
                                  <tbody>
                                    {filteredSegments.map((segment, index) => (
                                      <tr
                                        id={`segment-row-${index}`}
                                        key={segment.id}
                                        className={`border-b hover:bg-muted/20 cursor-pointer transition-colors ${
                                          selectedSegment?.id === segment.id
                                            ? "bg-primary/10 ring-2 ring-primary/20"
                                            : index % 2 === 0
                                              ? "bg-background"
                                              : "bg-muted/10"
                                        }`}
                                        onClick={() =>
                                          handleSegmentRowClick(segment, index)
                                        }
                                      >
                                        {/* Checkbox for selection */}
                                        <td
                                          className="p-2 sm:p-3 text-left w-10"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <Checkbox
                                            checked={selectedSegmentIds.has(
                                              segment.id,
                                            )}
                                            onCheckedChange={() =>
                                              handleSegmentSelect(segment.id)
                                            }
                                            aria-label={`Select segment ${segment.segmentOrder}`}
                                          />
                                        </td>
                                        {/* Serial Number */}
                                        <td className="p-2 sm:p-3 text-left">
                                          <span className="text-xs sm:text-sm font-medium text-foreground">
                                            <CommentIndicator
                                              count={
                                                segment.comments?.length ?? 0
                                              }
                                            />
                                            {segment.segmentOrder}
                                          </span>
                                        </td>
                                        {/* Source Text */}
                                        <td className="p-2 sm:p-3 text-left max-w-[120px] sm:max-w-none">
                                          <div className="text-xs sm:text-sm text-muted-foreground">
                                            <span className="hidden sm:inline">
                                              {segment.sourceText}
                                            </span>
                                            <span
                                              className="sm:hidden"
                                              title={segment.sourceText}
                                            >
                                              {segment.sourceText.length > 50
                                                ? segment.sourceText.slice(
                                                    0,
                                                    47,
                                                  ) + "..."
                                                : segment.sourceText}
                                            </span>
                                          </div>
                                        </td>
                                        {/* Target Text */}
                                        <td className="p-2 sm:p-3 text-left max-w-[120px] sm:max-w-none">
                                          <div className="text-xs sm:text-sm text-foreground p-1">
                                            <span className="hidden sm:inline">
                                              {segment.targetText}
                                            </span>
                                            <span
                                              className="sm:hidden"
                                              title={segment.targetText}
                                            >
                                              {segment.targetText.length > 50
                                                ? segment.targetText.slice(
                                                    0,
                                                    47,
                                                  ) + "..."
                                                : segment.targetText}
                                            </span>
                                          </div>
                                          {segment.reasons &&
                                            !segment.isConfirmed && (
                                              <div className="text-xs text-red-600 mt-1 italic">
                                                <span className="hidden sm:inline">
                                                  Issues: {segment.reasons}
                                                </span>
                                                <span
                                                  className="sm:hidden"
                                                  title={segment.reasons}
                                                >
                                                  ⚠️{" "}
                                                  {segment.reasons.length > 30
                                                    ? segment.reasons.slice(
                                                        0,
                                                        27,
                                                      ) + "..."
                                                    : segment.reasons}
                                                </span>
                                              </div>
                                            )}
                                          {segment.suggestedFix &&
                                            !segment.isConfirmed && (
                                              <div className="text-xs text-green-700 mt-1 italic">
                                                <span className="hidden sm:inline">
                                                  Suggestion:{" "}
                                                  {segment.suggestedFix}
                                                </span>
                                                <span
                                                  className="sm:hidden"
                                                  title={segment.suggestedFix}
                                                >
                                                  💡{" "}
                                                  {segment.suggestedFix.length >
                                                  30
                                                    ? segment.suggestedFix.slice(
                                                        0,
                                                        27,
                                                      ) + "..."
                                                    : segment.suggestedFix}
                                                </span>
                                              </div>
                                            )}
                                        </td>
                                        {/* QA Status */}
                                        <td className="p-2 sm:p-3 text-left">
                                          {segment.isConfirmed ||
                                          (segment.result === "YES" &&
                                            segment.reviewedAt === null) ? (
                                            <div className="flex items-center">
                                              <CheckCircle className="h-3 w-3 sm:h-4 sm:w-4 text-green-600 mr-1 sm:mr-2" />
                                              <span className="text-xs sm:text-sm text-green-700">
                                                <span className="hidden sm:inline">
                                                  Confirmed
                                                </span>
                                                <span className="sm:hidden">
                                                  ✓
                                                </span>
                                              </span>
                                            </div>
                                          ) : segment.result === "SKIPPED" ? (
                                            <div className="flex items-center">
                                              <CheckCircle className="h-3 w-3 sm:h-4 sm:w-4 text-gray-400 mr-1 sm:mr-2" />
                                              <span className="text-xs sm:text-sm text-gray-600">
                                                <span className="hidden sm:inline">
                                                  Skipped
                                                </span>
                                                <span className="sm:hidden">
                                                  -
                                                </span>
                                              </span>
                                            </div>
                                          ) : (
                                            <div className="flex items-center">
                                              <XCircle className="h-3 w-3 sm:h-4 sm:w-4 text-red-600 mr-1 sm:mr-2" />
                                              <span className="text-xs sm:text-sm text-red-700">
                                                <span className="hidden sm:inline">
                                                  Issues
                                                </span>
                                                <span className="sm:hidden">
                                                  ⚠
                                                </span>
                                              </span>
                                            </div>
                                          )}
                                        </td>
                                        {/* Actions */}
                                        <td
                                          className="p-2 sm:p-3 text-left"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <>
                                            {confirmingSegmentId ===
                                            segment.id ? (
                                              <Loader2 className="h-3 w-3 sm:h-4 sm:w-4 animate-spin text-primary mx-auto" />
                                            ) : (
                                              <>
                                                {!segment.isConfirmed ? (
                                                  <Check
                                                    onClick={() => {
                                                      handleSegmentConfirmation(
                                                        segment,
                                                        true,
                                                      );
                                                    }}
                                                    className="h-3 w-3 sm:h-4 sm:w-4 text-gray-300 hover:text-green-600 cursor-pointer"
                                                  />
                                                ) : null}
                                                {segment.isConfirmed ? (
                                                  <Check
                                                    onClick={() => {
                                                      handleSegmentConfirmation(
                                                        segment,
                                                        false,
                                                      );
                                                    }}
                                                    className="h-3 w-3 sm:h-4 sm:w-4 text-green-600 hover:text-gray-600 cursor-pointer"
                                                  />
                                                ) : null}
                                              </>
                                            )}
                                          </>
                                        </td>
                                      </tr>
                                    ))}
                                  </tbody>
                                </table>
                              </div>
                            </div>

                            {/* Footer with segment count */}
                            <div className="p-2 sm:p-4 border-t bg-muted/20">
                              <p className="text-xs sm:text-sm text-muted-foreground text-center">
                                <span className="hidden sm:inline">
                                  Showing {filteredSegments.length} of{" "}
                                  {segments.length} segments
                                </span>
                                <span className="sm:hidden">
                                  {filteredSegments.length}/{segments.length}
                                </span>
                              </p>
                            </div>
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                  </>
                )}
              </div>
            </TabsContent>

            <TabsContent value="qa-checks" className="py-4 sm:py-6">
              {/* <QAChecksTab */}
              <UnifiedChecksTab
                projectId={id!}
                availableQAAnalyses={availableQAAnalyses}
                selectedQAAnalysisId={selectedQAAnalysisForSegments}
                onQAAnalysisChange={setSelectedQAAnalysisForSegments}
              />
            </TabsContent>

            <TabsContent value="consistency" className="py-4 sm:py-6">
              <CrossFileConsistencyTab
                projectId={id!}
                projectFiles={projectFiles}
              />
            </TabsContent>
            <TabsContent value="consolidated-report" className="py-4 sm:py-6">
              <ConsolidatedReportTab projectId={id!} projectName={project?.title} />
            </TabsContent>

            <TabsContent value="settings" className="mt-6">
              <Card>
                <CardHeader>
                  <CardTitle>Project Settings</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-4">
                    <div>
                      <h4 className="font-medium mb-2">Project Information</h4>
                      <p className="text-sm text-muted-foreground">
                        Created: {project.createdAt.toLocaleDateString()}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        Last Updated: {project.updatedAt.toLocaleDateString()}
                      </p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>
          </Tabs>
        </div>
      </div>

      <SegmentDetailPanel
        isOpen={isSegmentSheetOpen}
        onClose={() => setIsSegmentSheetOpen(false)}
        selectedSegment={selectedSegment}
        segments={segments}
        qaAnalysisStats={qaAnalysisStats}
        newComment={newComment}
        isAddingComment={isAddingComment}
        isLoadingComments={isLoadingComments}
        deletingCommentId={deletingCommentId}
        confirmingSegmentId={confirmingSegmentId}
        onAddComment={handleAddComment}
        onDeleteComment={handleDeleteComment}
        onSegmentConfirmation={handleSegmentConfirmation}
        setNewComment={setNewComment}
        setSelectedSegment={setSelectedSegment}
      />
      <DeleteConfirmationDialog
        isOpen={fileDeleteDialogOpen}
        onClose={() => {
          setFileDeleteDialogOpen(false);
          setFileToDelete(null);
        }}
        onConfirm={handleDeleteFileConfirm}
        title="Remove file?"
        description="Remove this file from the project. QA analyses already run on it will stay visible in your history. This cannot be undone."
        itemName={fileToDelete?.fileName}
        confirmText="Remove"
        isLoading={isDeletingFile}
      />
    </>
  );
}
