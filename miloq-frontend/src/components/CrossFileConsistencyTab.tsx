import { useState, useMemo, useEffect } from "react";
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
  Play,
  Search,
  FileText,
} from "lucide-react";
import {
  consistencyAnalysisApi,
  CrossFileConsistencyAnalysis,
  CrossFileConsistencyCheck,
  CrossFileCheckType,
  QACheckStatus,
  Severity,
  ProjectFile,
} from "@/lib/api";
import { useToast } from "@/hooks/use-toast";
import { ConsistencyCheckDetailPanel } from "./consistency/ConsistencyCheckDetailPanel";

interface CrossFileConsistencyTabProps {
  projectId: string;
  projectFiles: ProjectFile[];
}

const checkTypeLabels: Record<CrossFileCheckType, string> = {
  cross_file_target_inconsistency: "Target Inconsistency",
  terms_list_violation: "Terms Violation",
  cross_file_source_inconsistency: "Source Inconsistency",
};

type FilterType = "all" | "confirmed" | "pending";

export function CrossFileConsistencyTab({
  projectId,
  projectFiles,
}: CrossFileConsistencyTabProps) {
  const { toast } = useToast();

  // State for creating new analysis
  const [selectedFileIds, setSelectedFileIds] = useState<Set<string>>(
    new Set(),
  );
  const [selectedTermListId, setSelectedTermListId] = useState<string>("");
  const [isCreating, setIsCreating] = useState(false);

  // State for analyses list
  const [analyses, setAnalyses] = useState<CrossFileConsistencyAnalysis[]>([]);
  const [isLoadingAnalyses, setIsLoadingAnalyses] = useState(false);

  // State for selected analysis and checks
  const [selectedAnalysisId, setSelectedAnalysisId] = useState<string>("");
  const [checks, setChecks] = useState<CrossFileConsistencyCheck[]>([]);
  const [isLoadingChecks, setIsLoadingChecks] = useState(false);

  // Filter state
  const [selectedCheckType, setSelectedCheckType] = useState<string>("all");
  const [selectedSeverity, setSelectedSeverity] = useState<string>("all");
  const [filterType, setFilterType] = useState<FilterType>("all");
  const [searchTerm, setSearchTerm] = useState("");

  // Detail panel state
  const [selectedCheck, setSelectedCheck] =
    useState<CrossFileConsistencyCheck | null>(null);
  const [isDetailPanelOpen, setIsDetailPanelOpen] = useState(false);
  // Bulk selection state
  const [selectedCheckIds, setSelectedCheckIds] = useState<Set<string>>(
    new Set(),
  );
  const [isBulkUpdating, setIsBulkUpdating] = useState(false);

  // Polling state for analysis status
  const [pollingAnalysisId, setPollingAnalysisId] = useState<string | null>(
    null,
  );

  // Get XLIFF files and term list files
  const xliffFiles = projectFiles.filter(
    (file) => file.type === "xliff" || file.type === "csv",
  );
  const termListFiles = projectFiles.filter((file) => file.type === "termList");

  // Load analyses on component mount
  useEffect(() => {
    loadAnalyses();
  }, [projectId]);

  // Poll for analysis completion
  useEffect(() => {
    if (!pollingAnalysisId) return;

    const interval = setInterval(async () => {
      try {
        const analysis =
          await consistencyAnalysisApi.getConsistencyAnalysis(
            pollingAnalysisId,
          );
        if (analysis.status === "completed" || analysis.status === "failed") {
          setPollingAnalysisId(null);
          loadAnalyses();
          if (selectedAnalysisId === pollingAnalysisId) {
            loadChecks(pollingAnalysisId);
          }
          toast({
            title:
              analysis.status === "completed"
                ? "Analysis Complete"
                : "Analysis Failed",
            description:
              analysis.status === "completed"
                ? `Found ${analysis.totalIssuesFound} issues`
                : "The analysis encountered an error",
            variant:
              analysis.status === "completed" ? "default" : "destructive",
          });
        }
      } catch (error) {
        console.error("Error polling analysis status:", error);
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [pollingAnalysisId, selectedAnalysisId]);

  // Load checks when selected analysis changes
  useEffect(() => {
    if (selectedAnalysisId) {
      setSelectedCheckIds(new Set());
      loadChecks(selectedAnalysisId);
    }
  }, [selectedAnalysisId]);

  const loadAnalyses = async () => {
    setIsLoadingAnalyses(true);
    try {
      const data =
        await consistencyAnalysisApi.getConsistencyAnalyses(projectId);
      setAnalyses(data);
      // Auto-select the most recent analysis
      if (data.length > 0 && !selectedAnalysisId) {
        setSelectedAnalysisId(data[0].id);
      }
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to load consistency analyses",
        variant: "destructive",
      });
    } finally {
      setIsLoadingAnalyses(false);
    }
  };

  const loadChecks = async (analysisId: string) => {
    setIsLoadingChecks(true);
    try {
      const data =
        await consistencyAnalysisApi.getConsistencyChecks(analysisId);
      setChecks(data);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to load consistency checks",
        variant: "destructive",
      });
    } finally {
      setIsLoadingChecks(false);
    }
  };

  const generateAnalysisName = () => {
    const selectedFiles = xliffFiles.filter((f) => selectedFileIds.has(f.id));
    if (selectedFiles.length === 0) return "Consistency Check";
    if (selectedFiles.length <= 2) {
      return selectedFiles
        .map((f) => f.fileName.replace(/\.(xliff|xml)$/i, ""))
        .join(" vs ");
    }
    return `${selectedFiles.length} Files Consistency Check`;
  };

  const handleCreateAnalysis = async () => {
    if (selectedFileIds.size < 2) {
      toast({
        title: "Error",
        description: "Please select at least 2 XLIFF files",
        variant: "destructive",
      });
      return;
    }

    setIsCreating(true);
    try {
      const analysis = await consistencyAnalysisApi.createConsistencyAnalysis(
        projectId,
        {
          analysisName: generateAnalysisName(),
          selectedFileIds: Array.from(selectedFileIds),
          termListFileId: selectedTermListId || undefined,
        },
      );

      toast({
        title: "Success",
        description: "Consistency analysis started",
      });

      // Reset form
      setSelectedFileIds(new Set());
      setSelectedTermListId("");

      // Start polling for this analysis
      setPollingAnalysisId(analysis.id);

      // Reload analyses
      await loadAnalyses();

      // Select the new analysis
      setSelectedAnalysisId(analysis.id);
    } catch (error) {
      toast({
        title: "Error",
        description: "Failed to create consistency analysis",
        variant: "destructive",
      });
    } finally {
      setIsCreating(false);
    }
  };

  const toggleFileSelection = (fileId: string) => {
    const newSelection = new Set(selectedFileIds);
    if (newSelection.has(fileId)) {
      newSelection.delete(fileId);
    } else {
      newSelection.add(fileId);
    }
    setSelectedFileIds(newSelection);
  };

  const handleSelectAll = () => {
    if (selectedFileIds.size === xliffFiles.length) {
      // If all are selected, deselect all
      setSelectedFileIds(new Set());
    } else {
      // Otherwise, select all
      setSelectedFileIds(new Set(xliffFiles.map((f) => f.id)));
    }
  };

  const handleRowClick = (check: CrossFileConsistencyCheck) => {
    setSelectedCheck(check);
    setIsDetailPanelOpen(true);
  };

  const handleCheckUpdate = async () => {
    if (selectedAnalysisId) {
      await loadChecks(selectedAnalysisId);
      await loadAnalyses(); // Refresh stats
    }
  };
  const checkCountsByType = useMemo(() => {
    return checks.reduce<Record<string, number>>((counts, check) => {
      counts[check.checkType] = (counts[check.checkType] ?? 0) + 1;
      return counts;
    }, {});
  }, [checks]);

  // Filter and search checks
  const filteredChecks = useMemo(() => {
    let result = checks;

    // Apply filter by check type
    if (selectedCheckType !== "all") {
      result = result.filter((check) => check.checkType === selectedCheckType);
    }

    // Apply filter by severity
    if (selectedSeverity !== "all") {
      result = result.filter((check) => check.severity === selectedSeverity);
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
          check.targetText?.toLowerCase().includes(lowerSearch) ||
          check.description.toLowerCase().includes(lowerSearch),
      );
    }

    return result;
  }, [checks, selectedCheckType, selectedSeverity, filterType, searchTerm]);
  // Keep the selection limited to rows that are actually visible, so changing a
  // filter or the search term can never confirm a row the user can no longer see.
  useEffect(() => {
    setSelectedCheckIds((prev) => {
      if (prev.size === 0) return prev;
      const visibleIds = new Set(filteredChecks.map((c) => c.id));
      const next = new Set(Array.from(prev).filter((id) => visibleIds.has(id)));
      return next.size === prev.size ? prev : next;
    });
  }, [filteredChecks]);

  const allVisibleSelected =
    filteredChecks.length > 0 &&
    filteredChecks.every((check) => selectedCheckIds.has(check.id));

  const toggleCheckSelection = (checkId: string) => {
    setSelectedCheckIds((prev) => {
      const next = new Set(prev);
      if (next.has(checkId)) {
        next.delete(checkId);
      } else {
        next.add(checkId);
      }
      return next;
    });
  };

  const handleSelectAllChecks = () => {
    if (allVisibleSelected) {
      setSelectedCheckIds(new Set());
    } else {
      setSelectedCheckIds(new Set(filteredChecks.map((check) => check.id)));
    }
  };

  const handleBulkConfirm = async (isConfirmed: boolean) => {
    if (selectedCheckIds.size === 0) return;

    setIsBulkUpdating(true);
    try {
      const { count } =
        await consistencyAnalysisApi.bulkUpdateCheckConfirmation(
          Array.from(selectedCheckIds),
          isConfirmed,
        );

      toast({
        title: "Success",
        description: `${count} issue(s) marked as ${
          isConfirmed ? "confirmed" : "pending"
        }`,
      });

      setSelectedCheckIds(new Set());
      await handleCheckUpdate();
    } catch (error) {
      toast({
        title: "Error",
        description: `Failed to ${isConfirmed ? "confirm" : "unconfirm"} the selected issues`,
        variant: "destructive",
      });
    } finally {
      setIsBulkUpdating(false);
    }
  };

  const getSeverityIcon = (severity: Severity) => {
    switch (severity) {
      case "error":
        return <XCircle className="h-4 w-4 text-destructive" />;
      case "warning":
        return <AlertCircle className="h-4 w-4 text-yellow-500" />;
      case "info":
        return <CheckCircle className="h-4 w-4 text-blue-500" />;
    }
  };

  const selectedAnalysis = analyses.find((a) => a.id === selectedAnalysisId);

  return (
    <div
      className="space-y-6"
      style={{ paddingBottom: isDetailPanelOpen ? "50vh" : "0" }}
    >
      {/* Create New Analysis Section */}
      <Card>
        <CardHeader>
          <CardTitle>Run Cross-File Consistency Check</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {/* File Selection */}
          <div className="space-y-2">
            <div className="flex flex-col gap-3">
              <Label>Select XLIFF/CSV Files (minimum 2)</Label>
              {xliffFiles.length > 0 && (
                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="select-all"
                    checked={
                      selectedFileIds.size === xliffFiles.length &&
                      xliffFiles.length > 0
                    }
                    onCheckedChange={handleSelectAll}
                  />
                  <label
                    htmlFor="select-all"
                    className="text-sm font-medium leading-none cursor-pointer text-muted-foreground hover:text-foreground"
                  >
                    Select All
                  </label>
                </div>
              )}
            </div>
            <div className="border rounded-md p-4 space-y-2 max-h-48 overflow-y-auto">
              {xliffFiles.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No XLIFF files available
                </p>
              ) : (
                xliffFiles.map((file) => (
                  <div key={file.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={`file-${file.id}`}
                      checked={selectedFileIds.has(file.id)}
                      onCheckedChange={() => toggleFileSelection(file.id)}
                    />
                    <label
                      htmlFor={`file-${file.id}`}
                      className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70 flex items-center gap-2 cursor-pointer"
                    >
                      <FileText className="h-4 w-4" />
                      {file.fileName}
                    </label>
                  </div>
                ))
              )}
            </div>
            <p className="text-sm text-muted-foreground">
              Selected: {selectedFileIds.size} file(s)
              {selectedFileIds.size >= 2 && (
                <span className="ml-2 text-green-600">
                  → Will check: "{generateAnalysisName()}"
                </span>
              )}
            </p>
          </div>

          {/* Terms List Selection */}
          <div className="space-y-2">
            <Label htmlFor="term-list">Term List (optional)</Label>
            <Select
              value={selectedTermListId}
              onValueChange={setSelectedTermListId}
            >
              <SelectTrigger id="term-list">
                <SelectValue placeholder="Select a term list" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value=" ">None</SelectItem>
                {termListFiles.map((file) => (
                  <SelectItem key={file.id} value={file.id}>
                    {file.fileName}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <Button
            onClick={handleCreateAnalysis}
            disabled={isCreating || selectedFileIds.size < 2}
            className="w-full"
          >
            {isCreating ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Running Analysis...
              </>
            ) : (
              <>
                <Play className="mr-2 h-4 w-4" />
                Run Consistency Check
              </>
            )}
          </Button>
        </CardContent>
      </Card>

      {/* Header with Analysis Selector */}
      {analyses.length > 0 && (
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex-1 w-full sm:w-auto">
            <Label className="text-sm font-medium mb-2 block">
              Select Analysis
            </Label>
            <Select
              value={selectedAnalysisId}
              onValueChange={setSelectedAnalysisId}
            >
              <SelectTrigger className="w-full sm:w-[400px]">
                <SelectValue placeholder="Select an analysis" />
              </SelectTrigger>
              <SelectContent>
                {analyses.map((analysis) => (
                  <SelectItem key={analysis.id} value={analysis.id}>
                    {analysis.analysisName} -{" "}
                    {new Date(analysis.createdAt).toLocaleString()}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>
      )}

      {/* Statistics Cards */}
      {selectedAnalysis && (
        <div className="grid grid-cols-1 sm:grid-cols-4 gap-4">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Total Issues
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {selectedAnalysis.totalIssuesFound}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Target Inconsistencies
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {selectedAnalysis.targetInconsistencies}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Terms List Violations
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {selectedAnalysis.termListViolations}
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-medium">
                Source Inconsistencies
              </CardTitle>
            </CardHeader>
            <CardContent>
              <div className="text-2xl font-bold">
                {selectedAnalysis.sourceInconsistencies}
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* Checks Table */}
      {selectedAnalysisId && (
        <Card>
          <CardHeader>
            <CardTitle>Consistency Issues</CardTitle>
          </CardHeader>

          <CardContent>
            {/* Bulk Actions */}
            {selectedCheckIds.size > 0 && (
              <div className="flex flex-col sm:flex-row sm:items-center gap-2 mb-4 p-3 bg-muted rounded-md">
                <span className="text-sm font-medium">
                  {selectedCheckIds.size} selected
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    size="sm"
                    onClick={() => handleBulkConfirm(true)}
                    disabled={isBulkUpdating}
                  >
                    {isBulkUpdating ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle className="mr-2 h-4 w-4" />
                    )}
                    Confirm
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => handleBulkConfirm(false)}
                    disabled={isBulkUpdating}
                  >
                    <AlertCircle className="mr-2 h-4 w-4" />
                    Unconfirm
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setSelectedCheckIds(new Set())}
                    disabled={isBulkUpdating}
                  >
                    Clear
                  </Button>
                </div>
              </div>
            )}
            {/* Filters and Search */}
            <div className="flex flex-col sm:flex-row gap-4 mb-4">
              {/* Search */}
              <div className="flex-1">
                <div className="relative">
                  <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                  <Input
                    placeholder="Search source, target, or description..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="pl-10"
                  />
                </div>
              </div>

              {/* Check Type Filter */}
              <Select
                value={selectedCheckType}
                onValueChange={setSelectedCheckType}
              >
                <SelectTrigger className="w-full sm:w-[240px]">
                  <SelectValue placeholder="Check Type" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Types ({checks.length})</SelectItem>
                  {(
                    Object.keys(checkTypeLabels) as CrossFileCheckType[]
                  ).map((type) => (
                    <SelectItem key={type} value={type}>
                      {checkTypeLabels[type]} ({checkCountsByType[type] ?? 0})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>

              {/* Status Filter */}
              <Select
                value={filterType}
                onValueChange={(v) => setFilterType(v as FilterType)}
              >
                <SelectTrigger className="w-full sm:w-[180px]">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All</SelectItem>
                  <SelectItem value="pending">Unconfirmed</SelectItem>
                  <SelectItem value="confirmed">Confirmed</SelectItem>
                </SelectContent>
              </Select>
            </div>

            {/* Checks Table */}
            {isLoadingChecks ? (
              <div className="flex justify-center py-8">
                <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              </div>
            ) : filteredChecks.length === 0 ? (
              <div className="text-center py-8">
                {checks.length === 0 ? (
                  <div className="flex flex-col items-center gap-2">
                    <CheckCircle className="h-12 w-12 text-green-500" />
                    <p className="text-lg font-medium text-green-600">
                      No cross-file inconsistencies found
                    </p>
                    <p className="text-sm text-muted-foreground">
                      All files are consistent with each other
                    </p>
                  </div>
                ) : (
                  <p className="text-muted-foreground">
                    No checks match your current filters
                  </p>
                )}
              </div>
            ) : (
              <div className="rounded-md border overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b bg-muted/50">
                      <th className="p-2 text-left w-10">
                        <Checkbox
                          checked={allVisibleSelected}
                          onCheckedChange={handleSelectAllChecks}
                          aria-label="Select all issues"
                        />
                      </th>
                      <th className="p-2 text-left w-32">Type</th>
                      <th className="p-2 text-left">Source Text</th>
                      <th className="p-2 text-left">Issue Details</th>
                      <th className="p-2 text-left w-32">Files</th>
                      <th className="p-2 text-left w-32">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredChecks.map((check) => (
                      <tr
                        key={check.id}
                        className="border-b hover:bg-muted/50 cursor-pointer"
                        onClick={() => handleRowClick(check)}
                      >
                        <td
                          className="p-2"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Checkbox
                            checked={selectedCheckIds.has(check.id)}
                            onCheckedChange={() =>
                              toggleCheckSelection(check.id)
                            }
                            aria-label="Select issue"
                          />
                        </td>
                        <td className="p-2">
                          <Badge
                            variant="outline"
                            className="text-xs whitespace-nowrap"
                          >
                            {
                              checkTypeLabels[
                                check.checkType as CrossFileCheckType
                              ]
                            }
                          </Badge>
                        </td>
                        <td className="p-2">
                          <span className="whitespace-pre-wrap break-words line-clamp-2">
                            {check.sourceText}
                          </span>
                        </td>
                        <td className="p-2">
                          <p className="text-sm whitespace-pre-wrap break-words line-clamp-2">
                            {check.description}
                          </p>
                        </td>
                        <td className="p-2">
                          <Badge variant="secondary">
                            {check.affectedFiles.length} files
                          </Badge>
                        </td>
                        <td className="p-2">
                          {check.isConfirmed ? (
                            <div className="flex items-center gap-1 text-green-600">
                              <CheckCircle className="h-4 w-4" />
                              <span className="text-sm font-medium">
                                Confirmed
                              </span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 text-orange-600">
                              <AlertCircle className="h-4 w-4" />
                              <span className="text-sm font-medium">
                                Pending
                              </span>
                            </div>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <p className="text-sm text-muted-foreground text-center mt-4">
              Showing {filteredChecks.length} of {checks.length} check(s)
            </p>
          </CardContent>
        </Card>
      )}

      {/* Empty State */}
      {analyses.length === 0 && !isLoadingAnalyses && (
        <Card>
          <CardContent className="text-center py-8">
            <p className="text-muted-foreground">
              No consistency analyses yet. Select files above and run a
              consistency check to get started.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Detail Panel */}
      {selectedCheck && (
        <ConsistencyCheckDetailPanel
          check={selectedCheck}
          isOpen={isDetailPanelOpen}
          onClose={() => {
            setIsDetailPanelOpen(false);
            setSelectedCheck(null);
          }}
          onUpdate={handleCheckUpdate}
        />
      )}
    </div>
  );
}
