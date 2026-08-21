import { useState, useMemo, useCallback, Fragment } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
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
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { FileBasedCheckModal } from "./FileBasedCheckModal";
import FileBasedCheckDetailPanel from "./FileBasedCheckDetailPanel";
import { CommentIndicator } from "../CommentIndicator";
import { groupChecks, type CheckGroup } from "./groupChecks";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import {
  fileBasedChecksApi,
  projectsApi,
  type FileBasedCheckRun,
  type FileBasedQACheck,
  type PaginatedFileBasedChecks,
  type CheckCategory,
} from "@/lib/api";
import * as XLSX from "xlsx";

interface FileBasedChecksTabProps {
  projectId: string;
}

const PAGE_SIZE = 100;

/**
 * Rows requested in one call when exporting. Must not exceed the server's
 * MAX_CHECKS_PAGE_SIZE, which silently clamps instead of erroring — asking for
 * more than the server allows produces a truncated report with no warning.
 */
const EXPORT_ROW_LIMIT = 5000;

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
  const [commentFilter, setCommentFilter] = useState<
    "all" | "with" | "without"
  >("all");
  // The same error recurring across many segments is the common case, so
  // grouping is the default view; the flat list stays one toggle away.
  const [groupSimilar, setGroupSimilar] = useState(true);
  const [page, setPage] = useState(1);
  const [selectedCheckIds, setSelectedCheckIds] = useState<string[]>([]);
  const [selectedCheck, setSelectedCheck] = useState<FileBasedQACheck | null>(
    null,
  );
  const [isDetailPanelOpen, setIsDetailPanelOpen] = useState(false);

  const checksQueryKey = useMemo(
    () => [
      "file-based-checks",
      selectedRunId,
      selectedCategory,
      selectedCheckType,
      selectedFileId,
      searchTerm,
      confirmationFilter,
      commentFilter,
      groupSimilar,
      page,
    ],
    [
      selectedRunId,
      selectedCategory,
      selectedCheckType,
      selectedFileId,
      searchTerm,
      confirmationFilter,
      commentFilter,
      groupSimilar,
      page,
    ],
  );

  const runChecksBaseKey = useMemo(
    () => ["file-based-checks", selectedRunId],
    [selectedRunId],
  );

  const resetPage = useCallback(() => setPage(1), []);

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

  const {
    data: checksPage,
    isLoading: checksLoading,
    isFetching: checksFetching,
  } = useQuery<PaginatedFileBasedChecks>({
    queryKey: checksQueryKey,
    queryFn: () =>
      fileBasedChecksApi.getChecksByRunId(selectedRunId, {
        category: selectedCategory || undefined,
        checkType: selectedCheckType || undefined,
        fileId: selectedFileId || undefined,
        search: searchTerm || undefined,
        isConfirmed:
          confirmationFilter === "confirmed"
            ? true
            : confirmationFilter === "unconfirmed"
              ? false
              : undefined,
        hasComments:
          commentFilter === "with"
            ? true
            : commentFilter === "without"
              ? false
              : undefined,
        grouped: groupSimilar,
        page,
        limit: PAGE_SIZE,
      }),
    enabled: !!selectedRunId,
  });

  // Memoised because `?? []` would otherwise hand back a fresh array on every
  // render, which would defeat the grouping memo below.
  const checks = useMemo(() => checksPage?.data ?? [], [checksPage?.data]);
  const totalItems = checksPage?.total ?? 0;
  const totalPages = checksPage?.totalPages ?? 1;

  const groups = useMemo(
    () => (groupSimilar ? groupChecks(checks, checkTypeLabels) : []),
    [checks, groupSimilar],
  );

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

  // Individual confirm mutation with optimistic update
  const confirmMutation = useMutation({
    mutationFn: ({
      checkId,
      isConfirmed,
    }: {
      checkId: string;
      isConfirmed: boolean;
    }) => fileBasedChecksApi.updateCheckConfirmation(checkId, isConfirmed),
    onMutate: async ({ checkId, isConfirmed }) => {
      await queryClient.cancelQueries({ queryKey: checksQueryKey });
      const previous =
        queryClient.getQueryData<PaginatedFileBasedChecks>(checksQueryKey);
      queryClient.setQueryData<PaginatedFileBasedChecks>(
        checksQueryKey,
        (old) => {
          if (!old) return old;
          return {
            ...old,
            data: old.data.map((c) =>
              c.id === checkId
                ? {
                    ...c,
                    isConfirmed,
                    status: isConfirmed ? "reviewed" : c.status,
                  }
                : c,
            ),
          };
        },
      );
      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(checksQueryKey, context.previous);
      }
      toast.error("Failed to update check");
    },
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: ["file-based-check-stats", selectedRunId],
      });
      queryClient.invalidateQueries({
        queryKey: ["file-based-check-runs", projectId],
      });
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
      // Invalidate all cached pages for this run
      queryClient.invalidateQueries({ queryKey: runChecksBaseKey });
      queryClient.invalidateQueries({
        queryKey: ["file-based-check-stats", selectedRunId],
      });
      queryClient.invalidateQueries({
        queryKey: ["file-based-check-runs", projectId],
      });
      setSelectedCheckIds([]);
    },
    onError: () => {
      toast.error("Failed to update checks");
    },
  });

  // Get available check types based on selected category
  const availableCheckTypes = useMemo(() => {
    if (selectedCategory) {
      return categoryCheckTypes[selectedCategory] || [];
    }
    return Object.keys(checkTypeLabels);
  }, [selectedCategory]);

  const selectedRun = checkRuns.find((r) => r.id === selectedRunId);

  const handleCategoryChange = (value: string) => {
    const newCategory = value === "all" ? "" : (value as CheckCategory);
    setSelectedCategory(newCategory);
    if (newCategory && selectedCheckType) {
      const validCheckTypes = categoryCheckTypes[newCategory] || [];
      if (!validCheckTypes.includes(selectedCheckType)) {
        setSelectedCheckType("");
      }
    }
    resetPage();
  };

  const handleSelectAll = () => {
    if (selectedCheckIds.length === checks.length) {
      setSelectedCheckIds([]);
    } else {
      setSelectedCheckIds(checks.map((c) => c.id));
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

  /** Select or clear every member of a group in one action. */
  const handleGroupSelect = (group: CheckGroup, selected: boolean) => {
    const ids = group.checks.map((c) => c.id);
    setSelectedCheckIds((prev) =>
      selected
        ? [...prev, ...ids.filter((id) => !prev.includes(id))]
        : prev.filter((id) => !ids.includes(id)),
    );
  };

  /**
   * One check as a table row, shared by the grouped and flat views so the two
   * cannot drift apart.
   *
   * `hideDescription` blanks the Description cell for rows sitting under a
   * group header, which already states it.
   */
  const renderCheckRow = (check: FileBasedQACheck, hideDescription: boolean) => {
    const isSelected = selectedCheckIds.includes(check.id);
    return (
      <tr
        key={check.id}
        className={`border-b hover:bg-muted/50 cursor-pointer ${
          isSelected ? "bg-muted" : ""
        }`}
        onClick={(e) => {
          if (
            !(e.target as HTMLElement).closest("button") &&
            !(e.target as HTMLElement).closest('[role="checkbox"]')
          ) {
            handleRowClick(check);
          }
        }}
      >
        <td className="p-3" onClick={(e) => e.stopPropagation()}>
          <Checkbox
            checked={isSelected}
            onCheckedChange={() => handleCheckSelect(check.id)}
          />
        </td>
        <td className="p-3 text-sm text-muted-foreground">
          <CommentIndicator
            count={check.file_based_check_comments?.length ?? 0}
          />
          {check.segmentOrder}
        </td>
        <td className="p-3 text-sm break-words">
          {check.files?.fileName || "-"}
        </td>
        <td className="p-3">
          <Badge variant="outline" className="whitespace-wrap">
            {categoryLabels[check.checkCategory as CheckCategory] ||
              check.checkCategory}
          </Badge>
        </td>
        <td className="p-3 text-sm break-words">{check.sourceText}</td>
        <td className="p-3 text-sm break-words">{check.targetText}</td>
        <td className="p-3 text-sm text-muted-foreground break-words">
          {hideDescription ? "" : check.description}
        </td>
        <td className="p-3" onClick={(e) => e.stopPropagation()}>
          <button
            onClick={() =>
              confirmMutation.mutate({
                checkId: check.id,
                isConfirmed: !check.isConfirmed,
              })
            }
            disabled={confirmMutation.isPending}
            className="hover:opacity-70 transition-opacity cursor-pointer disabled:opacity-50"
            title={check.isConfirmed ? "Click to unconfirm" : "Click to confirm"}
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
  };

  /** Shaded heading naming the error once, above its affected segments. */
  const renderGroupHeader = (group: CheckGroup) => {
    const allSelected = group.checks.every((c) =>
      selectedCheckIds.includes(c.id),
    );
    return (
      <tr key={`${group.key}-header`} className="border-b bg-muted/60">
        <td className="p-3">
          <Checkbox
            checked={allSelected}
            onCheckedChange={(checked) =>
              handleGroupSelect(group, checked as boolean)
            }
            aria-label={`Select all segments for ${group.label}`}
          />
        </td>
        <td colSpan={7} className="p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold break-words">
              {group.label}
            </span>
            <Badge variant="secondary" className="whitespace-nowrap">
              {group.checks.length} segments
            </Badge>
          </div>
        </td>
      </tr>
    );
  };

  const handleExportToExcel = async () => {
    // Fetch ALL unconfirmed checks across all pages for export
    let projectName = "project";
    try {
      const project = await projectsApi.getOne(projectId);
      // Allow Unicode word characters (Korean, CJK, Arabic, etc.) so
      // non-Latin project names survive in the downloaded filename. Only
      // strip OS-reserved separators that would corrupt the filename.
      projectName = (project.title || "project").replace(/[\\/:*?"<>|]/g, "_");
    } catch {
      // ignore
    }

    const allUnconfirmed = await fileBasedChecksApi.getChecksByRunId(
      selectedRunId,
      {
        category: selectedCategory || undefined,
        checkType: selectedCheckType || undefined,
        fileId: selectedFileId || undefined,
        isConfirmed: false,
        grouped: true,
        limit: EXPORT_ROW_LIMIT,
      },
    );

    if (allUnconfirmed.data.length === 0) {
      toast.info("No unconfirmed checks to export");
      return;
    }

    const commentsFor = (check: FileBasedQACheck) =>
      check.file_based_check_comments?.length
        ? check.file_based_check_comments
            .map((comment, idx) => `[${idx + 1}] ${comment.content}`)
            .join(" | ")
        : "";

    // One block per distinct error: a merged heading naming it once, then a
    // row per affected segment. Built as an array of arrays rather than
    // json_to_sheet because the heading rows do not share the member rows'
    // column layout.
    const HEADERS = [
      "Segment Number",
      "Source",
      "Translation",
      "File Name",
      "Comments",
    ];
    const rows: (string | number)[][] = [HEADERS];
    const merges: XLSX.Range[] = [];

    for (const group of groupChecks(allUnconfirmed.data, checkTypeLabels)) {
      const category =
        categoryLabels[group.checks[0].checkCategory as CheckCategory] ||
        group.checks[0].checkCategory;
      const segmentCount = group.checks.length;

      merges.push({
        s: { r: rows.length, c: 0 },
        e: { r: rows.length, c: HEADERS.length - 1 },
      });
      rows.push([
        `${category} — ${group.label} · ${segmentCount} segment${
          segmentCount === 1 ? "" : "s"
        }`,
      ]);

      for (const check of group.checks) {
        rows.push([
          check.segmentOrder,
          check.sourceText,
          check.targetText,
          check.files?.fileName || "Unknown",
          commentsFor(check),
        ]);
      }
    }

    const worksheet = XLSX.utils.aoa_to_sheet(rows);
    worksheet["!merges"] = merges;

    worksheet["!cols"] = [
      { wch: 16 },
      { wch: 45 },
      { wch: 45 },
      { wch: 30 },
      { wch: 30 },
    ];

    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "Rule Based QA");

    const date = new Date().toISOString().split("T")[0];
    const runName =
      selectedRun?.runName?.replace(/[\\/:*?"<>|]/g, "_") || "export";
    const filename = `Rule-QA-${projectName}-${runName}-${date}.xlsx`;

    XLSX.writeFile(workbook, filename);
    toast.success(`Exported ${allUnconfirmed.data.length} unconfirmed checks`);
  };

  const startItem = totalItems === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const endItem = Math.min(page * PAGE_SIZE, totalItems);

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
          <Select
            value={selectedRunId}
            onValueChange={(v) => {
              setSelectedRunId(v);
              setPage(1);
              setSelectedCheckIds([]);
            }}
          >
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
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  resetPage();
                }}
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
              onValueChange={(v) => {
                setSelectedCheckType(v === "all" ? "" : v);
                resetPage();
              }}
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
              onValueChange={(v) => {
                setConfirmationFilter(v as "all" | "confirmed" | "unconfirmed");
                resetPage();
              }}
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

            <Select
              value={commentFilter}
              onValueChange={(v) => {
                setCommentFilter(v as "all" | "with" | "without");
                resetPage();
              }}
            >
              <SelectTrigger className="w-full sm:w-[180px]">
                <SelectValue placeholder="All Comments" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Comments</SelectItem>
                <SelectItem value="with">With comments</SelectItem>
                <SelectItem value="without">Without comments</SelectItem>
              </SelectContent>
            </Select>

            {stats && stats.byFile.length > 1 && (
              <Select
                value={selectedFileId || "all"}
                onValueChange={(v) => {
                  setSelectedFileId(v === "all" ? "" : v);
                  resetPage();
                }}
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
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-4">
              <Button size="sm" variant="outline" onClick={handleSelectAll}>
                {selectedCheckIds.length === checks.length && checks.length > 0
                  ? "Deselect All"
                  : "Select All"}
              </Button>

              <div className="flex items-center gap-2">
                <Switch
                  id="group-similar"
                  checked={groupSimilar}
                  onCheckedChange={(checked) => {
                    setGroupSimilar(checked);
                    resetPage();
                  }}
                />
                <Label
                  htmlFor="group-similar"
                  className="cursor-pointer text-sm font-normal"
                >
                  Group similar issues
                </Label>
              </div>
            </div>

            <Button size="sm" variant="outline" onClick={handleExportToExcel}>
              <Download className="mr-2 h-4 w-4" />
              Export Unconfirmed
            </Button>
          </div>

          {/* Checks Table */}
          {checksLoading || checksFetching ? (
            <Card>
              <CardContent className="py-12 text-center">
                <Loader2 className="h-8 w-8 mx-auto mb-2 animate-spin text-muted-foreground" />
                <p className="text-sm text-muted-foreground">
                  Loading checks...
                </p>
              </CardContent>
            </Card>
          ) : checks.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center">
                <CheckCircle className="h-12 w-12 mx-auto mb-2 text-green-600 opacity-50" />
                <p className="text-muted-foreground">
                  {totalItems === 0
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
                              selectedCheckIds.length === checks.length &&
                              checks.length > 0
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
                      {groupSimilar
                        ? groups.map((group) =>
                            group.checks.length === 1 ? (
                              // A one-off error gains nothing from a heading.
                              renderCheckRow(group.checks[0], false)
                            ) : (
                              <Fragment key={group.key}>
                                {renderGroupHeader(group)}
                                {group.checks.map((check) =>
                                  // The description is stated once on the
                                  // header; repeating it per row is the exact
                                  // duplication this view removes.
                                  renderCheckRow(check, true),
                                )}
                              </Fragment>
                            ),
                          )
                        : checks.map((check) => renderCheckRow(check, false))}
                    </tbody>
                  </table>
                </div>

                {/* Pagination Controls */}
                {totalPages > 1 && (
                  <div className="flex items-center justify-between px-4 py-3 border-t">
                    <span className="text-sm text-muted-foreground">
                      Showing {startItem}–{endItem} of {totalItems}
                    </span>
                    <div className="flex items-center gap-2">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        disabled={page === 1 || checksLoading || checksFetching}
                      >
                        <ChevronLeft className="h-4 w-4" />
                        Previous
                      </Button>
                      <span className="text-sm text-muted-foreground">
                        Page {page} of {totalPages}
                      </span>
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          setPage((p) => Math.min(totalPages, p + 1))
                        }
                        disabled={
                          page === totalPages || checksLoading || checksFetching
                        }
                      >
                        Next
                        <ChevronRight className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                )}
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
          queryClient.invalidateQueries({ queryKey: runChecksBaseKey });
          queryClient.invalidateQueries({
            queryKey: ["file-based-check-stats", selectedRunId],
          });
        }}
      />
    </div>
  );
}
