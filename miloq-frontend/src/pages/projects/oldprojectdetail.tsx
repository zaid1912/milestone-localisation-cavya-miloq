/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState, useCallback } from "react";
import { useParams, Link } from "react-router-dom";
import { useProjectStore } from "@/store/useProjectStore";
import { useRunStore } from "@/store/useRunStore";
import { useAuthStore } from "@/store/useAuthStore";
import { usePageTitle } from "@/hooks/usePageTitle";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { getProjectStatusConfig, getRunStatusConfig } from "@/lib/statusConfig";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { FileUpload } from "@/components/ui/FileUpload";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import {
  ArrowLeft,
  FileText,
  X,
  Settings,
  Download,
  BarChart3,
  FileSpreadsheet,
  CheckCircle,
  Check,
  XCircle,
  Search,
  Eye,
  Calendar,
  AlertCircle,
  Lightbulb,
  Save,
  MessageCircle,
  Play,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { jobTracker } from "@/lib/jobTracker";
import SegmentDetailPanel from "@/components/projects/SegmentDetailPanel";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeHighlight from "rehype-highlight";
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
} from "@/lib/api";
import { Avatar, AvatarFallback, AvatarImage } from "@radix-ui/react-avatar";
import { QAAnalysisList } from "@/components/qa-analysis/QAAnalysisList";

