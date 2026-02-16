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
  projectsApi,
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
  PUNCTUATION: "Punctuation",
  CONSISTENCY: "Consistency",
  FORMATTING: "Formatting",
  TERMINOLOGY: "Terminology",
  TRANSLATION_MEMORY: "Translation Consistency",
  OTHER: "Other",
};

const checkTypeLabels: Record<string, string> = {
  // TAGS category
  tag_count_mismatch: "Tag Count Mismatch",
  tag_type_mismatch: "Tag Type Mismatch",
  unclosed_tags: "Unclosed Tags",
  tag_order_mismatch: "Tag Order Mismatch",
  // DATES_NUMBERS category
  number_count_mismatch: "Number Count Mismatch",
  number_value_mismatch: "Number Values Inconsistent",
  date_count_mismatch: "Date Count Mismatch",
  alphanumeric_mismatch: "Alphanumeric Count Mismatch",
  alphanumeric_value_mismatch: "Alphanumeric Values Inconsistent",
  // PUNCTUATION category
  unmatched_brackets_quotes: "Bracket Mismatch",
  different_ending_punctuation: "Different Ending Punctuation",
  missing_ending_punctuation: "Missing Ending Punctuation",
  space_before_punctuation: "Space Before Punctuation",
  capitalization_mismatch: "Capitalization Mismatch",
  duplicate_punctuation: "Duplicate Punctuation",
  // FORMATTING category
  excessive_line_breaks: "Excessive Line Breaks",
  tab_character_found: "Tab Character Found",
  non_breaking_space: "Non-Breaking Space",
  double_space: "Double Space",
  leading_space: "Leading Space",
  trailing_space: "Trailing Space",
  consecutive_dashes: "Consecutive Dashes",
  // CONSISTENCY category
  inconsistency_in_target: "Target Inconsistency",
  inconsistency_in_source: "Source Inconsistency",
  source_equals_target: "Identical Source and Target",
  email_mismatch: "Email Count Mismatch",
  email_value_mismatch: "Email Value Mismatch",
  // TRANSLATION_MEMORY category
  translation_memory_inconsistency: "Inconsistent Translation",
  // TERMINOLOGY category
  terminology_mismatch: "Terminology Missing",
  // OTHER category
  url_count_mismatch: "URL Count Mismatch",
  url_value_mismatch: "URL Value Mismatch",
};

