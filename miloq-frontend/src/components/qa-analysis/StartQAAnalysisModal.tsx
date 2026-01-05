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
import { toast } from "@/hooks/use-toast";
import {
  projectFilesApi,
  qaAnalysisApi,
  creditsApi,
  ProjectFile,
  StartQAAnalysisRequest,
  StartQAAnalysisResponse,
} from "@/lib/api";
import { jobTracker } from "@/lib/jobTracker";
import {
  FileText,
  Database,
  Play,
  Loader2,
  Settings,
  Coins,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuthStore } from "@/store/useAuthStore";

interface StartQAAnalysisModalProps {
  projectId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAnalysisCreated: () => void;
  project?: any; // Project object containing saved projectInstructions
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
  const [selectedSourceFileId, setSelectedSourceFileId] = useState<string>("");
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
        (analysis) => analysis.projectInstructions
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
    setSelectedSourceFileId("");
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
    if (!selectedSourceFileId) {
      toast({
        title: "Error",
        description: "Please select a source XLIFF file",
        variant: "destructive",
      });
      return;
    }

    setStarting(true);
    try {
      const requestData: StartQAAnalysisRequest = {
        sourceFileId: selectedSourceFileId,
        termListFileId: selectedTermListFileId || undefined,
        analysisName: analysisName || undefined,
        projectInstructions: Object.values(projectInstructions).some((v) =>
          v.trim()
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
        }
      );

      toast({
        title: "Success",
        description:
          "QA analysis started successfully. You'll be notified when it's complete.",
      });

      // Close the modal and reset form
      resetForm();
      onOpenChange(false);
    } catch (error: any) {
      console.error("Failed to start QA analysis:", error);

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
      } else {
        toast({
          title: "Error",
          description:
            error.response?.data?.message || "Failed to start QA analysis",
          variant: "destructive",
        });
      }
    } finally {
      setStarting(false);
    }
  };

  const xliffFiles = files.filter((file) => file.type === "xliff");
  const termListFiles = files.filter((file) => file.type === "termList");

  return (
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
                    {!hasFreeAnalyses && creditBalance < 3 && (
                      <span className="text-destructive ml-2">
                        (Insufficient credits - 3 credits required. Please
                        purchase more in Cavya)
                      </span>
                    )}
                  </span>
                </div>
              )}

              {/* Cost info */}
              {!hasFreeAnalyses &&
                creditBalance !== null &&
                creditBalance >= 3 && (
                  <div className="text-xs text-muted-foreground">
                    This analysis will cost 3 credits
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

              {/* Source File */}
              <div className="space-y-2">
                <Label htmlFor="sourceFile">
                  <FileText className="h-4 w-4 inline mr-1" />
                  Source XLIFF File *
                </Label>
                <Select
                  value={selectedSourceFileId}
                  onValueChange={(value) => {
                    setSelectedSourceFileId(value);
                    // Auto-populate analysis name with the selected file's name (without extension)
                    const selectedFile = xliffFiles.find(
                      (file) => file.id === value
                    );
                    if (selectedFile) {
                      const nameWithoutExtension =
                        selectedFile.fileName.replace(/\.[^/.]+$/, "");
                      setAnalysisName(nameWithoutExtension);
                    }
                  }}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Select XLIFF file..." />
                  </SelectTrigger>
                  <SelectContent>
                    {xliffFiles.length === 0 ? (
                      <SelectItem value="none" disabled>
                        No XLIFF files found
                      </SelectItem>
                    ) : (
                      xliffFiles.map((file) => (
                        <SelectItem key={file.id} value={file.id}>
                          <div className="flex items-center justify-between w-full">
                            <span>{file.fileName}</span>
                            <span className="text-xs text-gray-500 ml-2">
                              {(file.fileSize / 1024).toFixed(1)} KB
                            </span>
                          </div>
                        </SelectItem>
                      ))
                    )}
                  </SelectContent>
                </Select>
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
                      Style Guide Highlights (Optional) <br /> For best results,
                      keep these instructions brief and to the point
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
                    <Input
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
              !selectedSourceFileId ||
              starting ||
              loading ||
              // Disable if: no free analyses AND insufficient credits
              (!hasFreeAnalyses &&
                (creditBalance === null || creditBalance < 3))
            }
          >
            {starting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Starting Analysis...
              </>
            ) : (
              <>
                <Play className="h-4 w-4 mr-2" />
                Start Analysis
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
