import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  AlertCircle,
  CheckCircle,
  FileText,
  Loader2,
  Play,
  Trash2,
  Search,
  XCircle,
  Download,
} from "lucide-react";
import { toast } from "sonner";
import { FileBasedCheckModal } from "./FileBasedCheckModal";
import FileBasedCheckDetailPanel from "./FileBasedCheckDetailPanel";
import {
  fileBasedChecksApi,
  type FileBasedCheckRun,
  type FileBasedQACheck,
  type FileBasedCheckStats,
  type CheckCategory,
} from "@/lib/api";
import * as XLSX from "xlsx";

interface FileBasedChecksTabProps {
  projectId: string;
}

const categoryLabels: Record<string, string> = {
  TAGS: "Tags",
  DATES_NUMBERS: "Dates & Numbers",
  PUNCTUATION: "Punctuation & Formatting",
  SPELLING: "Spelling",
  CONSISTENCY: "Consistency",
  FORMATTING: "Formatting",
  TERMINOLOGY: "Terminology",
  TRANSLATION_MEMORY: "Translation Memory",
  OTHER: "Other",
};

const statusIcons: Record<FileBasedCheckRun["status"], React.ReactNode> = {
  pending: <Loader2 className="h-4 w-4 animate-spin text-yellow-600" />,
  processing: <Loader2 className="h-4 w-4 animate-spin text-blue-600" />,
  completed: <CheckCircle className="h-4 w-4 text-green-600" />,
  failed: <XCircle className="h-4 w-4 text-red-600" />,
};

