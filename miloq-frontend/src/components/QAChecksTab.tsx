import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { FixedSizeList as List } from "react-window";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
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
  XCircle,
  Loader2,
  Download,
  Play,
  Search,
} from "lucide-react";
import * as XLSX from "xlsx";
import {
  qaChecksApi,
  CheckCategory,
  QAAnalysisWithFiles,
  QACheck,
  CheckComment,
} from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import CheckDetailPanel from "./checks/CheckDetailPanel";
import { CheckCategorySelectionModal } from "./checks/CheckCategorySelectionModal";

interface QAChecksTabProps {
  availableQAAnalyses: QAAnalysisWithFiles[];
  selectedQAAnalysisId: string;
  onQAAnalysisChange: (id: string) => void;
}

// Track selected analyses for batch processing
interface BatchRunState {
  isRunning: boolean;
  selectedAnalyses: Set<string>;
}

const categoryLabels: Record<CheckCategory, string> = {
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

// User-friendly labels for specific check types
const checkTypeLabels: Record<string, string> = {
  // Translation Memory checks
  translation_memory_exact_inconsistency: "Translation Memory - Exact Match",
  translation_memory_partial_inconsistency:
    "Translation Memory - Substring Match",
  translation_memory_ngram_inconsistency:
    "Translation Memory - Phrase Consistency",

  // Consistency checks
  inconsistency_in_target: "Same Source, Different Targets",
  inconsistency_in_source: "Same Target, Different Sources",
  source_equals_target: "Source Equals Target",
  email_mismatch: "Email Address Mismatch",
  email_value_mismatch: "Email Value Mismatch",

  // Terminology checks
  terminology_mismatch: "Terminology Missing",
  terminology_case_mismatch: "Terminology Case Mismatch",
};

type FilterType = "all" | "confirmed" | "pending";

export function QAChecksTab({
  availableQAAnalyses,
  selectedQAAnalysisId,
  onQAAnalysisChange,
}: QAChecksTabProps) {
  const { toast } = useToast();
  const queryClient = useQueryClient();

  // State management
  const [selectedCategory, setSelectedCategory] = useState<
    CheckCategory | "all"
  >("all");
  const [selectedCheckType, setSelectedCheckType] = useState<string>("all");
  const [filterType, setFilterType] = useState<FilterType>("all");
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedCheckIds, setSelectedCheckIds] = useState<Set<string>>(
    new Set()
  );
  const [confirmingCheckId, setConfirmingCheckId] = useState<string | null>(
    null
  );
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);
  const [selectedCheck, setSelectedCheck] = useState<QACheck | null>(null);
  const [isDetailPanelOpen, setIsDetailPanelOpen] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [batchRunState, setBatchRunState] = useState<BatchRunState>({
    isRunning: false,
    selectedAnalyses: new Set(),
  });
  const [showBatchRunUI, setShowBatchRunUI] = useState(false);

  // Fetch checks
  const {
    data: checks = [],
    isLoading: checksLoading,
    error: checksError,
  } = useQuery({
    queryKey: ["qa-checks", selectedQAAnalysisId, selectedCategory],
    queryFn: () => {
      if (!selectedQAAnalysisId) return Promise.resolve([]);
      return qaChecksApi.getChecks(selectedQAAnalysisId, {
        category: selectedCategory !== "all" ? selectedCategory : undefined,
      });
    },
    enabled: !!selectedQAAnalysisId,
  });

  // Fetch stats
  const { data: stats } = useQuery({
    queryKey: ["qa-check-stats", selectedQAAnalysisId],
    queryFn: () => {
      if (!selectedQAAnalysisId) return Promise.resolve(null);
      return qaChecksApi.getCheckStats(selectedQAAnalysisId);
    },
    enabled: !!selectedQAAnalysisId,
  });

  // Get unique check types for filter
  const uniqueCheckTypes = useMemo(() => {
    const types = new Set(checks.map((check) => check.checkType));
    return Array.from(types).sort();
  }, [checks]);

  // Helper function to format check type labels
  const formatCheckTypeLabel = (checkType: string) => {
    // Return custom label if available
    if (checkTypeLabels[checkType]) {
      return checkTypeLabels[checkType];
    }

    // Otherwise, auto-format from snake_case
    return checkType
      .split("_")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ");
  };

  // Filter and search checks
  const filteredChecks = useMemo(() => {
    let result = checks;

    // Apply filter by check type
    if (selectedCheckType !== "all") {
      result = result.filter((check) => check.checkType === selectedCheckType);
    }

    // Apply filter by confirmation status
    if (filterType !== "all") {
      result = result.filter((check) => {
        switch (filterType) {
          case "confirmed":
            return check.isConfirmed;
          case "pending":
            return !check.isConfirmed;
          default:
            return true;
        }
      });
    }

    // Apply search
    if (searchTerm) {
      const lowerSearch = searchTerm.toLowerCase();
      result = result.filter(
        (check) =>
          check.sourceText.toLowerCase().includes(lowerSearch) ||
          check.targetText.toLowerCase().includes(lowerSearch) ||
          check.description.toLowerCase().includes(lowerSearch) ||
          check.segmentOrder.toString().includes(lowerSearch)
      );
    }

    return result;
  }, [checks, selectedCheckType, filterType, searchTerm]);

  // Run checks mutation - now accepts selected check types
  const runChecksMutation = useMutation({
    mutationFn: ({
      qaAnalysisId,
      categories,
      checkTypes,
    }: {
      qaAnalysisId: string;
      categories?: string[];
      checkTypes?: string[];
    }) => qaChecksApi.rerunChecks(qaAnalysisId, categories, checkTypes),
    onSuccess: () => {
      toast({
        title: "Success",
        description: "QA checks completed successfully",
      });
      setIsCategoryModalOpen(false); // Close modal on success
      queryClient.invalidateQueries({
        queryKey: ["qa-checks", selectedQAAnalysisId],
      });
      queryClient.invalidateQueries({
        queryKey: ["qa-check-stats", selectedQAAnalysisId],
      });
    },
    onError: (
      error: Error & { response?: { data?: { message?: string } } }
    ) => {
      const errorMessage =
        error?.response?.data?.message ||
        error?.message ||
        "Failed to run checks";

      if (errorMessage.includes("already performed")) {
        toast({
          title: "Info",
          description: "Checks have already been performed for this analysis",
          variant: "default",
        });
      } else {
        toast({
          title: "Error",
          description: errorMessage,
          variant: "destructive",
        });
      }
      setIsCategoryModalOpen(false); // Close modal on error
    },
  });

  const handleRunChecksWithCategories = (checkTypes: string[]) => {
    runChecksMutation.mutate({
      qaAnalysisId: selectedQAAnalysisId,
      checkTypes,
    });
  };

  // Handle batch run of checks for multiple analyses
  const handleBatchRunChecks = async (checkTypes: string[]) => {
    if (batchRunState.selectedAnalyses.size === 0) {
      toast({
        title: "Error",
        description: "Please select at least one analysis",
        variant: "destructive",
      });
      return;
    }

    setBatchRunState((prev) => ({ ...prev, isRunning: true }));
    let successCount = 0;
    let failureCount = 0;
    let alreadyPerformedCount = 0;

    try {
      // Run checks for each selected analysis
      for (const analysisId of Array.from(batchRunState.selectedAnalyses)) {
        try {
          await qaChecksApi.rerunChecks(analysisId, undefined, checkTypes);
          successCount++;
        } catch (error) {
          const errorMessage =
            (error as Error & { response?: { data?: { message?: string } } })
              ?.response?.data?.message ||
            (error as Error)?.message ||
            "";
          if (errorMessage.includes("already performed")) {
            alreadyPerformedCount++;
          } else {
            failureCount++;
          }
        }
      }

      // Show appropriate toast based on results
      if (
        successCount > 0 &&
        failureCount === 0 &&
        alreadyPerformedCount === 0
      ) {
        toast({
          title: "Success",
          description: `Checks completed successfully for ${successCount} ${successCount === 1 ? "analysis" : "analyses"}`,
        });
      } else if (
        successCount > 0 &&
        (failureCount > 0 || alreadyPerformedCount > 0)
      ) {
        const messages = [];
        if (successCount > 0) messages.push(`${successCount} succeeded`);
        if (alreadyPerformedCount > 0)
          messages.push(`${alreadyPerformedCount} already performed`);
        if (failureCount > 0) messages.push(`${failureCount} failed`);

        toast({
          title: "Partial Success",
          description: messages.join(", "),
          variant: "default",
        });
      } else if (alreadyPerformedCount > 0 && failureCount === 0) {
        toast({
          title: "Info",
          description: `Checks have already been performed for ${alreadyPerformedCount} ${alreadyPerformedCount === 1 ? "analysis" : "analyses"}`,
          variant: "default",
        });
      } else {
        toast({
          title: "Error",
          description: "Failed to run checks",
          variant: "destructive",
        });
      }

      // Refresh data
      queryClient.invalidateQueries({
        queryKey: ["qa-checks"],
      });
      queryClient.invalidateQueries({
        queryKey: ["qa-check-stats"],
      });

      // Close modal and reset selection
      setIsCategoryModalOpen(false);
      if (successCount > 0) {
        setBatchRunState({ isRunning: false, selectedAnalyses: new Set() });
        setShowBatchRunUI(false);
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to run checks",
        variant: "destructive",
      });
    } finally {
      setBatchRunState((prev) => ({ ...prev, isRunning: false }));
    }
  };

  // Handle analysis selection toggle for batch run
  const handleAnalysisToggle = (analysisId: string, checked: boolean) => {
    setBatchRunState((prev) => {
      const newSet = new Set(prev.selectedAnalyses);
      if (checked) {
        newSet.add(analysisId);
      } else {
        newSet.delete(analysisId);
      }
      return { ...prev, selectedAnalyses: newSet };
    });
  };

  // Handle select all analyses
  const handleSelectAllAnalyses = (checked: boolean) => {
    if (checked) {
      const allIds = availableQAAnalyses
        .filter((a) => !a.checksPerformed)
        .map((a) => a.id);
      setBatchRunState((prev) => ({
        ...prev,
        selectedAnalyses: new Set(allIds),
      }));
    } else {
      setBatchRunState((prev) => ({
        ...prev,
        selectedAnalyses: new Set(),
      }));
    }
  };

  // Handle individual check confirmation
  const handleCheckConfirmation = async (
    check: QACheck,
    isConfirmed: boolean
  ) => {
    setConfirmingCheckId(check.id);
    try {
      await qaChecksApi.updateCheckConfirmation(check.id, isConfirmed);

      toast({
        title: isConfirmed ? "Check confirmed" : "Check unconfirmed",
      });

      queryClient.invalidateQueries({
        queryKey: ["qa-checks", selectedQAAnalysisId],
      });
      queryClient.invalidateQueries({
        queryKey: ["qa-check-stats", selectedQAAnalysisId],
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update check confirmation",
        variant: "destructive",
      });
    } finally {
      setConfirmingCheckId(null);
    }
  };

  // Handle bulk confirmation
  const handleBulkConfirmation = async (isConfirmed: boolean) => {
    if (selectedCheckIds.size === 0) return;

    setIsBulkUpdating(true);
    try {
      await qaChecksApi.bulkUpdateCheckConfirmation(
        Array.from(selectedCheckIds),
        isConfirmed
      );

      toast({
        title: "Success",
        description: `${selectedCheckIds.size} check(s) ${
          isConfirmed ? "confirmed" : "unconfirmed"
        }`,
      });

      setSelectedCheckIds(new Set());
      queryClient.invalidateQueries({
        queryKey: ["qa-checks", selectedQAAnalysisId],
      });
      queryClient.invalidateQueries({
        queryKey: ["qa-check-stats", selectedQAAnalysisId],
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to update checks",
        variant: "destructive",
      });
    } finally {
      setIsBulkUpdating(false);
    }
  };

  // Handle row click to open detail panel
  const handleRowClick = (check: QACheck) => {
    setSelectedCheck(check);
    setIsDetailPanelOpen(true);
  };

  // Handle select all
  const handleSelectAll = (checked: boolean) => {
    if (checked) {
      setSelectedCheckIds(new Set(filteredChecks.map((c) => c.id)));
    } else {
      setSelectedCheckIds(new Set());
    }
  };

  // Handle individual row selection
  const handleRowSelect = (checkId: string, checked: boolean) => {
    const newSet = new Set(selectedCheckIds);
    if (checked) {
      newSet.add(checkId);
    } else {
      newSet.delete(checkId);
    }
    setSelectedCheckIds(newSet);
  };

  // Handle Excel export
  const handleExportExcel = () => {
    if (!checks || checks.length === 0 || isExporting) return;

    setIsExporting(true);
    try {
      // Filter to only include unconfirmed checks
      const unconfirmedChecks = checks.filter((check) => !check.isConfirmed);

      if (unconfirmedChecks.length === 0) {
        toast({
          title: "Info",
          description: "No unconfirmed checks to export",
        });
        setIsExporting(false);
        return;
      }

      const headers = [
        "#",
        "Category",
        "Description",
        "Segment",
        "Source Text",
        "Target Text",
        "Expected Value",
        "Confirmed",
        "Comments",
      ];

      const rows = unconfirmedChecks.map((check, index) => [
        index + 1,
        categoryLabels[check.checkCategory],
        check.description,
        check.segmentOrder,
        check.sourceText,
        check.targetText,
        check.expectedValue || "",
        check.isConfirmed ? "Yes" : "No",
        check.comments && check.comments.length > 0
          ? check.comments.map((c: CheckComment) => c.content).join(" | ")
          : "",
      ]);

      // Create worksheet from data
      const wsData = [headers, ...rows];
      const ws = XLSX.utils.aoa_to_sheet(wsData);

      // Set column widths for better readability
      ws["!cols"] = [
        { wch: 5 }, // #
        { wch: 15 }, // Category
        { wch: 50 }, // Description
        { wch: 10 }, // Segment
        { wch: 40 }, // Source Text
        { wch: 40 }, // Target Text
        { wch: 20 }, // Expected Value
        { wch: 12 }, // Confirmed
        { wch: 30 }, // Comments
      ];

      // Create workbook and add worksheet
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, "QA Checks");

      // Generate Excel file and trigger download
      XLSX.writeFile(wb, `qa-checks-unconfirmed-${selectedQAAnalysisId}.xlsx`);

      toast({
        title: "Success",
        description: `${unconfirmedChecks.length} unconfirmed check(s) exported to Excel successfully`,
      });
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to export checks",
        variant: "destructive",
      });
    } finally {
      setIsExporting(false);
    }
  };

  if (!selectedQAAnalysisId && availableQAAnalyses.length > 0) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground text-center">
            Please select a QA analysis to view checks
          </p>
        </CardContent>
      </Card>
    );
  }

  if (!selectedQAAnalysisId) {
    return (
      <Card>
        <CardContent className="pt-6">
          <p className="text-sm text-muted-foreground text-center">
            No QA analyses available
          </p>
        </CardContent>
      </Card>
    );
  }

  return (
    <>
      <div
        className="space-y-6"
        style={{ paddingBottom: isDetailPanelOpen ? "50vh" : "0" }}
      >
        {/* Header with QA Analysis Selector */}
        <div className="flex flex-col gap-4">
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
            <div className="flex-1 w-full sm:w-auto">
              <Label className="text-sm font-medium mb-2 block">
                {showBatchRunUI
                  ? "Select Analyses for Batch Run"
                  : "Select QA Analysis"}
              </Label>
              {!showBatchRunUI ? (
                <Select
                  value={selectedQAAnalysisId}
                  onValueChange={onQAAnalysisChange}
                >
                  <SelectTrigger className="w-full sm:w-[400px]">
                    <SelectValue placeholder="Select a QA analysis" />
                  </SelectTrigger>
                  <SelectContent>
                    {availableQAAnalyses.map((analysis) => (
                      <SelectItem key={analysis.id} value={analysis.id}>
                        {analysis.analysisName ||
                          `Analysis #${analysis.id.slice(0, 8)}`}{" "}
                        - {new Date(analysis.createdAt).toLocaleString()}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : null}
            </div>
            <Button
              variant="outline"
              size="sm"
              onClick={() => {
                setShowBatchRunUI(!showBatchRunUI);
                if (showBatchRunUI) {
                  // Reset selection when exiting batch mode
                  setBatchRunState({
                    isRunning: false,
                    selectedAnalyses: new Set(),
                  });
                }
              }}
            >
              {showBatchRunUI ? "Exit Batch Mode" : "Batch Run Checks"}
            </Button>
          </div>

          {/* Batch Run UI - Multi-select analyses */}
          {showBatchRunUI && (
            <Card>
              <CardHeader>
                <div className="flex justify-between items-center">
                  <CardTitle className="text-base">
                    Select Analyses ({batchRunState.selectedAnalyses.size}{" "}
                    selected)
                  </CardTitle>
                  <div className="flex gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleSelectAllAnalyses(true)}
                    >
                      Select All
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleSelectAllAnalyses(false)}
                    >
                      Clear All
                    </Button>
                    <Button
                      onClick={() => setIsCategoryModalOpen(true)}
                      disabled={
                        batchRunState.selectedAnalyses.size === 0 ||
                        batchRunState.isRunning
                      }
                      size="sm"
                    >
                      {batchRunState.isRunning ? (
                        <>
                          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                          Running Checks...
                        </>
                      ) : (
                        <>
                          <Play className="mr-2 h-4 w-4" />
                          Run Checks on Selected
                        </>
                      )}
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent>
                <div className="border rounded-md p-3 max-h-96 overflow-y-auto space-y-2">
                  {availableQAAnalyses.length === 0 ? (
                    <div className="text-sm text-muted-foreground p-4 text-center">
                      No QA analyses available
                    </div>
                  ) : (
                    availableQAAnalyses.map((analysis) => (
                      <div
                        key={analysis.id}
                        className="flex items-center space-x-3 p-2 hover:bg-gray-100 rounded-md transition-colors"
                      >
                        <Checkbox
                          id={`analysis-${analysis.id}`}
                          checked={batchRunState.selectedAnalyses.has(
                            analysis.id
                          )}
                          onCheckedChange={(checked) =>
                            handleAnalysisToggle(
                              analysis.id,
                              checked as boolean
                            )
                          }
                          disabled={analysis.checksPerformed}
                        />
                        <Label
                          htmlFor={`analysis-${analysis.id}`}
                          className="flex-1 flex items-center justify-between cursor-pointer"
                        >
                          <span className="text-sm font-medium">
                            {analysis.analysisName ||
                              `Analysis #${analysis.id.slice(0, 8)}`}
                          </span>
                          <div className="flex items-center gap-2">
                            <span className="text-xs text-muted-foreground">
                              {new Date(analysis.createdAt).toLocaleString()}
                            </span>
                            {analysis.checksPerformed && (
                              <Badge variant="secondary" className="text-xs">
                                Checks Done
                              </Badge>
                            )}
                          </div>
                        </Label>
                      </div>
                    ))
                  )}
                </div>
              </CardContent>
            </Card>
          )}
        </div>

        {/* Statistics Cards */}
        {!showBatchRunUI && stats && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium">
                  Total Checks
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold">{stats.total}</div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-1">
                  <CheckCircle className="h-4 w-4 text-green-500" />
                  Confirmed
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-green-600">
                  {checks.filter((c) => c.isConfirmed).length}
                </div>
              </CardContent>
            </Card>

            <Card>
              <CardHeader className="pb-2">
                <CardTitle className="text-sm font-medium flex items-center gap-1">
                  <XCircle className="h-4 w-4 text-orange-500" />
                  Unconfirmed
                </CardTitle>
              </CardHeader>
              <CardContent>
                <div className="text-2xl font-bold text-orange-600">
                  {checks.filter((c) => !c.isConfirmed).length}
                </div>
              </CardContent>
            </Card>
          </div>
        )}

        {/* Main Content Card */}
        {!showBatchRunUI && (
          <Card>
            <CardHeader>
              <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                <CardTitle>QA Checks</CardTitle>
                <div className="flex gap-2">
                  {checks && checks.length === 0 && !stats?.checksPerformed && (
                    <Button
                      onClick={() => setIsCategoryModalOpen(true)}
                      disabled={runChecksMutation.isPending}
                      size="sm"
                    >
                      {runChecksMutation.isPending && (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      )}
                      <Play className="mr-2 h-4 w-4" />
                      Run Checks Now
                    </Button>
                  )}
                  {checks && checks.length > 0 && (
                    <Button
                      onClick={handleExportExcel}
                      disabled={isExporting}
                      variant="outline"
                      size="sm"
                    >
                      {isExporting ? (
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      ) : (
                        <Download className="mr-2 h-4 w-4" />
                      )}
                      Export Excel
                    </Button>
                  )}
                </div>
              </div>
            </CardHeader>

            <CardContent>
              {/* Filters and Search */}
              <div className="flex flex-col sm:flex-row gap-4 mb-4">
                {/* Search */}
                <div className="flex-1">
                  <div className="relative">
                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input
                      placeholder="Search source, target, description, or segment..."
                      value={searchTerm}
                      onChange={(e) => setSearchTerm(e.target.value)}
                      className="pl-10"
                    />
                  </div>
                </div>

                {/* Category Filter */}
                <Select
                  value={selectedCategory}
                  onValueChange={(value) =>
                    setSelectedCategory(value as CheckCategory | "all")
                  }
                >
                  <SelectTrigger className="w-full sm:w-[180px]">
                    <SelectValue placeholder="Category" />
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

                {/* Check Type Filter */}
                <Select
                  value={selectedCheckType}
                  onValueChange={(value) => setSelectedCheckType(value)}
                >
                  <SelectTrigger className="w-full sm:w-[200px]">
                    <SelectValue placeholder="Check Type" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Check Types</SelectItem>
                    {uniqueCheckTypes.map((checkType) => (
                      <SelectItem key={checkType} value={checkType}>
                        {formatCheckTypeLabel(checkType)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {/* Status Filter */}
                <Select
                  value={filterType}
                  onValueChange={(value) => setFilterType(value as FilterType)}
                >
                  <SelectTrigger className="w-full sm:w-[180px]">
                    <SelectValue placeholder="Status" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Checks</SelectItem>
                    <SelectItem value="confirmed">Confirmed</SelectItem>
                    <SelectItem value="pending">Unconfirmed</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Bulk Actions */}
              {selectedCheckIds.size > 0 && (
                <div className="flex items-center gap-2 mb-4 p-3 bg-muted rounded-lg">
                  <span className="text-sm font-medium">
                    {selectedCheckIds.size} check(s) selected
                  </span>
                  <Button
                    onClick={() => handleBulkConfirmation(true)}
                    disabled={isBulkUpdating}
                    size="sm"
                    variant="default"
                  >
                    {isBulkUpdating && (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    )}
                    Confirm Selected
                  </Button>
                  <Button
                    onClick={() => handleBulkConfirmation(false)}
                    disabled={isBulkUpdating}
                    size="sm"
                    variant="outline"
                  >
                    Unconfirm Selected
                  </Button>
                  <Button
                    onClick={() => setSelectedCheckIds(new Set())}
                    size="sm"
                    variant="ghost"
                  >
                    Clear Selection
                  </Button>
                </div>
              )}

              {/* Checks Table */}
              {checksLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
                </div>
              ) : checksError ? (
                <div className="text-center py-8 text-red-500">
                  Error loading checks: {(checksError as Error).message}
                </div>
              ) : filteredChecks.length === 0 ? (
                checks?.length === 0 && !stats?.checksPerformed ? (
                  // Detailed empty state when no checks have been run
                  <div className="py-8">
                    <div className="flex items-start gap-3 mb-6">
                      <AlertCircle className="h-6 w-6 text-blue-500 mt-1" />
                      <div>
                        <h3 className="text-xl font-semibold mb-2">
                          No Quality Checks Performed
                        </h3>
                        <p className="text-muted-foreground mb-6">
                          No quality checks have been performed for this
                          analysis yet. Run the automated quality checks to
                          detect potential translation issues.
                        </p>
                      </div>
                    </div>

                    <div className="mb-6">
                      <h4 className="font-medium mb-4">
                        The following checks will be performed:
                      </h4>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                        <div className="flex items-start gap-2">
                          <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                          <div>
                            <p className="font-medium">Tags Validation</p>
                            <p className="text-sm text-muted-foreground">
                              XML/HTML tag consistency between source and target
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2">
                          <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                          <div>
                            <p className="font-medium">Numbers & Dates</p>
                            <p className="text-sm text-muted-foreground">
                              Number formats, dates, and decimal consistency
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2">
                          <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                          <div>
                            <p className="font-medium">
                              Punctuation & Formatting
                            </p>
                            <p className="text-sm text-muted-foreground">
                              Punctuation marks and quotation consistency
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2">
                          <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                          <div>
                            <p className="font-medium">Grammar</p>
                            <p className="text-sm text-muted-foreground">
                              Grammar checks
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2">
                          <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                          <div>
                            <p className="font-medium">Repetition</p>
                            <p className="text-sm text-muted-foreground">
                              Repeating words
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2">
                          <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                          <div>
                            <p className="font-medium">Consistency</p>
                            <p className="text-sm text-muted-foreground">
                              Same source text should have same translation
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2">
                          <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                          <div>
                            <p className="font-medium">Formatting</p>
                            <p className="text-sm text-muted-foreground">
                              Whitespace, line breaks, and text formatting
                            </p>
                          </div>
                        </div>

                        <div className="flex items-start gap-2">
                          <CheckCircle className="h-5 w-5 text-green-500 mt-0.5" />
                          <div>
                            <p className="font-medium">Other Quality Checks</p>
                            <p className="text-sm text-muted-foreground">
                              Additional translation quality validations
                            </p>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-start gap-2 p-4 bg-blue-50 rounded-lg border border-blue-200">
                      <AlertCircle className="h-5 w-5 text-blue-600 mt-0.5" />
                      <p className="text-sm text-blue-900">
                        These checks complement the AI analysis and help
                        identify technical issues that might have been missed.
                      </p>
                    </div>
                  </div>
                ) : checks?.length === 0 && stats?.checksPerformed ? (
                  // Checks have been performed but found 0 errors
                  <div className="py-8 text-center">
                    <div className="flex flex-col items-center gap-3">
                      <CheckCircle className="h-12 w-12 text-green-500" />
                      <div>
                        <h3 className="text-xl font-semibold text-green-700 mb-2">
                          No Errors Found
                        </h3>
                        <p className="text-muted-foreground">
                          All quality checks passed successfully. No issues were
                          detected in the translation.
                        </p>
                      </div>
                    </div>
                  </div>
                ) : (
                  // Simple message when checks exist but filters don't match
                  <div className="text-center py-8 text-muted-foreground">
                    <p>No checks match your current filters</p>
                  </div>
                )
              ) : (
                <div className="rounded-md border">
                  {/* Table Header */}
                  <div className="w-full text-sm border-b bg-muted/50">
                    <div className="flex items-center">
                      <div className="p-2 w-12 flex-shrink-0">
                        <Checkbox
                          checked={
                            selectedCheckIds.size === filteredChecks.length &&
                            filteredChecks.length > 0
                          }
                          onCheckedChange={handleSelectAll}
                        />
                      </div>
                      <div className="p-2 w-12 flex-shrink-0 font-medium text-muted-foreground">
                        #
                      </div>
                      <div className="p-2 flex-1 flex-shrink-0 font-medium text-muted-foreground">
                        Category
                      </div>
                      <div className="p-2 flex-1 font-medium text-muted-foreground">
                        Source Text
                      </div>
                      <div className="p-2 flex-1 font-medium text-muted-foreground">
                        Target Text
                      </div>
                      <div className="p-2 w-48 flex-shrink-0 font-medium text-muted-foreground">
                        Check Info
                      </div>
                      <div className="p-2 w-36 flex-shrink-0 font-medium text-muted-foreground">
                        Check Status
                      </div>
                    </div>
                  </div>

                  {/* Virtual Scrolling Table Body */}
                  <List
                    height={600}
                    itemCount={filteredChecks.length}
                    itemSize={80}
                    width="100%"
                    itemData={filteredChecks}
                  >
                    {({ index, style }) => {
                      const check = filteredChecks[index];
                      return (
                        <div
                          style={style}
                          className="border-b hover:bg-muted/50 cursor-pointer text-sm"
                          onClick={(e) => {
                            if (
                              !(e.target as HTMLElement).closest(
                                'input[type="checkbox"], button'
                              )
                            ) {
                              handleRowClick(check);
                            }
                          }}
                        >
                          <div className="flex items-center h-full">
                            <div className="p-2 w-12 flex-shrink-0">
                              <Checkbox
                                checked={selectedCheckIds.has(check.id)}
                                onCheckedChange={(checked) =>
                                  handleRowSelect(check.id, checked as boolean)
                                }
                                onClick={(e) => e.stopPropagation()}
                              />
                            </div>
                            <div className="p-2 w-12 flex-shrink-0">
                              {check.segmentOrder}
                            </div>
                            <div className="p-2 flex-1 flex-shrink-0">
                              <Badge
                                variant="outline"
                                className="text-xs whitespace-nowrap"
                              >
                                {categoryLabels[check.checkCategory]}
                              </Badge>
                            </div>
                            <div className="p-2 flex-1 overflow-hidden">
                              <span className="line-clamp-2 break-words">
                                {check.sourceText}
                              </span>
                            </div>
                            <div className="p-2 flex-1 overflow-hidden">
                              <span className="line-clamp-2 break-words">
                                {check.targetText}
                              </span>
                            </div>
                            <div className="p-2 w-48 flex-shrink-0 overflow-hidden">
                              <p className="font-medium text-sm line-clamp-2 break-words">
                                {check.description}
                              </p>
                            </div>
                            <div className="p-2 w-36 flex-shrink-0">
                              <div className="flex items-center gap-2">
                                {check.isConfirmed ? (
                                  <div className="flex items-center gap-1 text-green-600">
                                    <CheckCircle className="h-4 w-4" />
                                    <span className="text-sm font-medium">
                                      Confirmed
                                    </span>
                                  </div>
                                ) : (
                                  <div className="flex items-center gap-1 text-red-600">
                                    <XCircle className="h-4 w-4" />
                                    <span className="text-sm font-medium">
                                      Issues
                                    </span>
                                  </div>
                                )}
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleCheckConfirmation(
                                      check,
                                      !check.isConfirmed
                                    );
                                  }}
                                  disabled={confirmingCheckId === check.id}
                                  className="h-6 w-6 ml-auto"
                                  title={
                                    check.isConfirmed
                                      ? "Unconfirm issue"
                                      : "Confirm issue"
                                  }
                                >
                                  {confirmingCheckId === check.id ? (
                                    <Loader2 className="h-4 w-4 animate-spin" />
                                  ) : (
                                    <CheckCircle
                                      className={`h-4 w-4 ${check.isConfirmed ? "text-green-500" : "text-gray-300"}`}
                                    />
                                  )}
                                </Button>
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    }}
                  </List>
                </div>
              )}
            </CardContent>
          </Card>
        )}
      </div>

      {/* Check Detail Panel */}
      <CheckDetailPanel
        isOpen={isDetailPanelOpen}
        onClose={() => {
          setIsDetailPanelOpen(false);
          setSelectedCheck(null);
        }}
        selectedCheck={selectedCheck}
        onCheckUpdate={() => {
          queryClient.invalidateQueries({
            queryKey: ["qa-checks", selectedQAAnalysisId],
          });
        }}
      />

      {/* Category Selection Modal */}
      <CheckCategorySelectionModal
        open={isCategoryModalOpen}
        onOpenChange={setIsCategoryModalOpen}
        onConfirm={
          showBatchRunUI ? handleBatchRunChecks : handleRunChecksWithCategories
        }
        isRunning={
          showBatchRunUI ? batchRunState.isRunning : runChecksMutation.isPending
        }
      />
    </>
  );
}
