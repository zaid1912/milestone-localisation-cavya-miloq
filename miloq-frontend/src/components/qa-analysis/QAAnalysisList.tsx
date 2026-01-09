import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Plus,
  Calendar,
  FileText,
  Database,
  BarChart3,
  Download,
  Loader2,
} from "lucide-react";
import { toast } from "@/hooks/use-toast";
import { qaAnalysisApi, QAAnalysisWithFiles } from "@/lib/api";
import { StartQAAnalysisModal } from "./StartQAAnalysisModal";

interface QAAnalysisListProps {
  projectId: string;
  onAnalysisSelect: (analysis: QAAnalysisWithFiles) => void;
  selectedAnalysisId?: string;
  project?: any; // Project object for prepopulating instructions
}

export function QAAnalysisList({
  projectId,
  onAnalysisSelect,
  selectedAnalysisId,
  project,
}: QAAnalysisListProps) {
  const [analyses, setAnalyses] = useState<QAAnalysisWithFiles[]>([]);
  const [loading, setLoading] = useState(true);
  const [showStartModal, setShowStartModal] = useState(false);
  const [isDownloadingProjectReport, setIsDownloadingProjectReport] =
    useState(false);

  const loadAnalyses = async () => {
    try {
      const data = await qaAnalysisApi.getQAAnalysesByProjectId(projectId);
      setAnalyses(data);
    } catch (error) {
      console.error("Failed to load QA analyses:", error);
      toast({
        title: "Error",
        description: "Failed to load QA analyses",
        variant: "destructive",
      });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadAnalyses();
  }, [projectId]);

  const handleAnalysisCreated = () => {
    setShowStartModal(false);
    loadAnalyses();
  };

  const handleDownloadProjectReport = async () => {
    if (!projectId) return;

    setIsDownloadingProjectReport(true);
    try {
      const blob =
        await qaAnalysisApi.exportConsolidatedProjectReport(projectId);
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = `qa-project-report-${projectId}-${
        new Date().toISOString().split("T")[0]
      }.xlsx`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast({
        title: "Download successful",
        description: "Project QA report has been downloaded.",
      });
    } catch (error) {
      console.error("Failed to download project report:", error);
      toast({
        title: "Download failed",
        description: "Failed to download project report. Please try again.",
        variant: "destructive",
      });
    } finally {
      setIsDownloadingProjectReport(false);
    }
  };

  const getStatusBadgeVariant = (status: string) => {
    switch (status) {
      case "completed":
        return "default";
      case "processing":
        return "secondary";
      case "failed":
        return "destructive";
      default:
        return "outline";
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-4 bg-gray-200 rounded animate-pulse" />
        <div className="h-32 bg-gray-200 rounded animate-pulse" />
        <div className="h-32 bg-gray-200 rounded animate-pulse" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <h3 className="text-lg font-semibold">QA Analyses</h3>

        <div className="flex flex-col gap-2">
          {analyses.length > 0 && (
            <Button
              onClick={handleDownloadProjectReport}
              disabled={isDownloadingProjectReport}
              size="sm"
              variant="outline"
            >
              {isDownloadingProjectReport ? (
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
              ) : (
                <Download className="h-4 w-4 mr-2" />
              )}
              <span className="hidden sm:inline">Download Project Report</span>
              <span className="sm:hidden">Project Report</span>
            </Button>
          )}

          <Button onClick={() => setShowStartModal(true)} size="sm">
            <Plus className="h-4 w-4 mr-2" />
            <span className="hidden sm:inline">Start New Analysis</span>
            <span className="sm:hidden">New Analysis</span>
          </Button>
        </div>
      </div>

      {analyses.length === 0 ? (
        <Card>
          <CardContent className="py-8 text-center">
            <BarChart3 className="h-12 w-12 mx-auto text-gray-400 mb-4" />
            <p className="text-gray-500 mb-4">
              No QA analyses found for this project.
            </p>
            <Button
              onClick={() => setShowStartModal(true)}
              className="w-full sm:w-auto"
            >
              <Plus className="h-4 w-4 mr-2" />
              <span className="hidden sm:inline">
                Start Your First Analysis
              </span>
              <span className="sm:hidden">Start Analysis</span>
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {analyses.map((analysis) => (
            <Card
              key={analysis.id}
              className={`cursor-pointer transition-colors ${
                selectedAnalysisId === analysis.id
                  ? "ring-2 ring-blue-500 bg-blue-50"
                  : "hover:bg-gray-50"
              }`}
              onClick={() => onAnalysisSelect(analysis)}
            >
              <CardHeader className="pb-2">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-0">
                  <CardTitle className="text-sm sm:text-base pr-0 sm:pr-4">
                    {analysis.analysisName ||
                      `Analysis ${new Date(analysis.createdAt).toLocaleDateString()}`}
                  </CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge
                      variant={getStatusBadgeVariant(analysis.status)}
                      className="text-xs"
                    >
                      {analysis.status}
                    </Badge>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4 text-xs sm:text-sm text-gray-600">
                    <div className="flex items-center gap-1">
                      <Calendar className="h-3 w-3 sm:h-4 sm:w-4" />
                      <span className="truncate">
                        {new Date(analysis.createdAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="flex items-center gap-1">
                      <FileText className="h-3 w-3 sm:h-4 sm:w-4" />
                      <span>{analysis.totalSegments} segments</span>
                    </div>
                    {analysis.issuesFound > 0 && (
                      <div className="flex items-center gap-1 text-red-600">
                        <span>⚠️ {analysis.issuesFound} issues</span>
                      </div>
                    )}
                  </div>

                  {analysis.sourceFile && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-xs text-gray-500">
                      <FileText className="h-3 w-3" />
                      <span
                        title={analysis.sourceFile.fileName}
                        className="truncate max-w-32 sm:max-w-none"
                      >
                        {analysis.sourceFile.fileName.length > 50
                          ? analysis.sourceFile.fileName.slice(0, 50) + "..."
                          : analysis.sourceFile.fileName}
                      </span>
                    </div>
                  )}

                  {analysis.termListFile && (
                    <div className="flex flex-col sm:flex-row sm:items-center gap-1 sm:gap-4 text-xs text-gray-500">
                      <Database className="h-3 w-3" />
                      <span
                        title={analysis.termListFile.fileName}
                        className="truncate max-w-32 sm:max-w-none"
                      >
                        {analysis.termListFile.fileName.length > 50
                          ? analysis.termListFile.fileName.slice(0, 50) + "..."
                          : analysis.termListFile.fileName}
                      </span>
                    </div>
                  )}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <StartQAAnalysisModal
        projectId={projectId}
        open={showStartModal}
        onOpenChange={setShowStartModal}
        onAnalysisCreated={handleAnalysisCreated}
        project={project}
      />
    </div>
  );
}
