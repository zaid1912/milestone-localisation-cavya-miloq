import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import {
  ResizablePanelGroup,
  ResizablePanel,
  ResizableHandle,
} from "@/components/ui/resizable";
import {
  BarChart3,
  FileText,
  Settings,
  TrendingUp,
  Download,
  Loader2,
} from "lucide-react";
import { QAAnalysisList } from "@/components/qa-analysis/QAAnalysisList";
import { qaAnalysisApi, ProjectQAAnalysesAggregatedStats } from "@/lib/api";
import { toast } from "@/hooks/use-toast";

interface QAAnalysis {
  id: string;
  analysisName?: string;
  createdAt: string;
  status: string;
  totalSegments: number;
  confirmedSegments: number;
  issuesFound: number;
  notSureCount?: number;
  claudeInputTokens?: number;
  claudeOutputTokens?: number;
  geminiInputTokens?: number;
  geminiOutputTokens?: number;
  totalCostUSD?: string;
  aiProvider: string;
  sourceLanguage?: string;
  targetLanguage?: string;
  audience?: string;
  sourceFile?: {
    fileName: string;
  };
  termListFile?: {
    fileName: string;
  };
  projectInstructions?: string;
}

interface ProjectQAAnalysesTabProps {
  projectId: string | undefined;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  selectedQAAnalysis: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  project?: any;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  onAnalysisSelect: (analysis: any) => void;
  onActiveTabChange: (tab: string, qaAnalysisId?: string) => void;
}

