import React, { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  FileText,
  Download,
  Loader2,
  BarChart3,
  CheckCircle,
  GitCompare,
  Calendar,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import {
  qaAnalysisApi,
  QAAnalysisWithFiles,
  fileBasedChecksApi,
  FileBasedCheckRun,
  consistencyAnalysisApi,
  CrossFileConsistencyAnalysis,
} from "@/lib/api";

interface ConsolidatedReportTabProps {
  projectId: string;
  projectName?: string;
}

export const ConsolidatedReportTab: React.FC<ConsolidatedReportTabProps> = ({
  projectId,
  projectName,
}) => {
  // State for data
  const [qaAnalyses, setQaAnalyses] = useState<QAAnalysisWithFiles[]>([]);
  const [fileBasedCheckRuns, setFileBasedCheckRuns] = useState<
    FileBasedCheckRun[]
  >([]);
  const [consistencyAnalyses, setConsistencyAnalyses] = useState<
    CrossFileConsistencyAnalysis[]
  >([]);

  // Loading states
  const [isLoadingQA, setIsLoadingQA] = useState(true);
  const [isLoadingFileBased, setIsLoadingFileBased] = useState(true);
  const [isLoadingConsistency, setIsLoadingConsistency] = useState(true);
  const [isDownloading, setIsDownloading] = useState(false);

  // Selected items
  const [selectedQAIds, setSelectedQAIds] = useState<Set<string>>(new Set());
  const [selectedFileBasedIds, setSelectedFileBasedIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectedConsistencyIds, setSelectedConsistencyIds] = useState<
    Set<string>
  >(new Set());

  // Load all data on mount
  useEffect(() => {
    const loadData = async () => {
      // Load QA Analyses
      setIsLoadingQA(true);
      try {
        const data = await qaAnalysisApi.getQAAnalysesByProjectId(projectId);
        // Only show completed analyses
        const completedAnalyses = data.filter((a) => a.status === "completed");
        setQaAnalyses(completedAnalyses);
      } catch (error) {
        console.error("Failed to load QA analyses:", error);
      } finally {
        setIsLoadingQA(false);
      }

      // Load File-Based Check Runs
      setIsLoadingFileBased(true);
      try {
        const data = await fileBasedChecksApi.getCheckRunsByProject(projectId);
        // Only show completed runs
        const completedRuns = data.filter((r) => r.status === "completed");
        setFileBasedCheckRuns(completedRuns);
      } catch (error) {
        console.error("Failed to load file-based check runs:", error);
      } finally {
        setIsLoadingFileBased(false);
      }

      // Load Consistency Analyses
      setIsLoadingConsistency(true);
      try {
        const data =
          await consistencyAnalysisApi.getConsistencyAnalyses(projectId);
        // Only show completed analyses
        const completedAnalyses = data.filter((a) => a.status === "completed");
        setConsistencyAnalyses(completedAnalyses);
      } catch (error) {
        console.error("Failed to load consistency analyses:", error);
      } finally {
        setIsLoadingConsistency(false);
      }
    };

    loadData();
  }, [projectId]);

  // Toggle individual selection
  const toggleQASelection = (id: string) => {
    const newSet = new Set(selectedQAIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedQAIds(newSet);
  };

  const toggleFileBasedSelection = (id: string) => {
    const newSet = new Set(selectedFileBasedIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedFileBasedIds(newSet);
  };

  const toggleConsistencySelection = (id: string) => {
    const newSet = new Set(selectedConsistencyIds);
    if (newSet.has(id)) {
      newSet.delete(id);
    } else {
      newSet.add(id);
    }
    setSelectedConsistencyIds(newSet);
  };

  // Select all handlers
  const toggleSelectAllQA = () => {
    if (selectedQAIds.size === qaAnalyses.length) {
      setSelectedQAIds(new Set());
    } else {
      setSelectedQAIds(new Set(qaAnalyses.map((a) => a.id)));
    }
  };

  const toggleSelectAllFileBased = () => {
    if (selectedFileBasedIds.size === fileBasedCheckRuns.length) {
      setSelectedFileBasedIds(new Set());
    } else {
      setSelectedFileBasedIds(new Set(fileBasedCheckRuns.map((r) => r.id)));
    }
  };

  const toggleSelectAllConsistency = () => {
    if (selectedConsistencyIds.size === consistencyAnalyses.length) {
      setSelectedConsistencyIds(new Set());
    } else {
      setSelectedConsistencyIds(new Set(consistencyAnalyses.map((a) => a.id)));
    }
  };

  // Check if any items are selected
  const hasSelection =
    selectedQAIds.size > 0 ||
    selectedFileBasedIds.size > 0 ||
    selectedConsistencyIds.size > 0;

  // Handle download
  const handleDownload = async () => {
    if (!hasSelection) {
      toast({
        title: "No items selected",
        description:
          "Please select at least one item to include in the report.",
        variant: "destructive",
      });
      return;
    }

    setIsDownloading(true);
    try {
      const blob = await qaAnalysisApi.exportSelectiveConsolidatedReport(
        projectId,
        {
          qaAnalysisIds: Array.from(selectedQAIds),
          fileBasedCheckRunIds: Array.from(selectedFileBasedIds),
          consistencyAnalysisIds: Array.from(selectedConsistencyIds),
        },
      );

      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `consolidated-report-${projectName ?? projectId}-${
        new Date().toISOString().split("T")[0]
      }.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast({
        title: "Download successful",
        description: "Consolidated report has been downloaded.",
      });
    } catch (error) {
      console.error("Failed to download report:", error);
      toast({
        title: "Download failed",
        description:
          "Failed to generate consolidated report. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  const isLoading = isLoadingQA || isLoadingFileBased || isLoadingConsistency;
  const totalItems =
    qaAnalyses.length + fileBasedCheckRuns.length + consistencyAnalyses.length;
  const selectedCount =
    selectedQAIds.size +
    selectedFileBasedIds.size +
    selectedConsistencyIds.size;

  return (
    <div className="space-y-6">
      {/* Header Card */}
      <Card>
        <CardHeader>
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <CardTitle className="flex items-center gap-2 text-lg">
                <FileText className="h-5 w-5" />
                Generate Consolidated Report
              </CardTitle>
              <p className="text-sm text-muted-foreground mt-1">
                Select the QA runs you want to include in the consolidated
                report. The report will contain all unconfirmed issues from the
                selected analyses.
              </p>
            </div>
            <div className="flex items-center gap-3">
              {selectedCount > 0 && (
                <Badge
                  variant="secondary"
                  className="text-sm px-5 py-1 whitespace-nowrap"
                >
                  {selectedCount} selected
                </Badge>
              )}
              <Button
                onClick={handleDownload}
                disabled={!hasSelection || isDownloading}
                className="min-w-[160px]"
              >
                {isDownloading ? (
                  <>
                    <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                    Generating...
                  </>
                ) : (
                  <>
                    <Download className="h-4 w-4 mr-2" />
                    Download Report
                  </>
                )}
              </Button>
            </div>
          </div>
        </CardHeader>
      </Card>

      {isLoading ? (
        <Card>
          <CardContent className="py-12">
            <div className="flex flex-col items-center justify-center">
              <Loader2 className="h-8 w-8 animate-spin text-primary mb-4" />
              <p className="text-muted-foreground">
                Loading available analyses...
              </p>
            </div>
          </CardContent>
        </Card>
      ) : totalItems === 0 ? (
        <Card>
          <CardContent className="py-12">
            <div className="flex flex-col items-center justify-center text-center">
              <FileText className="h-12 w-12 text-muted-foreground mb-4" />
              <h3 className="text-lg font-medium mb-2">
                No Completed Analyses
              </h3>
              <p className="text-muted-foreground max-w-md">
                There are no completed QA analyses, rule-based check runs, or
                consistency analyses for this project yet. Run some analyses
                first to generate a consolidated report.
              </p>
            </div>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* AI QA Analyses Section */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <BarChart3 className="h-4 w-4 text-blue-600" />
                  AI QA Analyses
                </CardTitle>
                {qaAnalyses.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={
                        selectedQAIds.size === qaAnalyses.length &&
                        qaAnalyses.length > 0
                      }
                      onCheckedChange={toggleSelectAllQA}
                    />
                    <span className="text-xs text-muted-foreground">
                      Select all
                    </span>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              {qaAnalyses.length === 0 ? (
                <div className="text-center py-6 text-muted-foreground text-sm">
                  No completed AI QA analyses
                </div>
              ) : (
                <div className="space-y-2 max-h-[400px] overflow-y-auto">
                  {qaAnalyses.map((analysis) => (
                    <div
                      key={analysis.id}
                      className={`flex items-start gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                        selectedQAIds.has(analysis.id)
                          ? "bg-blue-50 border-blue-200 dark:bg-blue-950/30 dark:border-blue-800"
                          : "hover:bg-muted/50"
                      }`}
                      onClick={() => toggleQASelection(analysis.id)}
                    >
                      <Checkbox
                        checked={selectedQAIds.has(analysis.id)}
                        onCheckedChange={() => toggleQASelection(analysis.id)}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {analysis.analysisName ||
                            `Analysis ${new Date(
                              analysis.createdAt,
                            ).toLocaleDateString()}`}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {new Date(analysis.createdAt).toLocaleDateString()}
                          </span>
                          {analysis.issuesFound > 0 && (
                            <Badge
                              variant="destructive"
                              className="text-xs px-1.5 py-0"
                            >
                              {analysis.issuesFound} issues
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Rule-Based Check Runs Section */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <CheckCircle className="h-4 w-4 text-green-600" />
                  Rule-Based Checks
                </CardTitle>
                {fileBasedCheckRuns.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={
                        selectedFileBasedIds.size ===
                          fileBasedCheckRuns.length &&
                        fileBasedCheckRuns.length > 0
                      }
                      onCheckedChange={toggleSelectAllFileBased}
                    />
                    <span className="text-xs text-muted-foreground">
                      Select all
                    </span>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              {fileBasedCheckRuns.length === 0 ? (
                <div className="text-center py-6 text-muted-foreground text-sm">
                  No completed rule-based check runs
                </div>
              ) : (
                <div className="space-y-2 max-h-[400px] overflow-y-auto">
                  {fileBasedCheckRuns.map((run) => (
                    <div
                      key={run.id}
                      className={`flex items-start gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                        selectedFileBasedIds.has(run.id)
                          ? "bg-green-50 border-green-200 dark:bg-green-950/30 dark:border-green-800"
                          : "hover:bg-muted/50"
                      }`}
                      onClick={() => toggleFileBasedSelection(run.id)}
                    >
                      <Checkbox
                        checked={selectedFileBasedIds.has(run.id)}
                        onCheckedChange={() => toggleFileBasedSelection(run.id)}
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {run.runName ||
                            `Check Run ${new Date(
                              run.createdAt,
                            ).toLocaleDateString()}`}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {new Date(run.createdAt).toLocaleDateString()}
                          </span>
                          {(run.unconfirmedCount ?? run.totalChecksFound) >
                            0 && (
                            <Badge
                              variant="outline"
                              className="text-xs px-1.5 py-0"
                            >
                              {run.unconfirmedCount ?? run.totalChecksFound}{" "}
                              unconfirmed
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Consistency Analyses Section */}
          <Card>
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="flex items-center gap-2 text-base">
                  <GitCompare className="h-4 w-4 text-purple-600" />
                  Consistency Analyses
                </CardTitle>
                {consistencyAnalyses.length > 0 && (
                  <div className="flex items-center gap-2">
                    <Checkbox
                      checked={
                        selectedConsistencyIds.size ===
                          consistencyAnalyses.length &&
                        consistencyAnalyses.length > 0
                      }
                      onCheckedChange={toggleSelectAllConsistency}
                    />
                    <span className="text-xs text-muted-foreground">
                      Select all
                    </span>
                  </div>
                )}
              </div>
            </CardHeader>
            <CardContent className="pt-0">
              {consistencyAnalyses.length === 0 ? (
                <div className="text-center py-6 text-muted-foreground text-sm">
                  No completed consistency analyses
                </div>
              ) : (
                <div className="space-y-2 max-h-[400px] overflow-y-auto">
                  {consistencyAnalyses.map((analysis) => (
                    <div
                      key={analysis.id}
                      className={`flex items-start gap-3 p-3 rounded-lg border transition-colors cursor-pointer ${
                        selectedConsistencyIds.has(analysis.id)
                          ? "bg-purple-50 border-purple-200 dark:bg-purple-950/30 dark:border-purple-800"
                          : "hover:bg-muted/50"
                      }`}
                      onClick={() => toggleConsistencySelection(analysis.id)}
                    >
                      <Checkbox
                        checked={selectedConsistencyIds.has(analysis.id)}
                        onCheckedChange={() =>
                          toggleConsistencySelection(analysis.id)
                        }
                        className="mt-0.5"
                      />
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium truncate">
                          {analysis.analysisName ||
                            `Analysis ${new Date(
                              analysis.createdAt,
                            ).toLocaleDateString()}`}
                        </p>
                        <div className="flex flex-wrap items-center gap-2 mt-1">
                          <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            {new Date(analysis.createdAt).toLocaleDateString()}
                          </span>
                          {analysis.totalIssuesFound > 0 && (
                            <Badge
                              variant="secondary"
                              className="text-xs px-1.5 py-0"
                            >
                              {analysis.totalIssuesFound} issues
                            </Badge>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
};
