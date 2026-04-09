import { useState, useEffect } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Loader2, FileText, ListChecks } from "lucide-react";
import { toast } from "sonner";
import {
  fileBasedChecksApi,
  filesApi,
  qaChecksApi,
  type FileUploadResponse,
  type CheckMetadataResponse,
} from "@/lib/api";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";

interface FileBasedCheckModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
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

export function FileBasedCheckModal({
  open,
  onOpenChange,
  projectId,
}: FileBasedCheckModalProps) {
  const queryClient = useQueryClient();
  const [runName, setRunName] = useState("");
  const [selectedFileIds, setSelectedFileIds] = useState<string[]>([]);
  const [selectedTermListId, setSelectedTermListId] = useState<string>("");
  const [selectedCheckTypes, setSelectedCheckTypes] = useState<string[]>([]);

  // Fetch available XLIFF files
  const { data: allFiles, isLoading: filesLoading } = useQuery({
    queryKey: ["files", projectId],
    queryFn: () => filesApi.getProjectFiles(projectId),
    enabled: open,
  });

  // Fetch check metadata
  const { data: checkMetadata, isLoading: metadataLoading } = useQuery({
    queryKey: ["check-metadata"],
    queryFn: () => qaChecksApi.getCheckMetadata(),
    enabled: open,
  });

  // Filter files by type
  const xliffFiles =
    allFiles?.filter(
      (file: any) => file.type === "xliff" || file.type === "csv",
    ) || [];
  const termListFiles =
    allFiles?.filter((file: any) => file.type === "termList") || [];

  // Initialize with all checks selected when modal opens
  useEffect(() => {
    if (open && checkMetadata) {
      const allCheckTypes = checkMetadata.checks.map((c) => c.checkType);
      setSelectedCheckTypes(allCheckTypes);
    }
  }, [open, checkMetadata]);

  // Create check run mutation
  const createCheckRunMutation = useMutation({
    mutationFn: async () => {
      if (!runName.trim()) {
        throw new Error("Please enter a name for this check run");
      }
      if (selectedFileIds.length === 0) {
        throw new Error("Please select at least one XLIFF file");
      }
      if (selectedCheckTypes.length === 0) {
        throw new Error("Please select at least one quality check");
      }

      return fileBasedChecksApi.createCheckRun(projectId, {
        runName: runName.trim(),
        selectedFileIds,
        termListFileId: selectedTermListId || undefined,
        selectedCheckTypes,
      });
    },
    onSuccess: () => {
      toast.success("File-based check run started successfully");
      queryClient.invalidateQueries({
        queryKey: ["file-based-check-runs", projectId],
      });

      // Reset and close
      setRunName("");
      setSelectedFileIds([]);
      setSelectedTermListId("");
      setSelectedCheckTypes([]);
      onOpenChange(false);
    },
    onError: (error: any) => {
      toast.error(error.message || "Failed to start check run");
    },
  });

  const handleFileToggle = (fileId: string) => {
    setSelectedFileIds((prev) =>
      prev.includes(fileId)
        ? prev.filter((id) => id !== fileId)
        : [...prev, fileId],
    );
  };

  const handleSelectAllFiles = () => {
    if (selectedFileIds.length === xliffFiles.length) {
      setSelectedFileIds([]);
    } else {
      setSelectedFileIds(xliffFiles.map((f) => f.id));
    }
  };

  const handleCheckTypeToggle = (checkType: string) => {
    setSelectedCheckTypes((prev) =>
      prev.includes(checkType)
        ? prev.filter((t) => t !== checkType)
        : [...prev, checkType],
    );
  };

  const handleCategoryToggle = (category: string) => {
    const categoryChecks =
      checkMetadata?.checks
        .filter((c) => c.category === category)
        .map((c) => c.checkType) || [];

    const allSelected = categoryChecks.every((ct) =>
      selectedCheckTypes.includes(ct),
    );

    if (allSelected) {
      // Deselect all checks in this category
      setSelectedCheckTypes((prev) =>
        prev.filter((ct) => !categoryChecks.includes(ct)),
      );
    } else {
      // Select all checks in this category
      setSelectedCheckTypes((prev) => [
        ...prev.filter((ct) => !categoryChecks.includes(ct)),
        ...categoryChecks,
      ]);
    }
  };

  const handleSelectAllChecks = () => {
    if (selectedCheckTypes.length === checkMetadata?.checks.length) {
      setSelectedCheckTypes([]);
    } else {
      setSelectedCheckTypes(
        checkMetadata?.checks.map((c) => c.checkType) || [],
      );
    }
  };

  const isCategorySelected = (category: string) => {
    const categoryChecks =
      checkMetadata?.checks
        .filter((c) => c.category === category)
        .map((c) => c.checkType) || [];
    return categoryChecks.every((ct) => selectedCheckTypes.includes(ct));
  };

  const isCategoryIndeterminate = (category: string) => {
    const categoryChecks =
      checkMetadata?.checks
        .filter((c) => c.category === category)
        .map((c) => c.checkType) || [];
    const selectedInCategory = categoryChecks.filter((ct) =>
      selectedCheckTypes.includes(ct),
    );
    return (
      selectedInCategory.length > 0 &&
      selectedInCategory.length < categoryChecks.length
    );
  };

  // Group checks by category
  const checksByCategory = checkMetadata?.categories.reduce(
    (acc, category) => {
      acc[category] = checkMetadata.checks.filter(
        (c) => c.category === category,
      );
      return acc;
    },
    {} as Record<string, typeof checkMetadata.checks>,
  );

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Run QA Checks on Files</DialogTitle>
          <DialogDescription>
            Select XLIFF/CSV files and choose which quality checks to run
            directly on the files without AI analysis.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto space-y-6 pr-2">
          {/* Run Name */}
          <div className="space-y-2">
            <Label htmlFor="runName">Check Run Name *</Label>
            <Input
              id="runName"
              placeholder="e.g., Initial QA Check - Batch 1"
              value={runName}
              onChange={(e) => setRunName(e.target.value)}
              className="m-1"
            />
          </div>

          {/* Select XLIFF Files */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>
                Select XLIFF Files * ({selectedFileIds.length} selected)
              </Label>
              {xliffFiles.length > 0 && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSelectAllFiles}
                >
                  {selectedFileIds.length === xliffFiles.length
                    ? "Deselect All"
                    : "Select All"}
                </Button>
              )}
            </div>

            {filesLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : xliffFiles.length === 0 ? (
              <div className="text-center py-8 text-muted-foreground">
                <FileText className="h-12 w-12 mx-auto mb-2 opacity-50" />
                <p>No XLIFF files found in this project</p>
              </div>
            ) : (
              <ScrollArea className="h-[200px] border rounded-md p-4">
                <div className="space-y-2">
                  {xliffFiles.map((file: any) => (
                    <div key={file.id} className="flex items-center space-x-2">
                      <Checkbox
                        id={`file-${file.id}`}
                        checked={selectedFileIds.includes(file.id)}
                        onCheckedChange={() => handleFileToggle(file.id)}
                      />
                      <label
                        htmlFor={`file-${file.id}`}
                        className="flex-1 text-sm cursor-pointer hover:text-primary"
                      >
                        {file.fileName || file.name}
                      </label>
                      <span className="text-xs text-muted-foreground">
                        {((file.fileSize || file.size) / 1024).toFixed(1)} KB
                      </span>
                    </div>
                  ))}
                </div>
              </ScrollArea>
            )}
          </div>

          {/* Select Term List (Optional) */}
          <div className="space-y-2">
            <Label htmlFor="termList">Term List (Optional)</Label>
            <select
              id="termList"
              className="w-full px-3 py-2 border rounded-md bg-background"
              value={selectedTermListId}
              onChange={(e) => setSelectedTermListId(e.target.value)}
            >
              <option value="">-- No term list --</option>
              {termListFiles.map((file: any) => (
                <option key={file.id} value={file.id}>
                  {file.fileName || file.name}
                </option>
              ))}
            </select>
            {selectedTermListId && (
              <p className="text-xs text-muted-foreground">
                Terminology checks will be included for selected term list
              </p>
            )}
          </div>

          {/* Select Quality Checks */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <Label>
                Select Quality Checks{" "}
                {selectedCheckTypes.length > 0 && (
                  <span className="text-muted-foreground">
                    ({selectedCheckTypes.length} of{" "}
                    {checkMetadata?.checks.length || 0} selected)
                  </span>
                )}
              </Label>
              {checkMetadata && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSelectAllChecks}
                >
                  {selectedCheckTypes.length === checkMetadata.checks.length
                    ? "Deselect All"
                    : "Select All"}
                </Button>
              )}
            </div>

            {metadataLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
              </div>
            ) : (
              <ScrollArea className="h-[300px] border rounded-md p-4">
                <Accordion type="multiple" className="w-full">
                  {checkMetadata?.categories.map((category) => {
                    const checks = checksByCategory?.[category] || [];
                    if (checks.length === 0) return null;

                    return (
                      <AccordionItem key={category} value={category}>
                        <AccordionTrigger className="text-sm hover:no-underline py-3">
                          <label className="flex items-center gap-2 cursor-pointer">
                            <Checkbox
                              checked={isCategorySelected(category)}
                              ref={(el) => {
                                if (el) {
                                  el.indeterminate =
                                    isCategoryIndeterminate(category);
                                }
                              }}
                              onCheckedChange={() =>
                                handleCategoryToggle(category)
                              }
                              onClick={(e) => e.stopPropagation()}
                            />
                            <span>{categoryLabels[category] || category}</span>
                            <span className="text-xs text-muted-foreground">
                              ({checks.length})
                            </span>
                          </label>
                        </AccordionTrigger>
                        <AccordionContent>
                          <div className="space-y-4 pl-6 pt-2">
                            {checks.map((check) => (
                              <div key={check.checkType}>
                                <label
                                  htmlFor={`check-${check.checkType}`}
                                  className="flex items-center gap-2 cursor-pointer"
                                >
                                  <Checkbox
                                    id={`check-${check.checkType}`}
                                    checked={selectedCheckTypes.includes(
                                      check.checkType,
                                    )}
                                    onCheckedChange={() =>
                                      handleCheckTypeToggle(check.checkType)
                                    }
                                    className="mt-1"
                                  />
                                  <span className="text-sm font-medium hover:text-primary">
                                    {check.displayName}
                                  </span>
                                </label>
                                <p className="text-xs text-muted-foreground ml-6 mt-0.5">
                                  {check.description}
                                </p>
                              </div>
                            ))}
                          </div>
                        </AccordionContent>
                      </AccordionItem>
                    );
                  })}
                </Accordion>
              </ScrollArea>
            )}
          </div>
        </div>

        {/* Validation error */}
        {selectedCheckTypes.length === 0 && (
          <p className="text-sm text-destructive mt-2">
            Please select at least one quality check to run
          </p>
        )}

        <DialogFooter className="mt-4">
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={createCheckRunMutation.isPending}
          >
            Cancel
          </Button>
          <Button
            onClick={() => createCheckRunMutation.mutate()}
            disabled={
              createCheckRunMutation.isPending ||
              filesLoading ||
              metadataLoading ||
              selectedCheckTypes.length === 0
            }
          >
            {createCheckRunMutation.isPending && (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            )}
            {selectedCheckTypes.length > 0
              ? `Run ${selectedCheckTypes.length} Check${selectedCheckTypes.length !== 1 ? "s" : ""}`
              : "Start Checks"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
