import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { toast } from "@/hooks/use-toast";
import {
  projectFilesApi,
  qaAnalysisApi,
  creditsApi,
  ProjectFile,
  StartQAAnalysisRequest,
  StartQAAnalysisResponse,
  CostEstimateResponse,
} from "@/lib/api";
import { jobTracker } from "@/lib/jobTracker";
import {
  FileText,
  Database,
  Play,
  Loader2,
  Settings,
  Coins,
  Mail,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/store/useAuthStore";

const SUPPORT_EMAIL = "support@cavya.ai";

interface StartQAAnalysisModalProps {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAnalysisCreated: () => void;
  project?: any; // Project object containing saved projectInstructions
}

/**
 * Prefilled support email for a blocked analysis. Includes the file names and
 * segment counts so support has what it needs, but deliberately omits the cost
 * estimate — that figure is never surfaced to the user.
 */
function buildSupportMailto(
  files: CostEstimateResponse[],
  projectId: string,
): string {
  const list = files
    .map(
      (f) =>
        `- ${f.fileName}` +
        (typeof f.totalSegments === "number"
          ? ` (${f.totalSegments.toLocaleString()} segments)`
          : ""),
    )
    .join("\n");

  const subject = "Large file analysis request";
  const body =
    `Hello,\n\n` +
    `I'd like to run a QA analysis on the following ` +
    `${files.length === 1 ? "file" : "files"}, which ` +
    `${files.length === 1 ? "is" : "are"} too large to run automatically:\n\n` +
    `${list}\n\n` +
    `Project ID: ${projectId}\n\n` +
    `Thank you.`;

  return (
    `mailto:${SUPPORT_EMAIL}` +
    `?subject=${encodeURIComponent(subject)}` +
    `&body=${encodeURIComponent(body)}`
  );
}

export function StartQAAnalysisModal({
  projectId,
  open,
  onOpenChange,
  onAnalysisCreated,
  project,
}: StartQAAnalysisModalProps) {
  const [files, setFiles] = useState<ProjectFile[]>([]);
  const [loading, setLoading] = useState(false);
  const [starting, setStarting] = useState(false);
  const [creditBalance, setCreditBalance] = useState<number | null>(null);
  const [loadingCredits, setLoadingCredits] = useState(false);
  const [freeAnalysesRemaining, setFreeAnalysesRemaining] = useState<
    number | null
  >(null);
  const [hasFreeAnalyses, setHasFreeAnalyses] = useState<boolean>(false);

  const { user } = useAuthStore();

  // Form state
  const [selectedSourceFileIds, setSelectedSourceFileIds] = useState<string[]>(
    [],
  );
  const [selectedTermListFileId, setSelectedTermListFileId] =
    useState<string>("");
  const [analysisName, setAnalysisName] = useState("");
  const [projectInstructions, setProjectInstructions] = useState({
    projectContext: "",
    tone: "",
    genderHandling: "",
    styleGuideHighlights: "",
  });
  const [audience, setAudience] = useState("");

  const loadFiles = async () => {
    if (!open) return;

    setLoading(true);
    try {
      const data = await projectFilesApi.getProjectFilesWithUrls(projectId);
      setFiles(data);
    } catch (error) {
      console.error("Failed to load project files:", error);
      toast({
        title: "Error",
        description: "Failed to load project files",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  const loadCredits = async () => {
    if (!open || !user?.id) return;

    setLoadingCredits(true);
    try {
      // Use new comprehensive endpoint that includes free analyses info
      const info = await creditsApi.getUserCreditsInfo(user.id);

      setCreditBalance(info.credits);
      setFreeAnalysesRemaining(info.remaining_free_analyses);
      setHasFreeAnalyses(info.has_free_analyses);

      console.log("Credit info loaded:", info);
    } catch (error) {
      console.error("Failed to fetch credits:", error);
      // Don't show error toast - it's okay if this fails (standalone mode)
      setCreditBalance(null);
      setFreeAnalysesRemaining(null);
      setHasFreeAnalyses(false);
    } finally {
      setLoadingCredits(false);
    }
  };

  const loadPreviousProjectInstructions = async () => {
    if (!open) return;

    try {
      // First, try to load from project table (preferred source)
      if (project?.projectInstructions) {
        const instructions =
          typeof project.projectInstructions === "string"
            ? JSON.parse(project.projectInstructions)
            : project.projectInstructions;

        console.log("instructions from project:", instructions);

        setProjectInstructions({
          projectContext: instructions.projectContext || "",
          tone: instructions.tone || "",
          genderHandling: instructions.genderHandling || "",
          styleGuideHighlights: instructions.styleGuideHighlights || "",
        });

        // Also pre-populate audience if available
        if (instructions.audience) {
          setAudience(instructions.audience);
        }

        return; // Exit early if we found project instructions
      }

      // Fallback: Get all QA analyses for this project
      const analyses = await qaAnalysisApi.getQAAnalysesByProjectId(projectId);

      // Filter analyses that have project instructions, then get the oldest one (first created)
      const analysesWithInstructions = analyses.filter(
        (analysis) => analysis.projectInstructions,
      );

      // The array is sorted by createdAt DESC, so reverse to get the oldest first
      const firstAnalysisWithInstructions =
        analysesWithInstructions.length > 0
          ? analysesWithInstructions[analysesWithInstructions.length - 1]
          : null;

      if (
        firstAnalysisWithInstructions &&
        firstAnalysisWithInstructions.projectInstructions
      ) {
        // Parse and pre-populate the project instructions
        const instructions =
          typeof firstAnalysisWithInstructions.projectInstructions === "string"
            ? JSON.parse(firstAnalysisWithInstructions.projectInstructions)
            : firstAnalysisWithInstructions.projectInstructions;

        setProjectInstructions({
          projectContext: instructions.projectContext || "",
          tone: instructions.tone || "",
          genderHandling: instructions.genderHandling || "",
          styleGuideHighlights: instructions.styleGuideHighlights || "",
        });

        // Also pre-populate audience if available
        if (firstAnalysisWithInstructions.audience) {
          setAudience(firstAnalysisWithInstructions.audience);
        }
      }
    } catch (error) {
      console.error("Failed to load previous project instructions:", error);
      // Don't show error toast - it's okay if this fails
    }
  };

  useEffect(() => {
    if (open) {
      loadFiles();
      loadPreviousProjectInstructions();
      loadCredits();
    }
  }, [open, projectId, project, user]);

  const resetForm = () => {
    setSelectedSourceFileIds([]);
    setSelectedTermListFileId("");
    setAnalysisName("");
    setProjectInstructions({
      projectContext: "",
      tone: "",
      genderHandling: "",
      styleGuideHighlights: "",
    });
    setAudience("");
  };

  const handleStartAnalysis = async () => {
    if (selectedSourceFileIds.length === 0) {
      toast({
        title: "Error",
        description: "Please select at least one source XLIFF file",
        variant: "destructive",
      });
      return;
    }

    setStarting(true);
    setStartPhase("estimating");
    try {
      // Pre-flight spend gate. Estimated only now, on click -- not while the
      // user is still choosing files. Files whose estimate exceeds the
      // configured threshold are never started; the rest proceed normally.
      const estimates = await Promise.all(
        selectedSourceFileIds.map((id) =>
          qaAnalysisApi
            .estimateAnalysisCost(
              projectId,
              id,
              selectedTermListFileId || undefined,
            )
            .catch(() => null),
        ),
      );

      const blocked = estimates.filter(
        (e): e is NonNullable<typeof e> =>
          !!e && e.estimable && e.exceedsThreshold,
      );
      const allowedIds = selectedSourceFileIds.filter(
        (id) => !blocked.some((b) => b.fileId === id),
      );

      if (blocked.length > 0) {
        setCostBlockedFiles(blocked);
        // Nothing starts if every selected file is over the limit.
        if (allowedIds.length === 0) {
          setStarting(false);
          setStartPhase("idle");
          return;
        }
      }

      setStartPhase("starting");
      let successCount = 0;
      let failureCount = 0;

      // Start QA analysis for each selected file
      for (const sourceFileId of allowedIds) {
        try {
          // Get the filename for this source file (for analysis name)
          const selectedFile = xliffFiles.find(
            (file) => file.id === sourceFileId,
          );
          const autoGeneratedName = selectedFile
            ? selectedFile.fileName.replace(/\.[^/.]+$/, "")
            : undefined;

          const requestData: StartQAAnalysisRequest = {
            sourceFileId: sourceFileId,
            termListFileId: selectedTermListFileId || undefined,
            analysisName: autoGeneratedName,
            projectInstructions: Object.values(projectInstructions).some((v) =>
              v.trim(),
            )
              ? projectInstructions
              : undefined,
            audience: audience || undefined,
          };

          const response: StartQAAnalysisResponse =
            await qaAnalysisApi.startQAAnalysis(projectId, requestData);

          // Start job tracking with SSE
          await jobTracker.startTracking(
            response.jobId,
            projectId,
            (jobId: string, success: boolean, error?: string) => {
              // Called when the job completes
              if (success) {
                // Refresh the analyses list
                onAnalysisCreated();
              } else if (error) {
                // Handle credit-specific errors
                if (
                  error.includes("Insufficient credits") ||
                  error.includes("credits")
                ) {
                  toast({
                    title: "Insufficient Credits",
                    description:
                      "You don't have enough credits to run this analysis. 3 credits are required. Please purchase more credits in Cavya.",
                    variant: "destructive",
                  });
                } else {
                  toast({
                    title: "Analysis Failed",
                    description: error || "QA analysis failed to complete",
                    variant: "destructive",
                  });
                }
              }
            },
          );

          successCount++;
        } catch (error: any) {
          console.error(
            `Failed to start QA analysis for file ${sourceFileId}:`,
            error,
          );

          // Handle 409 Conflict — an analysis is already running for this
          // file. Not a failure: the run the user wants is already underway,
          // so skip the failure count and leave the in-flight job alone.
          if (error.response?.status === 409) {
            toast({
              title: "Already running",
              description:
                error.response.data?.message ??
                "A QA analysis is already running for this file.",
            });
            continue;
          }

          // Handle 402 Payment Required status
          if (error.response?.status === 402) {
            toast({
              title: "Insufficient Credits",
              description:
                "You don't have enough credits to run this analysis. 3 credits are required. Please purchase more credits in Cavya.",
              variant: "destructive",
            });
          } else if (
            error.message?.includes("Insufficient credits") ||
            error.message?.includes("credits")
          ) {
            toast({
              title: "Insufficient Credits",
              description:
                "You don't have enough credits. 3 credits are required. Please purchase more credits in Cavya.",
              variant: "destructive",
            });
          }

          failureCount++;
        }
      }

      // Show appropriate toast based on results
      if (successCount > 0 && failureCount === 0) {
        toast({
          title: "Success",
          description: `${successCount} QA ${successCount === 1 ? "analysis" : "analyses"} started successfully. You'll be notified when ${successCount === 1 ? "it's" : "they're"} complete.`,
        });
      } else if (successCount > 0 && failureCount > 0) {
        toast({
          title: "Partial Success",
          description: `${successCount} ${successCount === 1 ? "analysis" : "analyses"} started successfully, but ${failureCount} failed.`,
          variant: "default",
        });
      } else {
        toast({
          title: "Error",
          description: "Failed to start QA analyses",
          variant: "destructive",
        });
      }

      // Close the modal and reset form if at least one succeeded
      if (successCount > 0) {
        resetForm();
        onOpenChange(false);
      }
    } catch (error: any) {
      console.error("Failed to start QA analysis:", error);
      toast({
        title: "Error",
        description: "Failed to start QA analysis",
        variant: "destructive",
      });
    } finally {
      setStarting(false);
      setStartPhase("idle");
    }
  };

  const xliffFiles = files.filter(
    (file) => file.type === "xliff" || file.type === "csv",
  );
  const termListFiles = files.filter((file) => file.type === "termList");

  // Calculate total required credits
  // Files the pre-flight estimate rejected. Populated only when the user
  // clicks Start -- the estimate is never run on selection, and the figure is
  // never shown unless it blocks the run.
  const [costBlockedFiles, setCostBlockedFiles] = useState<
    CostEstimateResponse[]
  >([]);
  // "estimating" runs before anything is started, so the button has to say so
  // -- otherwise it reads "Starting Analysis..." while nothing is starting.
  const [startPhase, setStartPhase] = useState<
    "idle" | "estimating" | "starting"
  >("idle");

  const totalRequiredCredits = selectedSourceFileIds.length * 3;

  // Check if user has enough credits (only matters if no free analyses)
  const hasEnoughCredits =
    hasFreeAnalyses ||
    (creditBalance !== null && creditBalance >= totalRequiredCredits);

  // Check if user has enough free analyses
  const hasEnoughFreeAnalyses =
    hasFreeAnalyses &&
    freeAnalysesRemaining !== null &&
    freeAnalysesRemaining >= selectedSourceFileIds.length;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Play className="h-5 w-5" />
              Start New QA Analysis
            </DialogTitle>
            <DialogDescription>
              Configure and start a new quality assurance analysis for selected
              files.
            </DialogDescription>

            {/* Show credit info if available */}
            {(creditBalance !== null || freeAnalysesRemaining !== null) && (
              <div className="space-y-2 mt-3 p-3 bg-gray-50 dark:bg-gray-800 rounded-lg">
                {/* Free analyses counter (if applicable) */}
                {hasFreeAnalyses &&
                  freeAnalysesRemaining !== null &&
                  freeAnalysesRemaining > 0 && (
                    <div className="flex items-center gap-2 text-sm text-green-600 dark:text-green-400">
                      <Coins className="h-4 w-4" />
                      <span className="font-semibold">
                        {freeAnalysesRemaining} free{" "}
                        {freeAnalysesRemaining === 1 ? "analysis" : "analyses"}{" "}
                        remaining
                      </span>
                    </div>
                  )}

                {/* Credit balance */}
                {creditBalance !== null && (
                  <div className="flex items-center gap-2 text-sm text-muted-foreground">
                    <Coins className="h-4 w-4" />
                    <span>
                      Available credits:{" "}
                      <span className="font-semibold">{creditBalance}</span>
                    </span>
                  </div>
                )}

                {/* Total required credits for selected files */}
                {selectedSourceFileIds.length > 0 && (
                  <div className="space-y-1">
                    <div className="text-sm">
                      <span className="text-muted-foreground">
                        Selected files:{" "}
                      </span>
                      <span className="font-semibold">
                        {selectedSourceFileIds.length}
                      </span>
                    </div>

                    {!hasFreeAnalyses && (
                      <div className="text-sm">
                        <span className="text-muted-foreground">
                          Total required:{" "}
                        </span>
                        <span className="font-semibold">
                          {totalRequiredCredits} credits
                        </span>
                      </div>
                    )}

                    {/* Validation messages */}
                    {!hasEnoughCredits && !hasFreeAnalyses && (
                      <div className="text-sm text-destructive font-medium mt-2">
                        ⚠️ Insufficient credits. You need {totalRequiredCredits}{" "}
                        credits but only have {creditBalance}.
                      </div>
                    )}

                    {hasFreeAnalyses && !hasEnoughFreeAnalyses && (
                      <div className="text-sm text-destructive font-medium mt-2">
                        ⚠️ Not enough free analyses. You selected{" "}
                        {selectedSourceFileIds.length} files but only have{" "}
                        {freeAnalysesRemaining} free{" "}
                        {freeAnalysesRemaining === 1 ? "analysis" : "analyses"}{" "}
                        remaining.
                      </div>
                    )}
                  </div>
                )}

                {/* Cost info */}
                {!hasFreeAnalyses && selectedSourceFileIds.length === 0 && (
                  <div className="text-xs text-muted-foreground">
                    Each file will cost 3 credits
                  </div>
                )}
              </div>
            )}
          </DialogHeader>

          {loading ? (
            <div className="py-8 text-center">
              <Loader2 className="h-8 w-8 mx-auto animate-spin mb-2" />
              <p>Loading project files...</p>
            </div>
          ) : (
            <div className="space-y-6">
              {/* File Selection */}
              <div className="space-y-4">
                <h4 className="font-medium">File Selection</h4>

                {/* Source Files (Multi-select) */}
                <div className="space-y-2">
                  <Label>
                    <FileText className="h-4 w-4 inline mr-1" />
                    Source XLIFF Files * ({selectedSourceFileIds.length}{" "}
                    selected)
                  </Label>
                  {xliffFiles.length === 0 ? (
                    <div className="text-sm text-muted-foreground p-4 border rounded-md">
                      No XLIFF files found. Please upload XLIFF files first.
                    </div>
                  ) : (
                    <div className="border rounded-md p-3 max-h-64 overflow-y-auto space-y-2">
                      {xliffFiles.map((file) => (
                        <div
                          key={file.id}
                          className="flex items-center space-x-3 p-2 hover:bg-gray-100 rounded-md transition-colors"
                        >
                          <Checkbox
                            id={`file-${file.id}`}
                            checked={selectedSourceFileIds.includes(file.id)}
                            onCheckedChange={(checked) => {
                              if (checked) {
                                setSelectedSourceFileIds([
                                  ...selectedSourceFileIds,
                                  file.id,
                                ]);
                              } else {
                                setSelectedSourceFileIds(
                                  selectedSourceFileIds.filter(
                                    (id) => id !== file.id,
                                  ),
                                );
                              }
                            }}
                          />
                          <Label
                            htmlFor={`file-${file.id}`}
                            className="flex-1 flex items-center justify-between cursor-pointer"
                          >
                            <span className="text-sm font-medium">
                              {file.fileName}
                            </span>
                            <span className="text-xs text-muted-foreground">
                              {(file.fileSize / 1024).toFixed(1)} KB
                            </span>
                          </Label>
                        </div>
                      ))}
                    </div>
                  )}
                  {xliffFiles.length > 0 && (
                    <div className="flex gap-2 mt-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setSelectedSourceFileIds(xliffFiles.map((f) => f.id))
                        }
                      >
                        Select All
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setSelectedSourceFileIds([])}
                      >
                        Clear All
                      </Button>
                    </div>
                  )}
                </div>

                {/* Term List File */}
                <div className="space-y-2">
                  <Label htmlFor="termListFile">
                    <Database className="h-4 w-4 inline mr-1" />
                    Term List File (Optional)
                  </Label>
                  <Select
                    value={selectedTermListFileId}
                    onValueChange={setSelectedTermListFileId}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Select term list file..." />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">None</SelectItem>
                      {termListFiles.map((file) => (
                        <SelectItem key={file.id} value={file.id}>
                          <div className="flex items-center justify-between w-full">
                            <span>{file.fileName}</span>
                            <span className="text-xs text-gray-500 ml-2">
                              {(file.fileSize / 1024).toFixed(1)} KB
                            </span>
                          </div>
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {/* Project Instructions */}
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
                      {/* <p className="text-sm text-muted-foreground mt-2">
                      Configuration and instructions for QA analysis (Optional)
                    </p> */}
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="p-6">
                  <div className="grid grid-cols-1 gap-4">
                    {/* <div className="space-y-2">
                    <Label
                      htmlFor="projectContext"
                      className="text-xs font-medium text-muted-foreground uppercase tracking-wide"
                    >
                      Project Context (Optional)
                    </Label>
                    <Textarea
                      id="projectContext"
                      placeholder="Describe the project context, background, or specific requirements..."
                      value={projectInstructions.projectContext}
                      onChange={(e) =>
                        setProjectInstructions((prev) => ({
                          ...prev,
                          projectContext: e.target.value,
                        }))
                      }
                      rows={3}
                      className="min-h-[80px]"
                    />
                  </div> */}

                    <div className="space-y-2">
                      <Label
                        htmlFor="tone"
                        className="text-xs font-medium text-muted-foreground uppercase tracking-wide"
                      >
                        Tone (Optional)
                      </Label>
                      <p className="text-xs text-yellow-800">
                        The character limit is 350
                      </p>
                      <Textarea
                        id="tone"
                        placeholder="Specify the desired tone (e.g., formal, informal, technical, conversational)..."
                        value={projectInstructions.tone}
                        maxLength={350}
                        onChange={(e) =>
                          setProjectInstructions((prev) => ({
                            ...prev,
                            tone: e.target.value,
                          }))
                        }
                        rows={3}
                        className="min-h-[80px]"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label
                        htmlFor="genderHandling"
                        className="text-xs font-medium text-muted-foreground uppercase tracking-wide"
                      >
                        How to Handle Gender (Optional)
                      </Label>
                      <p className="text-xs text-yellow-800">
                        The character limit is 350
                      </p>
                      <Textarea
                        id="genderHandling"
                        placeholder="Provide guidelines for handling gender-specific language and terms..."
                        value={projectInstructions.genderHandling}
                        maxLength={350}
                        onChange={(e) =>
                          setProjectInstructions((prev) => ({
                            ...prev,
                            genderHandling: e.target.value,
                          }))
                        }
                        rows={3}
                        className="min-h-[80px]"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label
                        htmlFor="styleGuideHighlights"
                        className="text-xs font-medium text-muted-foreground uppercase tracking-wide"
                      >
                        Style Guide Highlights (Optional) <br /> For best
                        results, keep these instructions brief and to the point
                      </Label>
                      <p className="text-xs text-yellow-800">
                        The character limit is 500
                      </p>
                      <Textarea
                        id="styleGuideHighlights"
                        placeholder="Key style guide points and specific requirements..."
                        value={projectInstructions.styleGuideHighlights}
                        maxLength={500}
                        onChange={(e) =>
                          setProjectInstructions((prev) => ({
                            ...prev,
                            styleGuideHighlights: e.target.value,
                          }))
                        }
                        rows={3}
                        className="min-h-[80px]"
                      />
                    </div>
                    <div className="space-y-2">
                      <Label
                        htmlFor="audience"
                        className="text-xs font-medium text-muted-foreground uppercase tracking-wide"
                      >
                        Target Audience (Optional)
                      </Label>
                      <p className="text-xs text-yellow-800">
                        The character limit is 350
                      </p>
                      <Textarea
                        id="audience"
                        placeholder="Target audience for the translations..."
                        maxLength={350}
                        value={audience}
                        onChange={(e) => setAudience(e.target.value)}
                        className="min-h-[40px]"
                      />
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          <DialogFooter>
            <Button variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button
              onClick={handleStartAnalysis}
              disabled={
                selectedSourceFileIds.length === 0 ||
                starting ||
                loading ||
                // Disable if user doesn't have enough credits/free analyses
                (!hasEnoughCredits && !hasFreeAnalyses) ||
                (hasFreeAnalyses && !hasEnoughFreeAnalyses)
              }
            >
              {starting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  {startPhase === "estimating" ? (
                    <>Estimating cost...</>
                  ) : (
                    <>
                      Starting{" "}
                      {selectedSourceFileIds.length > 1
                        ? "Analyses"
                        : "Analysis"}
                      ...
                    </>
                  )}
                </>
              ) : (
                <>
                  <Play className="h-4 w-4 mr-2" />
                  Start{" "}
                  {selectedSourceFileIds.length > 1 ? "Analyses" : "Analysis"}
                </>
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Pre-flight spend gate. Shown only when a file is rejected -- the
          estimated figure is deliberately not surfaced to the user. */}
      <Dialog
        open={costBlockedFiles.length > 0}
        onOpenChange={(o) => !o && setCostBlockedFiles([])}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>
              {costBlockedFiles.length === 1
                ? "This file is too large to analyse automatically"
                : "Some files are too large to analyse automatically"}
            </DialogTitle>
            <DialogDescription>
              Please contact support to run{" "}
              {costBlockedFiles.length === 1
                ? "this analysis"
                : "these analyses"}
              .
            </DialogDescription>
          </DialogHeader>

          <ul className="space-y-1 text-sm">
            {costBlockedFiles.map((f) => (
              <li key={f.fileId} className="flex items-start gap-2">
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
                <span>
                  <span className="font-medium">{f.fileName}</span>
                  {typeof f.totalSegments === "number" && (
                    <span className="text-muted-foreground">
                      {" "}
                      — {f.totalSegments.toLocaleString()} segments
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="outline" onClick={() => setCostBlockedFiles([])}>
              Close
            </Button>
            <Button asChild>
              <a href={buildSupportMailto(costBlockedFiles, projectId)}>
                <Mail className="mr-2 h-4 w-4" />
                Contact support
              </a>
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