export function FileBasedChecksTab({ projectId }: FileBasedChecksTabProps) {
  const queryClient = useQueryClient();
  const [modalOpen, setModalOpen] = useState(false);
  const [selectedRunId, setSelectedRunId] = useState<string>("");
  const [selectedCategory, setSelectedCategory] = useState<CheckCategory | "">(
    ""
  );
  const [selectedFileId, setSelectedFileId] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCheckIds, setSelectedCheckIds] = useState<string[]>([]);
  const [selectedCheck, setSelectedCheck] = useState<FileBasedQACheck | null>(
    null
  );
  const [isDetailPanelOpen, setIsDetailPanelOpen] = useState(false);

  // Fetch check runs for this project
  const { data: checkRuns = [], isLoading: runsLoading } = useQuery({
    queryKey: ["file-based-check-runs", projectId],
    queryFn: () => fileBasedChecksApi.getCheckRunsByProject(projectId),
    refetchInterval: (query) => {
      const runs = query.state.data as FileBasedCheckRun[] | undefined;
      const hasProcessing = runs?.some(
        (r) => r.status === "processing" || r.status === "pending"
      );
      return hasProcessing ? 3000 : false;
    },
  });

  // Fetch checks for selected run
  const { data: checks = [], isLoading: checksLoading } = useQuery({
    queryKey: [
      "file-based-checks",
      selectedRunId,
      selectedCategory,
      selectedFileId,
    ],
    queryFn: () =>
      fileBasedChecksApi.getChecksByRunId(selectedRunId, {
        category: selectedCategory || undefined,
        fileId: selectedFileId || undefined,
      }),
    enabled: !!selectedRunId,
  });

  // Fetch stats for selected run
  const { data: stats } = useQuery({
    queryKey: ["file-based-check-stats", selectedRunId],
    queryFn: () => fileBasedChecksApi.getCheckStats(selectedRunId),
    enabled: !!selectedRunId,
  });

  // Delete check run mutation
  const deleteRunMutation = useMutation({
    mutationFn: (runId: string) => fileBasedChecksApi.deleteCheckRun(runId),
    onSuccess: () => {
      toast.success("Check run deleted successfully");
      queryClient.invalidateQueries({
        queryKey: ["file-based-check-runs", projectId],
      });
      if (selectedRunId === deleteRunMutation.variables) {
        setSelectedRunId("");
      }
    },
    onError: () => {
      toast.error("Failed to delete check run");
    },
  });

  // Individual confirm mutation
  const confirmMutation = useMutation({
    mutationFn: ({
      checkId,
      isConfirmed,
    }: {
      checkId: string;
      isConfirmed: boolean;
    }) => fileBasedChecksApi.updateCheckConfirmation(checkId, isConfirmed),
    onSuccess: () => {
      toast.success("Check updated successfully");
      queryClient.invalidateQueries({
        queryKey: ["file-based-checks", selectedRunId],
      });
      queryClient.invalidateQueries({
        queryKey: ["file-based-check-stats", selectedRunId],
      });
    },
    onError: () => {
      toast.error("Failed to update check");
    },
  });

  // Bulk confirm mutation
  const bulkConfirmMutation = useMutation({
    mutationFn: (isConfirmed: boolean) =>
      fileBasedChecksApi.bulkUpdateCheckConfirmation(
        selectedCheckIds,
        isConfirmed
      ),
    onSuccess: () => {
      toast.success("Checks updated successfully");
      queryClient.invalidateQueries({
        queryKey: ["file-based-checks", selectedRunId],
      });
      queryClient.invalidateQueries({
        queryKey: ["file-based-check-stats", selectedRunId],
      });
      setSelectedCheckIds([]);
    },
    onError: () => {
      toast.error("Failed to update checks");
    },
  });

  // Filter checks
  const filteredChecks = useMemo(() => {
    let result = checks;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      result = result.filter(
        (check) =>
          check.description.toLowerCase().includes(term) ||
          check.sourceText.toLowerCase().includes(term) ||
          check.targetText.toLowerCase().includes(term)
      );
    }

    return result;
  }, [checks, searchTerm]);

  const selectedRun = checkRuns.find((r) => r.id === selectedRunId);

  const handleSelectAll = () => {
    if (selectedCheckIds.length === filteredChecks.length) {
      setSelectedCheckIds([]);
    } else {
      setSelectedCheckIds(filteredChecks.map((c) => c.id));
    }
  };

  const handleCheckSelect = (checkId: string) => {
    setSelectedCheckIds((prev) =>
      prev.includes(checkId)
        ? prev.filter((id) => id !== checkId)
        : [...prev, checkId]
    );
  };

  const handleRowClick = (check: FileBasedQACheck) => {
    setSelectedCheck(check);
    setIsDetailPanelOpen(true);
  };

  const handleExportToExcel = () => {
    const unconfirmedChecks = filteredChecks.filter((c) => !c.isConfirmed);

    if (unconfirmedChecks.length === 0) {
      toast.info("No unconfirmed checks to export");
      return;
    }

    // Sort by file name
    const sortedChecks = [...unconfirmedChecks].sort((a, b) => {
      const fileA = a.files?.fileName || "";
      const fileB = b.files?.fileName || "";
      return fileA.localeCompare(fileB);
    });

    const exportData = sortedChecks.map((check, index) => ({
      "#": index + 1,
      "Segment #": check.segmentOrder,
      Category:
        categoryLabels[check.checkCategory as CheckCategory] ||
        check.checkCategory,
      "Check Type": check.checkType,
      "Source Text": check.sourceText,
      "Target Text": check.targetText,
      Description: check.description,
      "Expected Value": check.expectedValue || "",
      "Actual Value": check.actualValue || "",
      File: check.files?.fileName || "",
      Status: check.status,
    }));

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Unconfirmed Checks");

    XLSX.writeFile(
      workbook,
      `file-based-checks-${selectedRun?.runName || "export"}-${new Date().toISOString().split("T")[0]}.xlsx`
    );

    toast.success(`Exported ${unconfirmedChecks.length} unconfirmed checks`);
  };

  if (runsLoading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (checkRuns.length === 0) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-semibold">File-Based QA Checks</h3>
            <p className="text-sm text-muted-foreground">
              Run quality checks directly on uploaded files
            </p>
          </div>
          <Button onClick={() => setModalOpen(true)}>
            <Play className="mr-2 h-4 w-4" />
            Run Checks on Files
          </Button>
        </div>

        <Card>
          <CardContent className="py-12 text-center">
            <FileText className="h-12 w-12 mx-auto mb-4 text-muted-foreground opacity-50" />
            <h3 className="text-lg font-semibold mb-2">
              No file-based checks yet
            </h3>
            <p className="text-sm text-muted-foreground mb-4">
              Run quality checks directly on your XLIFF files without AI
              analysis
            </p>
            <Button onClick={() => setModalOpen(true)}>
              <Play className="mr-2 h-4 w-4" />
              Run Your First Check
            </Button>
          </CardContent>
        </Card>

        <FileBasedCheckModal
          open={modalOpen}
          onOpenChange={setModalOpen}
          projectId={projectId}
        />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header with Run Selector */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex-1 w-full sm:w-auto">
          <label className="text-sm font-medium mb-2 block">
            Select Check Run
          </label>
          <Select value={selectedRunId} onValueChange={setSelectedRunId}>
            <SelectTrigger className="w-full sm:w-[400px]">
              <SelectValue placeholder="Select a check run..." />
            </SelectTrigger>
            <SelectContent>
              {checkRuns.map((run) => (
                <SelectItem key={run.id} value={run.id}>
                  <div className="flex items-center gap-2">
                    {statusIcons[run.status]}
                    <span>{run.runName}</span>
                    <span className="text-xs text-muted-foreground">
                      ({run.totalChecksFound} issues)
                    </span>
                  </div>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div className="flex items-center gap-2">
          {selectedRunId && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                if (
                  confirm("Are you sure you want to delete this check run?")
                ) {
                  deleteRunMutation.mutate(selectedRunId);
                }
              }}
              disabled={deleteRunMutation.isPending}
            >
              <Trash2 className="h-4 w-4 mr-2" />
              Delete Run
            </Button>
          )}
          <Button onClick={() => setModalOpen(true)}>
            <Play className="mr-2 h-4 w-4" />
            Run New Check
          </Button>
        </div>
      </div>

      {!selectedRunId ? (
        <Card>
          <CardContent className="py-12 text-center">
            <AlertCircle className="h-12 w-12 mx-auto mb-2 text-muted-foreground opacity-50" />
            <p className="text-muted-foreground">
              Select a check run from the dropdown above to view results
            </p>
          </CardContent>
        </Card>
      ) : selectedRun?.status === "processing" ||
        selectedRun?.status === "pending" ? (
        <Card>
          <CardContent className="py-12 text-center">
            <Loader2 className="h-12 w-12 mx-auto mb-4 animate-spin text-primary" />
            <p className="text-sm text-muted-foreground">
              Processing checks... This may take a few moments.
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          {/* Stats Cards */}
          {stats && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <Card>
                <CardContent className="p-4">
                  <div className="text-2xl font-bold">{stats.total}</div>
                  <div className="text-sm text-muted-foreground">
                    Total Issues
                  </div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-2xl font-bold text-green-600">
                    {stats.byStatus.reviewed || 0}
                  </div>
                  <div className="text-sm text-muted-foreground">Confirmed</div>
                </CardContent>
              </Card>
              <Card>
                <CardContent className="p-4">
                  <div className="text-2xl font-bold text-yellow-600">
                    {stats.total - (stats.byStatus.reviewed || 0)}
                  </div>
                  <div className="text-sm text-muted-foreground">
                    Unconfirmed
                  </div>
                </CardContent>
              </Card>
            </div>
          )}

          {/* Filters */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search checks..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="pl-9"
              />
            </div>
            <Select
              value={selectedCategory || "all"}
              onValueChange={(v) =>
                setSelectedCategory(v === "all" ? "" : (v as CheckCategory))
              }
            >
              <SelectTrigger className="w-full sm:w-[200px]">
                <SelectValue placeholder="All Categories" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Categories</SelectItem>
                {Object.entries(categoryLabels).map(([key, label]) => (
                  <SelectItem key={key} value={key}>
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            {stats && stats.byFile.length > 1 && (
              <Select
                value={selectedFileId || "all"}
                onValueChange={(v) => setSelectedFileId(v === "all" ? "" : v)}
              >
                <SelectTrigger className="w-full sm:w-[200px]">
                  <SelectValue placeholder="All Files" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Files</SelectItem>
                  {stats.byFile.map((file) => (
                    <SelectItem key={file.fileId} value={file.fileId}>
                      {file.fileName} ({file.count})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Bulk Actions */}
          {selectedCheckIds.length > 0 && (
            <div className="flex items-center gap-2 p-3 bg-muted rounded-md">
              <span className="text-sm font-medium">
                {selectedCheckIds.length} selected
              </span>
              <Button
                size="sm"
                variant="outline"
                onClick={() => bulkConfirmMutation.mutate(true)}
                disabled={bulkConfirmMutation.isPending}
              >
                Confirm
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => bulkConfirmMutation.mutate(false)}
                disabled={bulkConfirmMutation.isPending}
              >
                Unconfirm
              </Button>
              <Button
                size="sm"
                variant="outline"
                onClick={() => setSelectedCheckIds([])}
              >
                Clear
              </Button>
            </div>
          )}

          {/* Actions Bar */}
          <div className="flex items-center justify-between">
            <Button size="sm" variant="outline" onClick={handleSelectAll}>
              {selectedCheckIds.length === filteredChecks.length
                ? "Deselect All"
                : "Select All"}
            </Button>

            <Button
              size="sm"
              variant="outline"
              onClick={handleExportToExcel}
              disabled={
                filteredChecks.filter((c) => !c.isConfirmed).length === 0
              }
            >
              <Download className="mr-2 h-4 w-4" />
              Export Unconfirmed
            </Button>
          </div>

          {/* Checks Table */}
          {checksLoading ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Loader2 className="h-8 w-8 mx-auto mb-2 animate-spin text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Loading checks...
                </p>
              </CardContent>
            </Card>
          ) : filteredChecks.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <CheckCircle className="h-12 w-12 mx-auto mb-2 text-green-600 opacity-50" />
                <p className="text-muted-foreground">
                  {checks.length === 0
                    ? "No issues found"
                    : "No checks match your current filters"}
                </p>
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardContent className="p-0">
                <div className="overflow-hidden">
                  <table className="w-full table-fixed">
                    <thead className="border-b bg-muted/50">
                      <tr>
                        <th className="w-12 p-3 text-left">
                          <Checkbox
                            checked={
                              selectedCheckIds.length ===
                                filteredChecks.length &&
                              filteredChecks.length > 0
                            }
                            onCheckedChange={handleSelectAll}
                          />
                        </th>
                        <th className="w-16 p-3 text-left text-sm font-medium">
                          #
                        </th>
                        <th className="w-32 p-3 text-left text-sm font-medium">
                          Category
                        </th>
                        <th className="w-[25%] p-3 text-left text-sm font-medium">
                          Source
                        </th>
                        <th className="w-[25%] p-3 text-left text-sm font-medium">
                          Target
                        </th>
                        <th className="w-[30%] p-3 text-left text-sm font-medium">
                          Description
                        </th>
                        <th className="w-20 p-3 text-left text-sm font-medium">
                          Status
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredChecks.map((check) => {
                        const isSelected = selectedCheckIds.includes(check.id);
                        return (
                          <tr
                            key={check.id}
                            className={`border-b hover:bg-muted/50 cursor-pointer ${
                              isSelected ? "bg-muted" : ""
                            }`}
                            onClick={(e) => {
                              // Don't open detail panel if clicking on checkbox or action button
                              if (
                                !(e.target as HTMLElement).closest("button") &&
                                !(e.target as HTMLElement).closest(
                                  '[role="checkbox"]'
                                )
                              ) {
                                handleRowClick(check);
                              }
                            }}
                          >
                            <td
                              className="p-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <Checkbox
                                checked={isSelected}
                                onCheckedChange={() =>
                                  handleCheckSelect(check.id)
                                }
                              />
                            </td>
                            <td className="p-3 text-sm text-muted-foreground">
                              {check.segmentOrder}
                            </td>
                            <td className="p-3">
                              <Badge
                                variant="outline"
                                className="whitespace-wrap"
                              >
                                {categoryLabels[
                                  check.checkCategory as CheckCategory
                                ] || check.checkCategory}
                              </Badge>
                            </td>
                            <td className="p-3 text-sm break-words">
                              {check.sourceText}
                            </td>
                            <td className="p-3 text-sm break-words">
                              {check.targetText}
                            </td>
                            <td className="p-3 text-sm text-muted-foreground break-words">
                              {check.description}
                            </td>
                            <td
                              className="p-3"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                onClick={() =>
                                  confirmMutation.mutate({
                                    checkId: check.id,
                                    isConfirmed: !check.isConfirmed,
                                  })
                                }
                                disabled={confirmMutation.isPending}
                                className="hover:opacity-70 transition-opacity cursor-pointer disabled:opacity-50"
                                title={
                                  check.isConfirmed
                                    ? "Click to unconfirm"
                                    : "Click to confirm"
                                }
                              >
                                {check.isConfirmed ? (
                                  <CheckCircle className="h-5 w-5 text-green-600" />
                                ) : (
                                  <XCircle className="h-5 w-5 text-yellow-600" />
                                )}
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </CardContent>
            </Card>
          )}
        </>
      )}

      {/* Modals */}
      <FileBasedCheckModal
        open={modalOpen}
        onOpenChange={setModalOpen}
        projectId={projectId}
      />

      {/* Check Detail Panel */}
      <FileBasedCheckDetailPanel
        isOpen={isDetailPanelOpen}
        onClose={() => {
          setIsDetailPanelOpen(false);
          setSelectedCheck(null);
        }}
        selectedCheck={selectedCheck}
        onCheckUpdate={() => {
          // Invalidate queries to refresh the data
          queryClient.invalidateQueries({
            queryKey: ["file-based-checks", selectedRunId],
          });
          queryClient.invalidateQueries({
            queryKey: ["file-based-check-stats", selectedRunId],
          });
        }}
      />
    </div>
  );
}