// Map categories to their check types (must match backend check-metadata.ts exactly)
const categoryCheckTypes: Record<string, string[]> = {
  TAGS: [
    "tag_count_mismatch",
    "tag_type_mismatch",
    "unclosed_tags",
    "tag_order_mismatch",
  ],
  DATES_NUMBERS: [
    "number_count_mismatch",
    "number_value_mismatch",
    "date_count_mismatch",
    "alphanumeric_mismatch",
    "alphanumeric_value_mismatch",
  ],
  PUNCTUATION: [
    "unmatched_brackets_quotes",
    "different_ending_punctuation",
    "missing_ending_punctuation",
    "space_before_punctuation",
    "capitalization_mismatch",
    "duplicate_punctuation",
  ],
  FORMATTING: [
    "excessive_line_breaks",
    "tab_character_found",
    "non_breaking_space",
    "double_space",
    "leading_space",
    "trailing_space",
    "consecutive_dashes",
  ],
  CONSISTENCY: [
    "inconsistency_in_target",
    "inconsistency_in_source",
    "source_equals_target",
    "email_mismatch",
    "email_value_mismatch",
  ],
  TRANSLATION_MEMORY: ["translation_memory_inconsistency"],
  TERMINOLOGY: ["terminology_mismatch"],
  OTHER: ["url_count_mismatch", "url_value_mismatch"],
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
    "",
  );
  const [selectedCheckType, setSelectedCheckType] = useState<string>("");
  const [selectedFileId, setSelectedFileId] = useState<string>("");
  const [searchTerm, setSearchTerm] = useState("");
  const [confirmationFilter, setConfirmationFilter] = useState<
    "all" | "confirmed" | "unconfirmed"
  >("all");
  const [selectedCheckIds, setSelectedCheckIds] = useState<string[]>([]);
  const [selectedCheck, setSelectedCheck] = useState<FileBasedQACheck | null>(
    null,
  );
  const [isDetailPanelOpen, setIsDetailPanelOpen] = useState(false);

  // Fetch check runs for this project
  const { data: checkRuns = [], isLoading: runsLoading } = useQuery({
    queryKey: ["file-based-check-runs", projectId],
    queryFn: () => fileBasedChecksApi.getCheckRunsByProject(projectId),
    refetchInterval: (query) => {
      const runs = query.state.data as FileBasedCheckRun[] | undefined;
      const hasProcessing = runs?.some(
        (r) => r.status === "processing" || r.status === "pending",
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
      selectedCheckType,
      selectedFileId,
    ],
    queryFn: () =>
      fileBasedChecksApi.getChecksByRunId(selectedRunId, {
        category: selectedCategory || undefined,
        checkType: selectedCheckType || undefined,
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
        isConfirmed,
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

  // Filter and sort checks
  const filteredChecks = useMemo(() => {
    let result = checks;

    if (searchTerm) {
      const term = searchTerm.toLowerCase();
      result = result.filter(
        (check) =>
          check.description.toLowerCase().includes(term) ||
          check.sourceText.toLowerCase().includes(term) ||
          check.targetText.toLowerCase().includes(term),
      );
    }

    // Filter by confirmation status
    if (confirmationFilter === "confirmed") {
      result = result.filter((check) => check.isConfirmed);
    } else if (confirmationFilter === "unconfirmed") {
      result = result.filter((check) => !check.isConfirmed);
    }

    // Sort by file name, then by segment order
    result = [...result].sort((a, b) => {
      const fileA = a.files?.fileName || "";
      const fileB = b.files?.fileName || "";
      const fileCompare = fileA.localeCompare(fileB);
      if (fileCompare !== 0) return fileCompare;
      return (a.segmentOrder || 0) - (b.segmentOrder || 0);
    });

    return result;
  }, [checks, searchTerm, confirmationFilter]);

  // Get available check types based on selected category
  const availableCheckTypes = useMemo(() => {
    if (selectedCategory) {
      // If category is selected, show only check types for that category
      return categoryCheckTypes[selectedCategory] || [];
    }
    // If no category selected, show all check types
    return Object.keys(checkTypeLabels);
  }, [selectedCategory]);

  const selectedRun = checkRuns.find((r) => r.id === selectedRunId);

  // Reset check type when category changes
  const handleCategoryChange = (value: string) => {
    const newCategory = value === "all" ? "" : (value as CheckCategory);
    setSelectedCategory(newCategory);
    // Reset check type if it's not valid for the new category
    if (newCategory && selectedCheckType) {
      const validCheckTypes = categoryCheckTypes[newCategory] || [];
      if (!validCheckTypes.includes(selectedCheckType)) {
        setSelectedCheckType("");
      }
    }
  };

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
        : [...prev, checkId],
    );
  };

  const handleRowClick = (check: FileBasedQACheck) => {
    setSelectedCheck(check);
    setIsDetailPanelOpen(true);
  };

  const handleExportToExcel = async () => {
    const unconfirmedChecks = filteredChecks.filter((c) => !c.isConfirmed);

    if (unconfirmedChecks.length === 0) {
      toast.info("No unconfirmed checks to export");
      return;
    }

    // Get project details for filename
    let projectName = "project";
    try {
      const project = await projectsApi.getOne(projectId);
      projectName = project.title.replace(/[^a-zA-Z0-9_-]/g, "_");
    } catch (error) {
      console.error("Failed to fetch project details:", error);
    }

    // Sort by file name
    const sortedChecks = [...unconfirmedChecks].sort((a, b) => {
      const fileA = a.files?.fileName || "";
      const fileB = b.files?.fileName || "";
      return fileA.localeCompare(fileB);
    });

    const exportData = sortedChecks.map((check) => {
      // Format comments
      let commentsText = "";
      if (
        check.file_based_check_comments &&
        check.file_based_check_comments.length > 0
      ) {
        commentsText = check.file_based_check_comments
          .map((comment, idx) => `[${idx + 1}] ${comment.content}`)
          .join(" | ");
      }

      return {
        "Segment Number": check.segmentOrder,
        Source: check.sourceText,
        Translation: check.targetText,
        Category:
          categoryLabels[check.checkCategory as CheckCategory] ||
          check.checkCategory,
        Description: check.description,
        "Segment Comments": commentsText || "No comments",
        "File Name": check.files?.fileName || "Unknown",
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(exportData);
    // Set column widths
    worksheet["!cols"] = [
      { wch: 12 }, // Segment Number
      { wch: 35 }, // Source
      { wch: 35 }, // Translation
      { wch: 18 }, // Category
      { wch: 50 }, // Description
      { wch: 30 }, // Segment Comments
      { wch: 30 }, // File Name
    ];

    // Apply text wrapping to all cells
    const range = XLSX.utils.decode_range(worksheet["!ref"] || "A1");
    for (let R = range.s.r; R <= range.e.r; ++R) {
      for (let C = range.s.c; C <= range.e.c; ++C) {
        const cellAddress = XLSX.utils.encode_cell({ r: R, c: C });
        if (!worksheet[cellAddress]) continue;
        if (!worksheet[cellAddress].s) worksheet[cellAddress].s = {};
        worksheet[cellAddress].s.alignment = {
          wrapText: true,
          vertical: "top",
        };
      }
    }
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Rule Based QA");

    const date = new Date().toISOString().split("T")[0];
    const runName =
      selectedRun?.runName?.replace(/[^a-zA-Z0-9_-]/g, "_") || "export";
    const filename = `Rule-QA-${projectName}-${runName}-${date}.xlsx`;

    XLSX.writeFile(workbook, filename);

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
          <div className="flex flex-col sm:flex-row gap-3 flex-wrap">
            <div className="relative flex-1 min-w-[200px]">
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
              onValueChange={handleCategoryChange}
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

            <Select
              value={selectedCheckType || "all"}
              onValueChange={(v) => setSelectedCheckType(v === "all" ? "" : v)}
              disabled={!selectedCategory}
            >
              <SelectTrigger className="w-full sm:w-[200px]">
                <SelectValue
                  placeholder={
                    selectedCategory
                      ? "All Check Types"
                      : "Select category first"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Check Types</SelectItem>
                {availableCheckTypes.map((checkType) => (
                  <SelectItem key={checkType} value={checkType}>
                    {checkTypeLabels[checkType] || checkType}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Select
              value={confirmationFilter}
              onValueChange={(v) =>
                setConfirmationFilter(v as "all" | "confirmed" | "unconfirmed")
              }
            >
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="All Checks" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Checks</SelectItem>
                <SelectItem value="confirmed">Confirmed</SelectItem>
                <SelectItem value="unconfirmed">Unconfirmed</SelectItem>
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
                        <th className="w-[15%] p-3 text-left text-sm font-medium">
                          File
                        </th>
                        <th className="w-36 p-3 text-left text-sm font-medium">
                          Category
                        </th>
                        <th className="w-[20%] p-3 text-left text-sm font-medium">
                          Source
                        </th>
                        <th className="w-[20%] p-3 text-left text-sm font-medium">
                          Target
                        </th>
                        <th className="w-[25%] p-3 text-left text-sm font-medium">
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
                                  '[role="checkbox"]',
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
                            <td className="p-3 text-sm break-words">
                              {check.files?.fileName || "-"}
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