export default function ProjectDetail() {
  const { id } = useParams<{ id: string }>();
  const [activeTab, setActiveTab] = useState("assets");

  const [selectedXliffFile, setSelectedXliffFile] = useState<File | null>(null);
  const [selectedCsvFile, setSelectedCsvFile] = useState<File | null>(null);
  const [projectInstructions, setProjectInstructions] = useState({
    // projectId: "",
    // domain: "",
    // clientName: "",
    projectContext: "",
    tone: "",
    genderHandling: "",
    styleGuideHighlights: "",
  });
  const [audience, setAudience] = useState("");
  const [uploadedFiles, setUploadedFiles] = useState<FileUploadResponse[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isRunningQA, setIsRunningQA] = useState(false);
  const [projectStatus, setProjectStatus] = useState<ProjectFileStatus | null>(
    null
  );
  const [projectFiles, setProjectFiles] = useState<ProjectFile[]>([]);
  const [resultContent, setResultContent] = useState<string>("");
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [isLoadingProject, setIsLoadingProject] = useState(false);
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
  const [searchTerm, setSearchTerm] = useState("");
  const [isLoadingSegments, setIsLoadingSegments] = useState(false);
  const [selectedSegment, setSelectedSegment] = useState<SegmentResult | null>(
    null
  );
  const [isSegmentSheetOpen, setIsSegmentSheetOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Multiple selection state
  const [selectedSegmentIds, setSelectedSegmentIds] = useState<Set<string>>(
    new Set()
  );
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  // Individual segment confirmation loading state
  const [confirmingSegmentId, setConfirmingSegmentId] = useState<string | null>(
    null
  );

  // Target text editing state
  const [editingSegmentId, setEditingSegmentId] = useState<string | null>(null);
  const [editedTargetText, setEditedTargetText] = useState<string>("");
  const [savingTargetText, setSavingTargetText] = useState<string | null>(null);

  // Comments state
  const [newComment, setNewComment] = useState<string>("");
  const [isAddingComment, setIsAddingComment] = useState(false);
  const [isLoadingComments, setIsLoadingComments] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(
    null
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
  const { user } = useAuthStore();

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [project, setProject] = useState<any>(null);
  const projectRuns = runs[id!] || [];

  // Set dynamic page title based on project
  usePageTitle(project ? `${project.title} - Project` : "Project Details");

  useEffect(() => {
    const initializeProject = async () => {
      if (!id) return;

      setIsLoadingProject(true);

      try {
        // Always try to load the project directly from API
        const loadedProject = await loadProject(id);

        setProject(loadedProject);
        setCurrentProject(loadedProject);
        loadRuns(loadedProject.id);
        loadProjectStatus(loadedProject.id);
        loadSegmentsData(loadedProject.id);
      } catch (error) {
        console.error("Failed to load project:", error);
        // If loading fails, try to find in existing projects
        const existingProject =
          projects.find((p) => p.id === id) || currentProject;
        if (existingProject && existingProject.id === id) {
          setProject(existingProject);
          setCurrentProject(existingProject);
          loadRuns(existingProject.id);
          loadProjectStatus(existingProject.id);
          loadSegmentsData(existingProject.id);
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
      }
    };

    // Add event listeners
    window.addEventListener("job-started", handleJobStarted as EventListener);
    window.addEventListener(
      "job-completed",
      handleJobCompleted as EventListener
    );

    // Cleanup
    return () => {
      window.removeEventListener(
        "job-started",
        handleJobStarted as EventListener
      );
      window.removeEventListener(
        "job-completed",
        handleJobCompleted as EventListener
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
      console.error("Failed to load QA analyses:", error);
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
        filtered = segments.filter((s) => s.result === "NO" && !s.isConfirmed);
        break;
      case "confirmed":
        filtered = segments.filter((s) => s.result === "YES" || s.isConfirmed);
        break;
      case "not_sure":
        filtered = segments.filter((s) => s.result === "NOT_SURE");
        break;
      default: // 'all'
        break;
    }

    // Apply search
    if (searchTerm) {
      filtered = filtered.filter(
        (s) =>
          s.sourceText.toLowerCase().includes(searchTerm.toLowerCase()) ||
          s.targetText.toLowerCase().includes(searchTerm.toLowerCase()) ||
          s.segmentId.toLowerCase().includes(searchTerm.toLowerCase()) ||
          s.reasons?.toLowerCase().includes(searchTerm.toLowerCase())
      );
    }

    setFilteredSegments(filtered);
  }, [segments, segmentFilter, searchTerm]);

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
    isConfirmed: boolean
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
            : s
        )
      );

      // Reload stats to reflect the change
      if (project?.id) {
        const updatedStats = await qaAnalysisApi.getQAAnalysisStats(project.id);
        setQaAnalysisStats(updatedStats);
      }

      toast({
        title: isConfirmed ? "Segment confirmed" : "Segment unconfirmed",
        description: `Segment ${segment.segmentId} has been ${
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
        }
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
            : s
        )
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
            : segment
        )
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
        newComment.trim()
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
            : segment
        )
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
        (comment) => comment.id !== commentId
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
            : segment
        )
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
    const unconfirmedSegments = filteredSegments.filter((s) => !s.isConfirmed);

    if (unconfirmedSegments.length === 0) {
      return; // No unconfirmed segments to select
    }

    const allUnconfirmedSelected = unconfirmedSegments.every((s) =>
      selectedSegmentIds.has(s.id)
    );

    if (allUnconfirmedSelected) {
      // Unselect all unconfirmed segments
      const newSelectedIds = new Set(selectedSegmentIds);
      unconfirmedSegments.forEach((s) => newSelectedIds.delete(s.id));
      setSelectedSegmentIds(newSelectedIds);
    } else {
      // Select all unconfirmed segments
      const newSelectedIds = new Set(selectedSegmentIds);
      unconfirmedSegments.forEach((s) => newSelectedIds.add(s.id));
      setSelectedSegmentIds(newSelectedIds);
    }
  };

  // Handle bulk confirm
  const handleBulkConfirm = async () => {
    if (selectedSegmentIds.size === 0 || isBulkUpdating) return;

    setIsBulkUpdating(true);
    try {
      const selectedSegments = segments.filter((segment) =>
        selectedSegmentIds.has(segment.id)
      );

      // Update each selected segment
      await Promise.all(
        selectedSegments.map((segment) =>
          qaAnalysisApi.updateSegmentConfirmation(segment.id, {
            isConfirmed: true,
          })
        )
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
            : segment
        )
      );

      // Reload stats to reflect the changes
      if (project?.id) {
        const updatedStats = await qaAnalysisApi.getQAAnalysisStats(project.id);
        setQaAnalysisStats(updatedStats);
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

  // Handle Excel export
  const handleExportExcel = async () => {
    if (!project?.id || isExporting) return;

    setIsExporting(true);
    try {
      let blob: Blob;

      // Use the selected QA analysis for segments export, or fallback to latest for project
      if (selectedQAAnalysisForSegments) {
        blob = await qaAnalysisApi.exportToExcelByQAAnalysisId(
          selectedQAAnalysisForSegments
        );
      } else {
        blob = await qaAnalysisApi.exportToExcel(project.id);
      }

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `QA-Analysis-${project.title}-${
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
            resultFile.fileUrl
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
    intervalMs: number = 2000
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

  const handleXliffFileSelect = (file: File) => {
    setSelectedXliffFile(file);
  };

  const handleXliffFileRemove = () => {
    setSelectedXliffFile(null);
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

  const handleDeleteFile = async (fileId: string) => {
    try {
      await filesApi.deleteFile(fileId);
      setUploadedFiles((prev) => prev.filter((file) => file.id !== fileId));
      toast({
        title: "File deleted",
        description: "The file has been removed from the project.",
      });
    } catch (error: any) {
      console.error("Delete failed:", error);
      toast({
        title: "Delete failed",
        description: "Failed to delete file. Please try again.",
        variant: "destructive",
      });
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
      <div className="pt-4">
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 sm:h-12 sm:w-12 border-b-2 border-primary mx-auto mb-4"></div>
          <h1 className="text-xl sm:text-2xl font-bold text-foreground mb-4">
            Loading Project Details...
          </h1>
          <p className="text-muted-foreground text-sm sm:text-base px-4">
            Please wait while we load the project details.
          </p>
        </div>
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

      // Check if required files are selected
      if (!selectedXliffFile) {
        toast({
          title: "XLIFF file required",
          description: "Please select an XLIFF file before uploading.",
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

      // Upload files only (no QA analysis)
      const uploadRequest = {
        projectId: project.id,
        xliffFile: selectedXliffFile,
        termListFile: selectedCsvFile || undefined,
      };

      const result = await filesApi.uploadFilesOnly(uploadRequest);

      toast({
        title: "Success",
        description:
          "Files uploaded successfully. You can now start QA analyses from the QA Analyses tab.",
      });

      // Clear selected files after successful upload
      setSelectedXliffFile(null);
      setSelectedCsvFile(null);

      // Refresh project status and files
      loadProjectStatus();

      // Switch to QA analyses tab
      setActiveTab("qa-analyses");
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

      // Prepare the payload for the API (now includes file uploads AND job creation)
      const runQARequest: RunQARequest = {
        projectId: project.id,
        xliffFile: selectedXliffFile,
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
          }
        }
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
            <TabsList className="grid w-full grid-cols-3">
              <TabsTrigger
                value="assets"
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
              >
                <FileText className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">Assets</span>
                <span className="xs:hidden">Assets</span>
              </TabsTrigger>
              <TabsTrigger
                value="qa-analyses"
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
              >
                <BarChart3 className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">QA Analyses</span>
                <span className="xs:hidden">QA</span>
              </TabsTrigger>
              <TabsTrigger
                value="segments"
                className="flex items-center gap-1 sm:gap-2 text-xs sm:text-sm"
              >
                <FileText className="h-3 w-3 sm:h-4 sm:w-4" />
                <span className="hidden xs:inline">Segments</span>
                <span className="xs:hidden">Segments</span>
              </TabsTrigger>
            </TabsList>

            <TabsContent value="assets" className="py-4 sm:py-6">
              <div className="space-y-4 sm:space-y-6">
                {isLoadingStatus ? (
                  <Card>
                    <CardContent className="p-4 sm:p-6">
                      <div className="text-center">
                        <div className="animate-spin rounded-full h-6 w-6 sm:h-8 sm:w-8 border-b-2 border-primary mx-auto mb-4"></div>
                        <p className="text-muted-foreground text-sm sm:text-base">
                          Checking project status...
                        </p>
                      </div>
                    </CardContent>
                  </Card>
                ) : (
                  <div className="space-y-6">
                    {/* File Upload Form - Always available for multiple file uploads */}
                    <Card>
                      <CardHeader className="p-6 md:px-4 md:pb-0">
                        <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                          <FileText className="h-4 w-4 sm:h-5 sm:w-5" />
                          Upload Files
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="p-4 sm:p-6">
                        <div className="space-y-4 sm:space-y-6">
                          {/* XLIFF File Upload */}
                          <div className="space-y-2">
                            <Label
                              htmlFor="xliff-file"
                              className="text-sm font-medium"
                            >
                              XLIFF File{" "}
                              <span className="text-destructive">*</span>
                            </Label>
                            <FileUpload
                              onFileSelect={handleXliffFileSelect}
                              onFileRemove={handleXliffFileRemove}
                              selectedFile={selectedXliffFile}
                              isUploading={isUploading}
                              uploadProgress={uploadProgress}
                              accept=".xliff,.xlf"
                              maxSize={10}
                              title="Upload XLIFF File"
                              description="Drag and drop your XLIFF file here, or click to browse"
                              fileType="xliff"
                            />
                          </div>

                          {/* Term List File Upload */}
                          <div className="space-y-2">
                            <Label
                              htmlFor="csv-file"
                              className="text-sm font-medium"
                            >
                              Term List File{" "}
                              <span className="text-muted-foreground">
                                (Optional)
                              </span>
                            </Label>
                            <FileUpload
                              onFileSelect={handleCsvFileSelect}
                              onFileRemove={handleCsvFileRemove}
                              selectedFile={selectedCsvFile}
                              isUploading={isUploading}
                              uploadProgress={uploadProgress}
                              accept=".csv,.xlsx,.xls"
                              maxSize={5}
                              title="Upload Term List File"
                              description="Drag and drop your term list CSV, XLSX, or XLS file here, or click to browse"
                              fileType="csv"
                            />
                            {/* {selectedCsvFile && (
                            <Button
                              onClick={() =>
                                handleFileUpload(selectedCsvFile, "csv")
                              }
                              disabled={isUploading}
                              className="w-full"
                            >
                              {isUploading ? (
                                <>
                                  <Upload className="mr-2 h-4 w-4 animate-spin" />
                                  Uploading Term List...
                                </>
                              ) : (
                                <>
                                  <Upload className="mr-2 h-4 w-4" />
                                  Upload Term List File
                                </>
                              )}
                            </Button>
                          )} */}
                          </div>

                          {/* Upload Files Button */}
                          <div className="pt-2 sm:pt-4">
                            <Button
                              onClick={handleUploadFiles}
                              disabled={isUploading}
                              className="w-full"
                              size="lg"
                            >
                              {isUploading ? (
                                <>
                                  <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                  <span className="text-sm sm:text-base">
                                    Uploading Files...
                                  </span>
                                </>
                              ) : (
                                <>
                                  <FileText className="mr-2 h-4 w-4" />
                                  <span className="text-sm sm:text-base">
                                    Upload Files
                                  </span>
                                </>
                              )}
                            </Button>
                            {currentJobId && (
                              <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                                <div className="text-center text-sm text-blue-700">
                                  <p className="font-medium">
                                    Job ID: {currentJobId}
                                  </p>
                                  <p className="font-medium text-orange-600">
                                    Status: In Progress
                                  </p>
                                  {jobStartTime && (
                                    <p className="text-xs mt-1">
                                      Started:{" "}
                                      {new Date(
                                        jobStartTime
                                      ).toLocaleTimeString()}
                                      {jobDuration &&
                                        ` | Duration: ${jobDuration}`}
                                    </p>
                                  )}
                                  <p>
                                    Processing in background - check toast
                                    notifications for progress
                                  </p>
                                  <p className="text-xs mt-1">
                                    ✨ You can safely leave this page - tracking
                                    continues automatically!
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className="p-4 sm:p-6">
                        <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                          <FileText className="h-4 w-4 sm:h-5 sm:w-5" />
                          Project Files
                        </CardTitle>
                      </CardHeader>
                      <CardContent>
                        {projectFiles.length === 0 ? (
                          <div className="text-center py-8">
                            <FileText className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                            <h3 className="text-lg font-medium text-foreground mb-2">
                              No Files Available
                            </h3>
                            <p className="text-muted-foreground">
                              Files will appear here once uploaded and
                              processed.
                            </p>
                          </div>
                        ) : (
                          <div className="space-y-3">
                            {projectFiles.map((file) => (
                              <div
                                key={file.id}
                                className="flex items-center justify-between p-3 border rounded-lg"
                              >
                                <div className="flex items-center gap-3">
                                  <div className="p-2 bg-gray-100 dark:bg-gray-800 rounded-lg">
                                    {file.type === "xliff" ? (
                                      <FileText className="h-6 w-6 text-primary" />
                                    ) : file.type === "termList" ? (
                                      <FileSpreadsheet className="h-6 w-6 text-green-600" />
                                    ) : (
                                      <Download className="h-6 w-6 text-blue-600" />
                                    )}
                                  </div>
                                  <div>
                                    <p className="font-medium text-foreground">
                                      {file.fileName}
                                    </p>
                                    <p className="text-sm text-muted-foreground">
                                      {(file.fileSize / 1024).toFixed(1)} KB •{" "}
                                      {new Date(
                                        file.createdAt
                                      ).toLocaleDateString()}
                                    </p>
                                  </div>
                                </div>
                                <div className="flex items-center gap-2">
                                  <Badge
                                    variant="outline"
                                    className="capitalize"
                                  >
                                    {file.type}
                                  </Badge>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    onClick={() => handleDownloadFile(file)}
                                  >
                                    <Download className="h-4 w-4" />
                                  </Button>
                                </div>
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                    <Card>
                      <CardHeader className="p-4 sm:p-6">
                        <CardTitle className="flex items-center gap-2 text-lg sm:text-xl">
                          <Settings className="h-4 w-4 sm:h-5 sm:w-5" />
                          Project Instructions
                        </CardTitle>
                      </CardHeader>
                      {projectStatus?.canUpload ? (
                        <CardContent className="space-y-4">
                          {/* Project Context */}
                          <div className="space-y-2">
                            <Label
                              htmlFor="project-context"
                              className="text-sm font-medium"
                            >
                              Project Context{" "}
                              <span className="text-muted-foreground">
                                (Optional)
                              </span>
                            </Label>
                            <Textarea
                              id="project-context"
                              placeholder="Describe the project context, background, or specific requirements..."
                              value={projectInstructions.projectContext}
                              onChange={(e) =>
                                setProjectInstructions((prev) => ({
                                  ...prev,
                                  projectContext: e.target.value,
                                }))
                              }
                              disabled={isRunningQA || isUploading}
                              className="min-h-[80px]"
                            />
                          </div>

                          {/* Tone */}
                          <div className="space-y-2">
                            <Label
                              htmlFor="tone"
                              className="text-sm font-medium"
                            >
                              Tone{" "}
                              <span className="text-muted-foreground">
                                (Optional)
                              </span>
                            </Label>
                            <Textarea
                              id="tone"
                              placeholder="Specify the desired tone (e.g., formal, informal, technical, conversational)..."
                              value={projectInstructions.tone}
                              onChange={(e) =>
                                setProjectInstructions((prev) => ({
                                  ...prev,
                                  tone: e.target.value,
                                }))
                              }
                              disabled={isRunningQA || isUploading}
                              className="min-h-[80px]"
                            />
                          </div>

                          {/* Gender Handling */}
                          <div className="space-y-2">
                            <Label
                              htmlFor="gender-handling"
                              className="text-sm font-medium"
                            >
                              How to Handle Gender{" "}
                              <span className="text-muted-foreground">
                                (Optional)
                              </span>
                            </Label>
                            <Textarea
                              id="gender-handling"
                              placeholder="Provide guidelines for handling gender-specific language and terms..."
                              value={projectInstructions.genderHandling}
                              onChange={(e) =>
                                setProjectInstructions((prev) => ({
                                  ...prev,
                                  genderHandling: e.target.value,
                                }))
                              }
                              disabled={isRunningQA || isUploading}
                              className="min-h-[80px]"
                            />
                          </div>

                          {/* Style Guide Highlights */}
                          <div className="space-y-2">
                            <Label
                              htmlFor="style-guide-highlights"
                              className="text-sm font-medium"
                            >
                              Style Guide Highlights{" "}
                              <span className="text-muted-foreground">
                                (Optional)
                              </span>
                            </Label>
                            <Textarea
                              id="style-guide-highlights"
                              placeholder="Key style guide points and specific requirements..."
                              value={projectInstructions.styleGuideHighlights}
                              onChange={(e) =>
                                setProjectInstructions((prev) => ({
                                  ...prev,
                                  styleGuideHighlights: e.target.value,
                                }))
                              }
                              disabled={isRunningQA || isUploading}
                              className="min-h-[120px]"
                            />
                          </div>

                          {/* Audience */}
                          <div className="space-y-2">
                            <Label
                              htmlFor="audience"
                              className="text-sm font-medium"
                            >
                              Audience{" "}
                              <span className="text-muted-foreground">
                                (Optional)
                              </span>
                            </Label>
                            <Input
                              id="audience"
                              placeholder="Target audience for the translations..."
                              value={audience}
                              onChange={(e) => setAudience(e.target.value)}
                              disabled={isRunningQA || isUploading}
                            />
                          </div>

                          {/* Run QA Button */}
                          <div className="pt-4">
                            <Button
                              onClick={handleRunQA}
                              disabled={isRunningQA || isUploading}
                              className="w-full"
                              size="lg"
                            >
                              {isRunningQA ? (
                                <>
                                  <div className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-white border-t-transparent" />
                                  Processing QA Analysis...
                                </>
                              ) : (
                                <>
                                  <Play className="mr-2 h-4 w-4" />
                                  Run QA Analysis
                                </>
                              )}
                            </Button>
                            {currentJobId && (
                              <div className="mt-4 p-3 bg-blue-50 border border-blue-200 rounded-lg">
                                <div className="text-center text-sm text-blue-700">
                                  <p className="font-medium">
                                    Job ID: {currentJobId}
                                  </p>
                                  <p className="font-medium text-orange-600">
                                    Status: In Progress
                                  </p>
                                  {jobStartTime && (
                                    <p className="text-xs mt-1">
                                      Started:{" "}
                                      {new Date(
                                        jobStartTime
                                      ).toLocaleTimeString()}
                                      {jobDuration &&
                                        ` | Duration: ${jobDuration}`}
                                    </p>
                                  )}
                                  <p>
                                    Processing in background - check toast
                                    notifications for progress
                                  </p>
                                  <p className="text-xs mt-1">
                                    ✨ You can safely leave this page - tracking
                                    continues automatically!
                                  </p>
                                </div>
                              </div>
                            )}
                          </div>
                        </CardContent>
                      ) : (
                        <>
                          {(projectStatus?.projectInstructions ||
                            projectStatus?.audience ||
                            project?.title ||
                            project?.clientName ||
                            project?.domain) && (
                            <CardContent className="p-6">
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                {/* Project Information Column */}
                                <div className="space-y-4">
                                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider border-b pb-2">
                                    Project Information
                                  </h3>

                                  <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Target Audience
                                    </Label>
                                    <p className="mt-1 text-sm font-medium text-foreground">
                                      {projectStatus?.audience || "--"}
                                    </p>
                                  </div>

                                  <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Project Context
                                    </Label>
                                    <p className="mt-1 text-sm text-sm font-medium text-foreground leading-relaxed">
                                      {projectStatus?.projectInstructions
                                        ?.projectContext || "--"}
                                    </p>
                                  </div>

                                  <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Gender Handling
                                    </Label>
                                    <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                      {projectStatus?.projectInstructions
                                        ?.genderHandling || "--"}
                                    </p>
                                  </div>
                                </div>

                                {/* Instructions Column */}
                                <div className="space-y-4">
                                  <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider border-b pb-2">
                                    Analysis Instructions
                                  </h3>

                                  <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Tone
                                    </Label>
                                    <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                      {projectStatus?.projectInstructions
                                        ?.tone || "--"}
                                    </p>
                                  </div>

                                  <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Style Guide Highlights
                                    </Label>
                                    <p className="mt-1 whitespace-pre-wrap text-sm font-medium text-foreground leading-relaxed">
                                      {projectStatus?.projectInstructions
                                        ?.styleGuideHighlights || "--"}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            </CardContent>
                          )}
                        </>
                      )}
                    </Card>
                  </div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="runs" className="mt-6">
              <div className="space-y-6">
                {/* QA Runs Section */}
                {projectRuns.length === 0 && !resultContent && (
                  <Card>
                    <CardHeader>
                      <CardTitle>QA Runs</CardTitle>
                    </CardHeader>

                    <CardContent>
                      {projectRuns.length === 0 && !resultContent ? (
                        <div className="text-center py-8">
                          <BarChart3 className="mx-auto h-12 w-12 text-muted-foreground mb-4" />
                          <h3 className="text-lg font-medium text-foreground mb-2">
                            No QA Runs Yet
                          </h3>
                          <p className="text-muted-foreground mb-4">
                            Start your first QA run to analyze the localization
                            quality.
                          </p>
                          {/* {projectStatus?.canUpload && (
                      <Button onClick={handleRunQA}>
                        <Play className="mr-2 h-4 w-4" />
                        Run QA
                      </Button>
                          )} */}
                        </div>
                      ) : (
                        <div className="space-y-4">
                          {projectRuns.map((run) => (
                            <div key={run.id} className="border rounded-lg p-4">
                              <div className="flex items-center justify-between mb-2">
                                <h4 className="font-medium">{run.name}</h4>
                                <Badge
                                  variant={
                                    getRunStatusConfig(run.status).variant
                                  }
                                >
                                  {getRunStatusConfig(run.status).label}
                                </Badge>
                              </div>
                              <div className="grid grid-cols-4 gap-4 text-sm">
                                <div>
                                  <span className="text-muted-foreground">
                                    Progress:
                                  </span>
                                  <div className="font-medium">
                                    {run.progress}%
                                  </div>
                                </div>
                                <div>
                                  <span className="text-muted-foreground">
                                    Segments:
                                  </span>
                                  <div className="font-medium">
                                    {run.processedSegments}/{run.totalSegments}
                                  </div>
                                </div>
                                <div>
                                  <span className="text-muted-foreground">
                                    Issues:
                                  </span>
                                  <div className="font-medium">
                                    {run.issuesFound}
                                  </div>
                                </div>
                                <div>
                                  <span className="text-muted-foreground">
                                    Cost:
                                  </span>
                                  <div className="font-medium">
                                    ${run.estimatedCost}
                                  </div>
                                </div>
                              </div>
                              {run.progress > 0 && run.progress < 100 && (
                                <div className="mt-2">
                                  <div className="w-full bg-muted rounded-full h-2">
                                    <div
                                      className="bg-primary h-2 rounded-full transition-all duration-300"
                                      style={{ width: `${run.progress}%` }}
                                    />
                                  </div>
                                </div>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </CardContent>
                  </Card>
                )}

                {/* Polling Indicator - Show when waiting for results */}
                {isPollingForResults && !resultContent && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <div className="animate-spin rounded-full h-5 w-5 border-b-2 border-primary"></div>
                        Processing QA Analysis
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="text-center py-8">
                        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary mx-auto mb-4"></div>
                        <h3 className="text-lg font-medium text-foreground mb-2">
                          Analyzing Your Files
                        </h3>
                        <p className="text-muted-foreground mb-4">
                          Please wait while we process your XLIFF and term list
                          files. This may take a few minutes.
                        </p>
                        <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                          <div className="animate-pulse">●</div>
                          <div
                            className="animate-pulse"
                            style={{ animationDelay: "0.2s" }}
                          >
                            ●
                          </div>
                          <div
                            className="animate-pulse"
                            style={{ animationDelay: "0.4s" }}
                          >
                            ●
                          </div>
                        </div>
                      </div>
                    </CardContent>
                  </Card>
                )}

                {/* Results Section - Show when result file is available */}
                {resultContent && (
                  <Card>
                    <CardHeader>
                      <CardTitle className="flex items-center gap-2">
                        <FileText className="h-5 w-5" />
                        QA Analysis Results
                      </CardTitle>
                    </CardHeader>
                    <CardContent>
                      <div className="markdown-content">
                        <ReactMarkdown
                          remarkPlugins={[remarkGfm]}
                          rehypePlugins={[rehypeHighlight]}
                          components={{
                            code: ({ children, className }) => {
                              const isInline = !className;
                              if (isInline) {
                                return <code>{children}</code>;
                              }
                              return (
                                <code className={className}>{children}</code>
                              );
                            },
                            table: ({ children }) => (
                              <div className="overflow-x-auto">
                                <table>{children}</table>
                              </div>
                            ),
                          }}
                        >
                          {resultContent}
                        </ReactMarkdown>
                      </div>
                    </CardContent>
                  </Card>
                )}
              </div>
            </TabsContent>

            <TabsContent value="qa-analyses" className="py-4 sm:py-6">
              <div className="space-y-4 sm:space-y-6">
                {id ? (
                  <ResizablePanelGroup
                    direction="horizontal"
                    className="min-h-[600px]"
                  >
                    <ResizablePanel defaultSize={35} minSize={25}>
                      <div className="h-full p-4">
                        <QAAnalysisList
                          projectId={id}
                          onAnalysisSelect={setSelectedQAAnalysis}
                          selectedAnalysisId={selectedQAAnalysis?.id}
                        />
                      </div>
                    </ResizablePanel>
                    <ResizableHandle withHandle />
                    <ResizablePanel defaultSize={65} minSize={35}>
                      <div className="h-full p-4">
                        {selectedQAAnalysis ? (
                          <div className="space-y-4">
                            <div className="flex items-center justify-between">
                              <h3 className="text-lg font-semibold">
                                {selectedQAAnalysis.analysisName ||
                                  `Analysis ${new Date(selectedQAAnalysis.createdAt).toLocaleDateString()}`}
                              </h3>
                              <div className="flex items-center gap-2">
                                <Badge
                                  variant={
                                    selectedQAAnalysis.status === "completed"
                                      ? "default"
                                      : "secondary"
                                  }
                                >
                                  {selectedQAAnalysis.status}
                                </Badge>
                                <Button
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setActiveTab("segments")}
                                >
                                  View Segments
                                </Button>
                              </div>
                            </div>

                            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
                              <Card>
                                <CardContent className="p-4">
                                  <div className="text-2xl font-bold text-blue-600">
                                    {selectedQAAnalysis.totalSegments}
                                  </div>
                                  <p className="text-sm text-gray-600">
                                    Total Segments
                                  </p>
                                </CardContent>
                              </Card>
                              <Card>
                                <CardContent className="p-4">
                                  <div className="text-2xl font-bold text-green-600">
                                    {selectedQAAnalysis.confirmedSegments}
                                  </div>
                                  <p className="text-sm text-gray-600">
                                    Confirmed
                                  </p>
                                </CardContent>
                              </Card>
                              <Card>
                                <CardContent className="p-4">
                                  <div className="text-2xl font-bold text-red-600">
                                    {selectedQAAnalysis.issuesFound}
                                  </div>
                                  <p className="text-sm text-gray-600">
                                    Issues Found
                                  </p>
                                </CardContent>
                              </Card>
                              <Card>
                                <CardContent className="p-4">
                                  <div className="text-2xl font-bold text-orange-600">
                                    {selectedQAAnalysis.notSureCount}
                                  </div>
                                  <p className="text-sm text-gray-600">
                                    Not Sure
                                  </p>
                                </CardContent>
                              </Card>
                            </div>

                            {/* Token Usage and Cost Information */}
                            {(selectedQAAnalysis.claudeInputTokens ||
                              selectedQAAnalysis.claudeOutputTokens ||
                              selectedQAAnalysis.geminiInputTokens ||
                              selectedQAAnalysis.geminiOutputTokens ||
                              selectedQAAnalysis.totalCostUSD) && (
                              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                                {/* Only show Token Usage card if there are actual tokens */}
                                {(selectedQAAnalysis.claudeInputTokens ||
                                  selectedQAAnalysis.claudeOutputTokens ||
                                  selectedQAAnalysis.geminiInputTokens ||
                                  selectedQAAnalysis.geminiOutputTokens) && (
                                  <Card>
                                    <CardContent className="p-4">
                                      <div className="space-y-2">
                                        <p className="text-sm font-medium text-gray-700">
                                          Token Usage
                                        </p>
                                        {(selectedQAAnalysis.claudeInputTokens !==
                                          0 ||
                                          selectedQAAnalysis.claudeOutputTokens !==
                                            0) && (
                                          <div className="text-sm">
                                            <span className="text-purple-600 font-medium">
                                              Claude:
                                            </span>{" "}
                                            {(
                                              (selectedQAAnalysis.claudeInputTokens ||
                                                0) +
                                              (selectedQAAnalysis.claudeOutputTokens ||
                                                0)
                                            ).toLocaleString()}{" "}
                                            tokens
                                            <span className="text-gray-500 text-xs ml-1">
                                              (
                                              {(
                                                selectedQAAnalysis.claudeInputTokens ||
                                                0
                                              ).toLocaleString()}{" "}
                                              in,{" "}
                                              {(
                                                selectedQAAnalysis.claudeOutputTokens ||
                                                0
                                              ).toLocaleString()}{" "}
                                              out)
                                            </span>
                                          </div>
                                        )}
                                        {(selectedQAAnalysis.geminiInputTokens !==
                                          0 ||
                                          selectedQAAnalysis.geminiOutputTokens !==
                                            0) && (
                                          <div className="text-sm">
                                            <span className="text-blue-600 font-medium">
                                              Gemini:
                                            </span>{" "}
                                            {(
                                              (selectedQAAnalysis.geminiInputTokens ||
                                                0) +
                                              (selectedQAAnalysis.geminiOutputTokens ||
                                                0)
                                            ).toLocaleString()}{" "}
                                            tokens
                                            <span className="text-gray-500 text-xs ml-1">
                                              (
                                              {(
                                                selectedQAAnalysis.geminiInputTokens ||
                                                0
                                              ).toLocaleString()}{" "}
                                              in,{" "}
                                              {(
                                                selectedQAAnalysis.geminiOutputTokens ||
                                                0
                                              ).toLocaleString()}{" "}
                                              out)
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    </CardContent>
                                  </Card>
                                )}
                                {/* Always show cost card if there's cost data */}
                                <Card>
                                  <CardContent className="p-4">
                                    <div className="text-2xl font-bold text-green-600">
                                      $
                                      {selectedQAAnalysis.totalCostUSD
                                        ? parseFloat(
                                            selectedQAAnalysis.totalCostUSD
                                          ).toFixed(4)
                                        : "0.0000"}
                                    </div>
                                    <p className="text-sm text-gray-600">
                                      Total Cost (USD)
                                    </p>
                                  </CardContent>
                                </Card>
                              </div>
                            )}

                            <Card>
                              <CardHeader>
                                <CardTitle className="text-base">
                                  Analysis Details
                                </CardTitle>
                              </CardHeader>
                              <CardContent className="space-y-4">
                                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
                                  <div>
                                    <Label className="text-xs text-gray-500">
                                      AI Provider
                                    </Label>
                                    <p className="font-medium">
                                      {selectedQAAnalysis.aiProvider}
                                    </p>
                                  </div>
                                  <div>
                                    <Label className="text-xs text-gray-500">
                                      Created
                                    </Label>
                                    <p className="font-medium">
                                      {new Date(
                                        selectedQAAnalysis.createdAt
                                      ).toLocaleString()}
                                    </p>
                                  </div>
                                  {selectedQAAnalysis.sourceLanguage && (
                                    <div>
                                      <Label className="text-xs text-gray-500">
                                        Source Language
                                      </Label>
                                      <p className="font-medium">
                                        {selectedQAAnalysis.sourceLanguage}
                                      </p>
                                    </div>
                                  )}
                                  {selectedQAAnalysis.targetLanguage && (
                                    <div>
                                      <Label className="text-xs text-gray-500">
                                        Target Language
                                      </Label>
                                      <p className="font-medium">
                                        {selectedQAAnalysis.targetLanguage}
                                      </p>
                                    </div>
                                  )}
                                  {selectedQAAnalysis.audience && (
                                    <div>
                                      <Label className="text-xs text-gray-500">
                                        Audience
                                      </Label>
                                      <p className="font-medium">
                                        {selectedQAAnalysis.audience}
                                      </p>
                                    </div>
                                  )}
                                </div>

                                {selectedQAAnalysis.sourceFile && (
                                  <div>
                                    <Label className="text-xs text-gray-500">
                                      Source File
                                    </Label>
                                    <p className="font-medium flex items-center gap-2">
                                      <FileText className="h-4 w-4" />
                                      {selectedQAAnalysis.sourceFile.fileName}
                                    </p>
                                  </div>
                                )}

                                {selectedQAAnalysis.termListFile && (
                                  <div>
                                    <Label className="text-xs text-gray-500">
                                      Term List File
                                    </Label>
                                    <p className="font-medium flex items-center gap-2">
                                      <FileText className="h-4 w-4" />
                                      {selectedQAAnalysis.termListFile.fileName}
                                    </p>
                                  </div>
                                )}
                              </CardContent>
                            </Card>

                            {/* Project Instructions Section - Always show with appropriate messaging */}
                            <Card>
                              <CardHeader className="bg-gradient-to-r from-gray-50 to-gray-50 dark:from-blue-950/20 dark:to-indigo-950/20 rounded-t-lg">
                                <div className="flex items-start justify-between">
                                  <div>
                                    <CardTitle className="flex items-center gap-2 text-xl">
                                      <div className="p-2 bg-white dark:bg-gray-800 rounded-lg shadow-sm">
                                        <Settings className="h-5 w-5 text-blue-600 dark:text-blue-400" />
                                      </div>
                                      Project Instructions
                                    </CardTitle>
                                    <p className="text-sm text-muted-foreground mt-2">
                                      Configuration and instructions used for QA
                                      analysis
                                    </p>
                                  </div>
                                </div>
                              </CardHeader>
                              <CardContent className="p-6">
                                {(() => {
                                  // Parse project instructions from selectedQAAnalysis
                                  let parsedInstructions = null;
                                  try {
                                    if (
                                      selectedQAAnalysis?.projectInstructions
                                    ) {
                                      parsedInstructions = JSON.parse(
                                        selectedQAAnalysis.projectInstructions
                                      );
                                    }
                                  } catch (error) {
                                    console.error(
                                      "Error parsing project instructions:",
                                      error
                                    );
                                  }

                                  // Check if we have any data to display
                                  const hasData =
                                    parsedInstructions?.projectContext ||
                                    parsedInstructions?.tone ||
                                    parsedInstructions?.genderHandling ||
                                    parsedInstructions?.styleGuideHighlights ||
                                    selectedQAAnalysis?.audience ||
                                    project?.title ||
                                    project?.clientName ||
                                    project?.domain;

                                  if (!hasData) {
                                    return (
                                      <div className="text-center py-12">
                                        <div className="p-4 bg-muted/30 rounded-full w-16 h-16 mx-auto mb-4 flex items-center justify-center">
                                          <Settings className="h-8 w-8 text-muted-foreground" />
                                        </div>
                                        <h3 className="text-lg font-medium text-foreground mb-2">
                                          No Instructions Configured
                                        </h3>
                                        <p className="text-muted-foreground mb-4 max-w-md mx-auto">
                                          No project-specific instructions have
                                          been provided yet. Configure
                                          instructions to customize QA analysis
                                          for this project.
                                        </p>
                                      </div>
                                    );
                                  }

                                  return (
                                    <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                      {/* Project Information Column */}
                                      <div className="space-y-4">
                                        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider border-b pb-2">
                                          Project Information
                                        </h3>

                                        {selectedQAAnalysis?.audience ? (
                                          <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Target Audience
                                            </Label>
                                            <p className="mt-1 text-sm font-medium text-foreground">
                                              {selectedQAAnalysis.audience}
                                            </p>
                                          </div>
                                        ) : (
                                          <div className="p-3 rounded-lg bg-muted/20 border-2 border-dashed border-muted">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Target Audience
                                            </Label>
                                            <p className="mt-1 text-sm text-muted-foreground italic">
                                              Not specified
                                            </p>
                                          </div>
                                        )}

                                        {parsedInstructions?.projectContext ? (
                                          <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Project Context
                                            </Label>
                                            <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                              {
                                                parsedInstructions.projectContext
                                              }
                                            </p>
                                          </div>
                                        ) : (
                                          <div className="p-3 rounded-lg bg-muted/20 border-2 border-dashed border-muted">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Project Context
                                            </Label>
                                            <p className="mt-1 text-sm text-muted-foreground italic">
                                              Not provided
                                            </p>
                                          </div>
                                        )}

                                        {parsedInstructions?.genderHandling ? (
                                          <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Gender Handling
                                            </Label>
                                            <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                              {
                                                parsedInstructions.genderHandling
                                              }
                                            </p>
                                          </div>
                                        ) : (
                                          <div className="p-3 rounded-lg bg-muted/20 border-2 border-dashed border-muted">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Gender Handling
                                            </Label>
                                            <p className="mt-1 text-sm text-muted-foreground italic">
                                              Not specified
                                            </p>
                                          </div>
                                        )}
                                      </div>

                                      {/* Instructions Column */}
                                      <div className="space-y-4">
                                        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider border-b pb-2">
                                          Analysis Instructions
                                        </h3>

                                        {parsedInstructions?.tone ? (
                                          <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Tone
                                            </Label>
                                            <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                              {parsedInstructions.tone}
                                            </p>
                                          </div>
                                        ) : (
                                          <div className="p-3 rounded-lg bg-muted/20 border-2 border-dashed border-muted">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Tone
                                            </Label>
                                            <p className="mt-1 text-sm text-muted-foreground italic">
                                              Not specified
                                            </p>
                                          </div>
                                        )}

                                        {parsedInstructions?.styleGuideHighlights ? (
                                          <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Style Guide Highlights
                                            </Label>
                                            <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                              {
                                                parsedInstructions.styleGuideHighlights
                                              }
                                            </p>
                                          </div>
                                        ) : (
                                          <div className="p-3 rounded-lg bg-muted/20 border-2 border-dashed border-muted">
                                            <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                              Style Guide Highlights
                                            </Label>
                                            <p className="mt-1 text-sm text-muted-foreground italic">
                                              Not provided
                                            </p>
                                          </div>
                                        )}
                                      </div>
                                    </div>
                                  );
                                })()}
                              </CardContent>
                            </Card>
                          </div>
                        ) : (
                          <Card>
                            <CardContent className="py-12 text-center">
                              <BarChart3 className="h-12 w-12 mx-auto text-gray-400 mb-4" />
                              <p className="text-gray-500">
                                Select a QA analysis from the left to view
                                details
                              </p>
                            </CardContent>
                          </Card>
                        )}
                      </div>
                    </ResizablePanel>
                  </ResizablePanelGroup>
                ) : (
                  <div>Project ID not found</div>
                )}
              </div>
            </TabsContent>

            <TabsContent value="segments" className="mt-4 sm:mt-6">
              <div className="space-y-4 sm:space-y-6">
                {/* QA Analysis Selector */}
                {availableQAAnalyses.length > 0 && (
                  <Card>
                    <CardContent className="p-4">
                      <div className="flex items-center gap-4">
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
                          <SelectTrigger className="max-w-md">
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
                            {availableQAAnalyses.length} analyses available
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
                        <div className="animate-spin rounded-full h-6 w-6 sm:h-8 sm:w-8 border-b-2 border-primary mx-auto mb-4"></div>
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
                          No QA Analyses Found
                        </h3>
                        <p className="text-muted-foreground text-sm sm:text-base mb-4">
                          Upload files and create QA analyses to view segments.
                        </p>
                        <Button
                          variant="outline"
                          onClick={() => setActiveTab("qa-analyses")}
                          className="mt-2"
                        >
                          <BarChart3 className="h-4 w-4 mr-2" />
                          Go to QA Analyses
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
                    <Card>
                      <CardHeader className="p-4 sm:p-6">
                        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 mb-4">
                          <div className="flex items-center gap-2">
                            <FileText className="h-4 w-4 sm:h-5 sm:w-5" />
                            <CardTitle className="text-base sm:text-lg">
                              Segments Review
                            </CardTitle>
                          </div>
                          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 sm:gap-3">
                            <Button
                              onClick={handleExportExcel}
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
                                </>
                              )}
                            </Button>
                            {selectedSegmentIds.size > 0 && (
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
                                      Confirming...
                                    </span>
                                  </>
                                ) : (
                                  <>
                                    <CheckCircle className="mr-2 h-4 w-4" />
                                    <span className="text-xs sm:text-sm">
                                      Confirm Selected (
                                      {selectedSegmentIds.size})
                                    </span>
                                  </>
                                )}
                              </Button>
                            )}
                          </div>
                        </div>

                        {/* Filter Controls */}
                        <div className="flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 mb-4">
                          <div className="flex items-center gap-2">
                            <Select
                              value={segmentFilter}
                              onValueChange={(
                                value:
                                  | "all"
                                  | "issues"
                                  | "confirmed"
                                  | "not_sure"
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
                                <table className="w-full table">
                                  <thead>
                                    <tr>
                                      <th className="p-3 text-left">#</th>
                                      <th className="p-3 text-left">
                                        Source Text
                                        {qaAnalysisStats?.sourceLanguage && (
                                          <span className="text-muted-foreground font-normal">
                                            {` (${qaAnalysisStats.sourceLanguage})`}
                                          </span>
                                        )}
                                      </th>
                                      <th className="p-3 text-left">
                                        Target Text
                                        {qaAnalysisStats?.targetLanguage && (
                                          <span className="text-muted-foreground font-normal">
                                            {` (${qaAnalysisStats.targetLanguage})`}
                                          </span>
                                        )}
                                      </th>
                                      <th className="p-3 text-left">
                                        QA Status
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
                                        {/* Serial Number */}
                                        <td className="p-3 text-left">
                                          <span className="text-sm font-medium text-foreground">
                                            {/* {segment?.segmentId?.slice(-2)} */}
                                            {segment.segmentOrder}
                                          </span>
                                        </td>
                                        {/* Source Text */}
                                        <td className="p-3 text-left">
                                          <div className="text-sm text-muted-foreground">
                                            {segment.sourceText}
                                          </div>
                                        </td>
                                        {/* Target Text */}
                                        <td className="p-3 text-left">
                                          {editingSegmentId === segment.id ? (
                                            <div
                                              className="space-y-2"
                                              onClick={(e) =>
                                                e.stopPropagation()
                                              }
                                            >
                                              <Textarea
                                                value={editedTargetText}
                                                onChange={(e) =>
                                                  setEditedTargetText(
                                                    e.target.value
                                                  )
                                                }
                                                className="text-sm min-h-[60px]"
                                                autoFocus
                                              />
                                              <div className="flex gap-2">
                                                <Button
                                                  size="sm"
                                                  onClick={() =>
                                                    handleSaveTargetText(
                                                      segment.id
                                                    )
                                                  }
                                                  disabled={
                                                    savingTargetText ===
                                                    segment.id
                                                  }
                                                  className="h-7 px-2"
                                                >
                                                  {savingTargetText ===
                                                  segment.id ? (
                                                    <>
                                                      <div className="animate-spin rounded-full h-3 w-3 border-b-2 border-white mr-1"></div>
                                                      Saving...
                                                    </>
                                                  ) : (
                                                    <>
                                                      <Save className="h-3 w-3 mr-1" />
                                                      Save
                                                    </>
                                                  )}
                                                </Button>
                                                <Button
                                                  variant="outline"
                                                  size="sm"
                                                  onClick={handleCancelEdit}
                                                  className="h-7 px-2"
                                                >
                                                  Cancel
                                                </Button>
                                              </div>
                                            </div>
                                          ) : (
                                            <div
                                              className="text-sm text-foreground text-balance cursor-pointer hover:bg-muted/50 p-1 rounded transition-colors"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                handleEditTargetText(segment);
                                              }}
                                              title="Click to edit target text"
                                            >
                                              {segment.targetText}
                                            </div>
                                          )}
                                          {segment.reasons &&
                                            !segment.isConfirmed && (
                                              <div className="text-xs text-red-600 mt-1 italic">
                                                Issues: {segment.reasons}
                                              </div>
                                            )}
                                          {segment.suggestedFix &&
                                            !segment.isConfirmed && (
                                              <div className="text-xs text-green-700 mt-1 italic">
                                                Suggestion:{" "}
                                                {segment.suggestedFix}
                                              </div>
                                            )}
                                        </td>
                                        {/* QA Status */}
                                        <td className="p-3 text-left">
                                          {segment.result === "YES" ||
                                          segment.isConfirmed ? (
                                            <div className="flex items-center">
                                              <CheckCircle className="h-4 w-4 text-green-600 mr-2" />
                                              <span className="text-sm text-green-700">
                                                Confirmed
                                              </span>
                                            </div>
                                          ) : (
                                            <div className="flex items-center">
                                              <XCircle className="h-4 w-4 text-red-600 mr-2" />
                                              <span className="text-sm text-red-700">
                                                Unconfirmed
                                              </span>
                                            </div>
                                          )}
                                        </td>
                                        {/* Actions */}
                                        <td
                                          className="p-3 text-left"
                                          onClick={(e) => e.stopPropagation()}
                                        >
                                          <>
                                            {confirmingSegmentId ===
                                            segment.id ? (
                                              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-primary mx-auto mb-0"></div>
                                            ) : (
                                              <>
                                                {!segment.isConfirmed ? (
                                                  <Check
                                                    onClick={() => {
                                                      handleSegmentConfirmation(
                                                        segment,
                                                        true
                                                      );
                                                    }}
                                                    className="text-gray-200 hover:text-green-600"
                                                  />
                                                ) : null}
                                                {segment.isConfirmed ? (
                                                  <Check
                                                    onClick={() => {
                                                      handleSegmentConfirmation(
                                                        segment,
                                                        false
                                                      );
                                                    }}
                                                    className="text-green-600 hover:text-gray-600"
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
                            <div className="p-4 border-t bg-muted/20">
                              <p className="text-sm text-muted-foreground text-center">
                                Showing {filteredSegments.length} of{" "}
                                {segments.length} segments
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
        qaAnalysisStats={qaAnalysisStats}
        editingSegmentId={editingSegmentId}
        editedTargetText={editedTargetText}
        savingTargetText={savingTargetText}
        newComment={newComment}
        isAddingComment={isAddingComment}
        isLoadingComments={isLoadingComments}
        deletingCommentId={deletingCommentId}
        confirmingSegmentId={confirmingSegmentId}
        onEditTargetText={handleEditTargetText}
        onSaveTargetText={handleSaveTargetText}
        onCancelEdit={handleCancelEdit}
        onAddComment={handleAddComment}
        onDeleteComment={handleDeleteComment}
        onSegmentConfirmation={handleSegmentConfirmation}
        setEditedTargetText={setEditedTargetText}
        setNewComment={setNewComment}
        setSelectedSegment={setSelectedSegment}
      />
    </>
  );
}