export const ProjectQAAnalysesTab: React.FC<ProjectQAAnalysesTabProps> = ({
  projectId,
  selectedQAAnalysis,
  project,
  onAnalysisSelect,
  onActiveTabChange,
}) => {
  const [aggregatedStats, setAggregatedStats] =
    useState<ProjectQAAnalysesAggregatedStats | null>(null);
  const [loadingStats, setLoadingStats] = useState(false);
  const [isDownloading, setIsDownloading] = useState(false);

  const loadAggregatedStats = async () => {
    if (!projectId) return;

    setLoadingStats(true);
    try {
      const stats =
        await qaAnalysisApi.getProjectQAAnalysesAggregatedStats(projectId);
      setAggregatedStats(stats);
    } catch (error) {
      console.error("Failed to load aggregated stats:", error);
      toast({
        title: "Error",
        description: "Failed to load project statistics",
        variant: "destructive",
      });
    } finally {
      setLoadingStats(false);
    }
  };

  useEffect(() => {
    loadAggregatedStats();
  }, [projectId]);

  const handleDownloadConsolidatedReport = async () => {
    if (!selectedQAAnalysis) return;
    setIsDownloading(true);

    try {
      const blob = await qaAnalysisApi.exportToExcelByQAAnalysisId(
        selectedQAAnalysis.id,
        "issues_only",
      );
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `AI-QA-${project?.title ?? selectedQAAnalysis.id}-${
        new Date().toISOString().split("T")[0]
      }.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast({
        title: "Download successful",
        description: "QA report has been downloaded.",
      });
    } catch (error) {
      console.error("Failed to download AI-QA report:", error);
      toast({
        title: "Download failed",
        description: "Failed to download AI-QA report. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="space-y-4 sm:space-y-6">
      {projectId ? (
        <>
          {/* Project-wide Aggregated Statistics */}
          {aggregatedStats && aggregatedStats.totalAnalyses > 0 && (
            // <Card className="bg-gradient-to-r from-blue-50 to-indigo-50 dark:from-blue-950/20 dark:to-indigo-950/20 border-blue-200 dark:border-blue-800">
            //   <CardHeader className="pb-3">
            //     <CardTitle className="flex items-center gap-2 text-lg text-blue-900 dark:text-blue-100">
            //       <TrendingUp className="h-5 w-5" />
            //       Project QA Statistics
            //       <Badge variant="outline" className="text-xs bg-white/50">
            //         {aggregatedStats.totalAnalyses} Analysis
            //       </Badge>
            //     </CardTitle>
            //   </CardHeader>
            //   <CardContent className="pt-0">
            //     <div className="grid grid-cols-2 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            //       {/* Combined Token Usage */}
            //       {aggregatedStats.tokenUsage.combined.totalTokens > 0 && (
            //         <Card className="bg-white/50 dark:bg-gray-800/50">
            //           <CardContent className="p-4">
            //             <div className="text-xl font-bold text-blue-700 dark:text-blue-300">
            //               {aggregatedStats.tokenUsage.combined.totalTokens.toLocaleString()}
            //             </div>
            //             <p className="text-sm text-gray-600 dark:text-gray-400">
            //               Total Tokens
            //             </p>
            //           </CardContent>
            //         </Card>
            //       )}

            //       {/* Claude Tokens */}
            //       {aggregatedStats.tokenUsage.claude.totalTokens > 0 && (
            //         <Card className="bg-white/50 dark:bg-gray-800/50">
            //           <CardContent className="p-4">
            //             <div className="text-lg font-bold text-purple-700 dark:text-purple-300">
            //               {aggregatedStats.tokenUsage.claude.totalTokens.toLocaleString()}
            //             </div>
            //             <p className="text-sm text-gray-600 dark:text-gray-400">
            //               Claude Tokens
            //             </p>
            //             <p className="text-xs text-gray-500">
            //               (
            //               {aggregatedStats.tokenUsage.claude.inputTokens.toLocaleString()}{" "}
            //               in,{" "}
            //               {aggregatedStats.tokenUsage.claude.outputTokens.toLocaleString()}{" "}
            //               out)
            //             </p>
            //           </CardContent>
            //         </Card>
            //       )}

            //       {/* Gemini Tokens */}
            //       {aggregatedStats.tokenUsage.gemini.totalTokens > 0 && (
            //         <Card className="bg-white/50 dark:bg-gray-800/50">
            //           <CardContent className="p-4">
            //             <div className="text-lg font-bold text-blue-700 dark:text-blue-300">
            //               {aggregatedStats.tokenUsage.gemini.totalTokens.toLocaleString()}
            //             </div>
            //             <p className="text-sm text-gray-600 dark:text-gray-400">
            //               Gemini Tokens
            //             </p>
            //             <p className="text-xs text-gray-500">
            //               (
            //               {aggregatedStats.tokenUsage.gemini.inputTokens.toLocaleString()}{" "}
            //               in,{" "}
            //               {aggregatedStats.tokenUsage.gemini.outputTokens.toLocaleString()}{" "}
            //               out)
            //             </p>
            //           </CardContent>
            //         </Card>
            //       )}

            //       {/* Total Cost */}
            //       <Card className="bg-white/50 dark:bg-gray-800/50">
            //         <CardContent className="p-4">
            //           <div className="text-xl font-bold text-green-700 dark:text-green-300">
            //             ${Number(aggregatedStats.totalCostUSD).toFixed(4)}
            //           </div>
            //           <p className="text-sm text-gray-600 dark:text-gray-400">
            //             Total Project Cost
            //           </p>
            //         </CardContent>
            //       </Card>
            //     </div>
            //   </CardContent>
            // </Card>
            <></>
          )}

          {/* Loading state for aggregated stats */}
          {/* {loadingStats && (
            <Card className="animate-pulse">
              <CardContent className="py-6">
                <div className="h-4 bg-[#F8F8F0] rounded w-1/4 mb-4"></div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                  <div className="h-20 bg-[#F8F8F0] rounded"></div>
                  <div className="h-20 bg-[#F8F8F0] rounded"></div>
                  <div className="h-20 bg-[#F8F8F0] rounded"></div>
                </div>
              </CardContent>
            </Card>
          )} */}
          {/* Mobile: Stack vertically, Desktop: Side by side */}
          <div className="block lg:hidden">
            <div className="space-y-4">
              <div className="p-2 sm:p-4">
                <QAAnalysisList
                  projectId={projectId}
                  onAnalysisSelect={onAnalysisSelect}
                  selectedAnalysisId={selectedQAAnalysis?.id}
                  project={project}
                />
              </div>
              <div className="p-2 sm:p-4">
                {selectedQAAnalysis ? (
                  <div className="space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 sm:gap-2">
                      <h3 className="text-base sm:text-lg font-semibold pr-0 sm:pr-4">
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
                          className="text-xs"
                        >
                          {selectedQAAnalysis.status}
                        </Badge>
                        {selectedQAAnalysis.status === "completed" && (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={handleDownloadConsolidatedReport}
                            disabled={isDownloading}
                            className="text-xs sm:text-sm"
                          >
                            {isDownloading ? (
                              <Loader2 className="h-4 w-4 animate-spin mr-2" />
                            ) : (
                              <Download className="h-4 w-4 mr-2" />
                            )}
                            <span className="hidden sm:inline">
                              Download Report
                            </span>
                            <span className="sm:hidden">Report</span>
                          </Button>
                        )}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            onActiveTabChange("segments", selectedQAAnalysis.id)
                          }
                          className="text-xs sm:text-sm bg-[#E7746C] text-white"
                        >
                          <span className="hidden sm:inline">
                            View AI QA report
                          </span>
                          <span className="sm:hidden">Segments</span>
                        </Button>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 sm:gap-4">
                      <Card>
                        <CardContent className="p-2 sm:p-4">
                          <div className="text-lg sm:text-2xl font-bold text-blue-600">
                            {selectedQAAnalysis.totalSegments}
                          </div>
                          <p className="text-xs sm:text-sm text-gray-600">
                            <span className="hidden sm:inline">
                              Total Segments
                            </span>
                            <span className="sm:hidden">Total</span>
                          </p>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="p-2 sm:p-4">
                          <div className="text-lg sm:text-2xl font-bold text-green-600">
                            {selectedQAAnalysis.confirmedSegments}
                          </div>
                          <p className="text-xs sm:text-sm text-gray-600">
                            Confirmed
                          </p>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="p-2 sm:p-4">
                          <div className="text-lg sm:text-2xl font-bold text-red-600">
                            {selectedQAAnalysis.issuesFound}
                          </div>
                          <p className="text-xs sm:text-sm text-gray-600">
                            Issues
                          </p>
                        </CardContent>
                      </Card>
                      <Card>
                        <CardContent className="p-2 sm:p-4">
                          <div className="text-lg sm:text-2xl font-bold text-orange-600">
                            {selectedQAAnalysis.notSureCount}
                          </div>
                          <p className="text-xs sm:text-sm text-gray-600">
                            <span className="hidden sm:inline">Not Sure</span>
                            <span className="sm:hidden">Unsure</span>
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
                      // <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4 mt-4">
                      //   {/* Only show Token Usage card if there are actual tokens */}
                      //   {(selectedQAAnalysis.claudeInputTokens ||
                      //     selectedQAAnalysis.claudeOutputTokens ||
                      //     selectedQAAnalysis.geminiInputTokens ||
                      //     selectedQAAnalysis.geminiOutputTokens) && (
                      //     <Card>
                      //       <CardContent className="p-2 sm:p-4">
                      //         <div className="space-y-2">
                      //           <p className="text-xs sm:text-sm font-medium text-gray-700">
                      //             Token Usage
                      //           </p>
                      //           {(selectedQAAnalysis.claudeInputTokens !== 0 ||
                      //             selectedQAAnalysis.claudeOutputTokens !==
                      //               0) && (
                      //             <div className="text-sm">
                      //               <span className="text-purple-600 font-medium text-xs sm:text-sm">
                      //                 Claude:
                      //               </span>{" "}
                      //               {(
                      //                 (selectedQAAnalysis.claudeInputTokens ||
                      //                   0) +
                      //                 (selectedQAAnalysis.claudeOutputTokens ||
                      //                   0)
                      //               ).toLocaleString()}{" "}
                      //               tokens
                      //               <span className="text-gray-500 text-xs ml-1">
                      //                 (
                      //                 {(
                      //                   selectedQAAnalysis.claudeInputTokens ||
                      //                   0
                      //                 ).toLocaleString()}{" "}
                      //                 in,{" "}
                      //                 {(
                      //                   selectedQAAnalysis.claudeOutputTokens ||
                      //                   0
                      //                 ).toLocaleString()}{" "}
                      //                 out)
                      //               </span>
                      //             </div>
                      //           )}
                      //           {(selectedQAAnalysis.geminiInputTokens !== 0 ||
                      //             selectedQAAnalysis.geminiOutputTokens !==
                      //               0) && (
                      //             <div className="text-sm">
                      //               <span className="text-blue-600 font-medium text-xs sm:text-sm">
                      //                 Gemini:
                      //               </span>{" "}
                      //               {(
                      //                 (selectedQAAnalysis.geminiInputTokens ||
                      //                   0) +
                      //                 (selectedQAAnalysis.geminiOutputTokens ||
                      //                   0)
                      //               ).toLocaleString()}{" "}
                      //               tokens
                      //               <span className="text-gray-500 text-xs ml-1">
                      //                 (
                      //                 {(
                      //                   selectedQAAnalysis.geminiInputTokens ||
                      //                   0
                      //                 ).toLocaleString()}{" "}
                      //                 in,{" "}
                      //                 {(
                      //                   selectedQAAnalysis.geminiOutputTokens ||
                      //                   0
                      //                 ).toLocaleString()}{" "}
                      //                 out)
                      //               </span>
                      //             </div>
                      //           )}
                      //         </div>
                      //       </CardContent>
                      //     </Card>
                      //   )}
                      //   {/* Always show cost card if there's cost data */}
                      //   <Card>
                      //     <CardContent className="p-2 sm:p-4">
                      //       <div className="text-lg sm:text-2xl font-bold text-green-600">
                      //         $
                      //         {selectedQAAnalysis.totalCostUSD
                      //           ? parseFloat(
                      //               selectedQAAnalysis.totalCostUSD
                      //             ).toFixed(4)
                      //           : "0.0000"}
                      //       </div>
                      //       <p className="text-xs sm:text-sm text-gray-600">
                      //         <span className="hidden sm:inline">
                      //           Total Cost (USD)
                      //         </span>
                      //         <span className="sm:hidden">Cost</span>
                      //       </p>
                      //     </CardContent>
                      //   </Card>
                      // </div>
                      <></>
                    )}

                    <Card>
                      <CardHeader>
                        <CardTitle className="text-base">
                          Analysis Details
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-4">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 sm:gap-4 text-xs sm:text-sm">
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
                                selectedQAAnalysis.createdAt,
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
                            if (selectedQAAnalysis?.projectInstructions) {
                              parsedInstructions = JSON.parse(
                                selectedQAAnalysis.projectInstructions,
                              );
                            }
                          } catch (error) {
                            console.error(
                              "Error parsing project instructions:",
                              error,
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
                                  No project-specific instructions have been
                                  provided yet. Configure instructions to
                                  customize QA analysis for this project.
                                </p>
                              </div>
                            );
                          }

                          return (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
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
                                  <div className="p-3">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Target Audience
                                    </Label>
                                    <p className="mt-1 text-sm text-muted-foreground italic">
                                      --
                                    </p>
                                  </div>
                                )}

                                {/* {parsedInstructions?.projectContext ? (
                                  <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Project Context
                                    </Label>
                                    <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                      {parsedInstructions.projectContext}
                                    </p>
                                  </div>
                                ) : (
                                  <div className="p-3">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Project Context
                                    </Label>
                                    <p className="mt-1 text-sm text-muted-foreground italic">
                                      --
                                    </p>
                                  </div>
                                )} */}

                                {parsedInstructions?.genderHandling ? (
                                  <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Gender Handling
                                    </Label>
                                    <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                      {parsedInstructions.genderHandling}
                                    </p>
                                  </div>
                                ) : (
                                  <div className="p-3">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Gender Handling
                                    </Label>
                                    <p className="mt-1 text-sm text-muted-foreground italic">
                                      --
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
                                  <div className="p-3">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Tone
                                    </Label>
                                    <p className="mt-1 text-sm text-muted-foreground italic">
                                      --
                                    </p>
                                  </div>
                                )}

                                {parsedInstructions?.styleGuideHighlights ? (
                                  <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Style Guide Highlights
                                    </Label>
                                    <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                      {parsedInstructions.styleGuideHighlights}
                                    </p>
                                  </div>
                                ) : (
                                  <div className="p-3">
                                    <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                      Style Guide Highlights
                                    </Label>
                                    <p className="mt-1 text-sm text-muted-foreground italic">
                                      --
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
                    <CardContent className="py-8 sm:py-12 text-center">
                      <BarChart3 className="h-8 w-8 sm:h-12 sm:w-12 mx-auto text-gray-400 mb-4" />
                      <p className="text-sm sm:text-base text-gray-500">
                        <span className="hidden sm:inline">
                          Select a QA analysis from the left to view details
                        </span>
                        <span className="sm:hidden">
                          Select an analysis above
                        </span>
                      </p>
                    </CardContent>
                  </Card>
                )}
              </div>
            </div>
          </div>

          {/* Desktop: Resizable panels */}
          <div className="hidden lg:block">
            <ResizablePanelGroup
              direction="horizontal"
              className="min-h-[600px]"
            >
              <ResizablePanel defaultSize={35} minSize={25}>
                <div className="h-full p-4">
                  <QAAnalysisList
                    projectId={projectId}
                    onAnalysisSelect={onAnalysisSelect}
                    selectedAnalysisId={selectedQAAnalysis?.id}
                    project={project}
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
                          {selectedQAAnalysis.status === "completed" && (
                            <Button
                              variant="outline"
                              size="sm"
                              onClick={handleDownloadConsolidatedReport}
                              disabled={isDownloading}
                            >
                              {isDownloading ? (
                                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                              ) : (
                                <Download className="h-4 w-4 mr-2" />
                              )}
                              Download Report
                            </Button>
                          )}
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              onActiveTabChange(
                                "segments",
                                selectedQAAnalysis.id,
                              )
                            }
                            className="text-xs sm:text-sm bg-[#E7746C] text-white"
                          >
                            View AI QA report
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
                            <p className="text-sm text-gray-600">Confirmed</p>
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
                            <p className="text-sm text-gray-600">Not Sure</p>
                          </CardContent>
                        </Card>
                      </div>

                      {/* Token Usage and Cost Information */}
                      {(selectedQAAnalysis.claudeInputTokens ||
                        selectedQAAnalysis.claudeOutputTokens ||
                        selectedQAAnalysis.geminiInputTokens ||
                        selectedQAAnalysis.geminiOutputTokens ||
                        selectedQAAnalysis.totalCostUSD) && (
                        // <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
                        //   {/* Only show Token Usage card if there are actual tokens */}
                        //   {(selectedQAAnalysis.claudeInputTokens ||
                        //     selectedQAAnalysis.claudeOutputTokens ||
                        //     selectedQAAnalysis.geminiInputTokens ||
                        //     selectedQAAnalysis.geminiOutputTokens) && (
                        //     <Card>
                        //       <CardContent className="p-4">
                        //         <div className="space-y-2">
                        //           <p className="text-sm font-medium text-gray-700">
                        //             Token Usage
                        //           </p>
                        //           {(selectedQAAnalysis.claudeInputTokens !==
                        //             0 ||
                        //             selectedQAAnalysis.claudeOutputTokens !==
                        //               0) && (
                        //             <div className="text-sm">
                        //               <span className="text-purple-600 font-medium">
                        //                 Claude:
                        //               </span>{" "}
                        //               {(
                        //                 (selectedQAAnalysis.claudeInputTokens ||
                        //                   0) +
                        //                 (selectedQAAnalysis.claudeOutputTokens ||
                        //                   0)
                        //               ).toLocaleString()}{" "}
                        //               tokens
                        //               <span className="text-gray-500 text-xs ml-1">
                        //                 (
                        //                 {(
                        //                   selectedQAAnalysis.claudeInputTokens ||
                        //                   0
                        //                 ).toLocaleString()}{" "}
                        //                 in,{" "}
                        //                 {(
                        //                   selectedQAAnalysis.claudeOutputTokens ||
                        //                   0
                        //                 ).toLocaleString()}{" "}
                        //                 out)
                        //               </span>
                        //             </div>
                        //           )}
                        //           {(selectedQAAnalysis.geminiInputTokens !==
                        //             0 ||
                        //             selectedQAAnalysis.geminiOutputTokens !==
                        //               0) && (
                        //             <div className="text-sm">
                        //               <span className="text-blue-600 font-medium">
                        //                 Gemini:
                        //               </span>{" "}
                        //               {(
                        //                 (selectedQAAnalysis.geminiInputTokens ||
                        //                   0) +
                        //                 (selectedQAAnalysis.geminiOutputTokens ||
                        //                   0)
                        //               ).toLocaleString()}{" "}
                        //               tokens
                        //               <span className="text-gray-500 text-xs ml-1">
                        //                 (
                        //                 {(
                        //                   selectedQAAnalysis.geminiInputTokens ||
                        //                   0
                        //                 ).toLocaleString()}{" "}
                        //                 in,{" "}
                        //                 {(
                        //                   selectedQAAnalysis.geminiOutputTokens ||
                        //                   0
                        //                 ).toLocaleString()}{" "}
                        //                 out)
                        //               </span>
                        //             </div>
                        //           )}
                        //         </div>
                        //       </CardContent>
                        //     </Card>
                        //   )}
                        //   {/* Always show cost card if there's cost data */}
                        //   <Card>
                        //     <CardContent className="p-4">
                        //       <div className="text-2xl font-bold text-green-600">
                        //         $
                        //         {selectedQAAnalysis.totalCostUSD
                        //           ? parseFloat(
                        //               selectedQAAnalysis.totalCostUSD
                        //             ).toFixed(4)
                        //           : "0.0000"}
                        //       </div>
                        //       <p className="text-sm text-gray-600">
                        //         Total Cost (USD)
                        //       </p>
                        //     </CardContent>
                        //   </Card>
                        // </div>
                        <></>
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
                                  selectedQAAnalysis.createdAt,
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
                              if (selectedQAAnalysis?.projectInstructions) {
                                parsedInstructions = JSON.parse(
                                  selectedQAAnalysis.projectInstructions,
                                );
                              }
                            } catch (error) {
                              console.error(
                                "Error parsing project instructions:",
                                error,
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
                                    No project-specific instructions have been
                                    provided yet. Configure instructions to
                                    customize QA analysis for this project.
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
                                    <div className="p-3">
                                      <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                        Target Audience
                                      </Label>
                                      <p className="mt-1 text-sm text-muted-foreground italic">
                                        --
                                      </p>
                                    </div>
                                  )}

                                  {/* {parsedInstructions?.projectContext ? (
                                    <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                      <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                        Project Context
                                      </Label>
                                      <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                        {parsedInstructions.projectContext}
                                      </p>
                                    </div>
                                  ) : (
                                    <div className="p-3">
                                      <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                        Project Context
                                      </Label>
                                      <p className="mt-1 text-sm text-muted-foreground italic">
                                        --
                                      </p>
                                    </div>
                                  )} */}

                                  {parsedInstructions?.genderHandling ? (
                                    <div className="group hover:bg-muted/30 p-3 rounded-lg transition-colors">
                                      <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                        Gender Handling
                                      </Label>
                                      <p className="mt-1 text-sm font-medium text-foreground leading-relaxed">
                                        {parsedInstructions.genderHandling}
                                      </p>
                                    </div>
                                  ) : (
                                    <div className="p-3">
                                      <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                        Gender Handling
                                      </Label>
                                      <p className="mt-1 text-sm text-muted-foreground italic">
                                        --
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
                                    <div className="p-3">
                                      <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                        Tone
                                      </Label>
                                      <p className="mt-1 text-sm text-muted-foreground italic">
                                        --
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
                                    <div className="p-3">
                                      <Label className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
                                        Style Guide Highlights
                                      </Label>
                                      <p className="mt-1 text-sm text-muted-foreground italic">
                                        --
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
                          Select a QA analysis from the left to view details
                        </p>
                      </CardContent>
                    </Card>
                  )}
                </div>
              </ResizablePanel>
            </ResizablePanelGroup>
          </div>
        </>
      ) : (
        <div>Project ID not found</div>
      )}
    </div>
  );
};
