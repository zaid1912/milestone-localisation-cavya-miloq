import { useState, useEffect, useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Loader2, ChevronDown, ChevronRight } from "lucide-react";
import { qaChecksApi, CheckMetadata } from "@/lib/api";
import { Badge } from "@/components/ui/badge";

interface CheckCategorySelectionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (selectedCheckTypes: string[]) => void;
  isRunning: boolean;
}

export function CheckCategorySelectionModal({
  open,
  onOpenChange,
  onConfirm,
  isRunning,
}: CheckCategorySelectionModalProps) {
  // Fetch check metadata
  const { data: metadata, isLoading } = useQuery({
    queryKey: ["qa-check-metadata"],
    queryFn: qaChecksApi.getCheckMetadata,
    enabled: open,
  });

  // State for selected check types
  const [selectedCheckTypes, setSelectedCheckTypes] = useState<Set<string>>(
    new Set()
  );
  const [expandedCategories, setExpandedCategories] = useState<Set<string>>(
    new Set()
  );

  // Group checks by category
  const checksByCategory = useMemo(() => {
    if (!metadata) return new Map<string, CheckMetadata[]>();

    const grouped = new Map<string, CheckMetadata[]>();
    metadata.checks.forEach((check) => {
      if (!grouped.has(check.category)) {
        grouped.set(check.category, []);
      }
      grouped.get(check.category)!.push(check);
    });
    return grouped;
  }, [metadata]);

  // Initialize with all checks selected
  useEffect(() => {
    if (metadata && open) {
      const allCheckTypes = new Set(metadata.checks.map((c) => c.checkType));
      setSelectedCheckTypes(allCheckTypes);
      // Collapse all categories by default
      setExpandedCategories(new Set());
    }
  }, [metadata, open]);

  const handleToggleCategory = (category: string) => {
    const newExpanded = new Set(expandedCategories);
    if (newExpanded.has(category)) {
      newExpanded.delete(category);
    } else {
      newExpanded.add(category);
    }
    setExpandedCategories(newExpanded);
  };

  const handleToggleCheck = (checkType: string) => {
    const newSet = new Set(selectedCheckTypes);
    if (newSet.has(checkType)) {
      newSet.delete(checkType);
    } else {
      newSet.add(checkType);
    }
    setSelectedCheckTypes(newSet);
  };

  const handleToggleCategoryChecks = (checks: CheckMetadata[]) => {
    const categoryCheckTypes = checks.map((c) => c.checkType);
    const allSelected = categoryCheckTypes.every((ct) =>
      selectedCheckTypes.has(ct)
    );

    const newSet = new Set(selectedCheckTypes);
    if (allSelected) {
      // Deselect all
      categoryCheckTypes.forEach((ct) => newSet.delete(ct));
    } else {
      // Select all
      categoryCheckTypes.forEach((ct) => newSet.add(ct));
    }
    setSelectedCheckTypes(newSet);
  };

  const handleSelectAll = () => {
    if (!metadata) return;
    const allCheckTypes = new Set(metadata.checks.map((c) => c.checkType));
    setSelectedCheckTypes(allCheckTypes);
  };

  const handleDeselectAll = () => {
    setSelectedCheckTypes(new Set());
  };

  const handleConfirm = () => {
    if (selectedCheckTypes.size === 0) {
      return; // Validation prevents this
    }
    onConfirm(Array.from(selectedCheckTypes));
  };

  const hasError = selectedCheckTypes.size === 0;

  // Category labels
  const categoryLabels: Record<string, string> = {
    TAGS: "Tags",
    DATES_NUMBERS: "Dates & Numbers",
    PUNCTUATION: "Punctuation & Formatting",
    CONSISTENCY: "Consistency",
    TRANSLATION_MEMORY: "Translation Memory",
    FORMATTING: "Formatting",
    OTHER: "Other",
    TERMINOLOGY: "Terminology",
  };

  if (isLoading || !metadata) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-4xl max-h-[85vh] overflow-y-auto">
          <div className="flex justify-center py-8">
            <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" />
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-4xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Select Quality Checks to Run</DialogTitle>
          <DialogDescription>
            Choose specific quality checks to execute by category.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-hidden flex flex-col">
          <div className="flex-1 overflow-auto mt-4">
            <div className="space-y-4">
              {/* Action buttons */}
              <div className="flex gap-2 sticky top-0 bg-background pb-2 z-10">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleSelectAll}
                >
                  Select All
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDeselectAll}
                >
                  Deselect All
                </Button>
                <div className="ml-auto text-sm text-muted-foreground flex items-center">
                  {selectedCheckTypes.size} of {metadata.checks.length} checks
                  selected
                </div>
              </div>

              {/* Categories */}
              {Array.from(checksByCategory.entries()).map(
                ([category, checks]) => {
                  const isExpanded = expandedCategories.has(category);
                  const selectedCount = checks.filter((c) =>
                    selectedCheckTypes.has(c.checkType)
                  ).length;
                  const allSelected = selectedCount === checks.length;
                  const someSelected =
                    selectedCount > 0 && selectedCount < checks.length;

                  return (
                    <div key={category} className="border rounded-lg">
                      {/* Category header */}
                      <div className="flex items-center p-3 bg-muted/30 hover:bg-muted/50 cursor-pointer">
                        <Checkbox
                          checked={allSelected}
                          ref={(el) => {
                            if (el) {
                              el.indeterminate = someSelected;
                            }
                          }}
                          onCheckedChange={() =>
                            handleToggleCategoryChecks(checks)
                          }
                          onClick={(e) => e.stopPropagation()}
                        />
                        <div
                          className="flex-1 ml-3 flex items-center justify-between"
                          onClick={() => handleToggleCategory(category)}
                        >
                          <div className="flex items-center gap-2">
                            {isExpanded ? (
                              <ChevronDown className="h-4 w-4" />
                            ) : (
                              <ChevronRight className="h-4 w-4" />
                            )}
                            <Label className="text-sm font-semibold cursor-pointer">
                              {categoryLabels[category] || category}
                            </Label>
                            <Badge variant="secondary" className="text-xs">
                              {selectedCount}/{checks.length}
                            </Badge>
                          </div>
                        </div>
                      </div>

                      {/* Individual checks */}
                      {isExpanded && (
                        <div className="p-3 space-y-2 bg-background">
                          {checks.map((check) => (
                            <div
                              key={check.checkType}
                              className="flex items-center space-x-3 p-2 rounded hover:bg-muted/30"
                            >
                              <Checkbox
                                id={check.checkType}
                                checked={selectedCheckTypes.has(
                                  check.checkType
                                )}
                                onCheckedChange={() =>
                                  handleToggleCheck(check.checkType)
                                }
                              />
                              <div className="flex-1 min-w-0">
                                <Label
                                  htmlFor={check.checkType}
                                  className="text-sm font-medium cursor-pointer"
                                >
                                  {check.displayName}
                                </Label>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                  {check.description}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                }
              )}
            </div>
          </div>
        </div>

        {/* Validation error */}
        {hasError && (
          <p className="text-sm text-destructive mt-2">
            Please select at least one check
          </p>
        )}

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={isRunning}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={handleConfirm}
            disabled={hasError || isRunning}
          >
            {isRunning ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                Running Checks...
              </>
            ) : (
              `Run ${selectedCheckTypes.size} Selected Check${selectedCheckTypes.size !== 1 ? "s" : ""}`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
