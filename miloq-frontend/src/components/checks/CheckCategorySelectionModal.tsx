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
import { qaChecksApi, CheckMetadata, CheckTag } from "@/lib/api";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface CheckCategorySelectionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (selectedCheckTypes: string[]) => void;
  isRunning: boolean;
}

// Tag colors for visual distinction
const tagColors: Record<CheckTag, string> = {
  critical: "bg-red-100 text-red-800 border-red-200",
  recommended: "bg-blue-100 text-blue-800 border-blue-200",
  formatting: "bg-purple-100 text-purple-800 border-purple-200",
  consistency: "bg-green-100 text-green-800 border-green-200",
  optional: "bg-gray-100 text-gray-800 border-gray-200",
  technical: "bg-orange-100 text-orange-800 border-orange-200",
};

// Tag display names
const tagLabels: Record<CheckTag, string> = {
  critical: "Critical",
  recommended: "Recommended",
  formatting: "Formatting",
  consistency: "Consistency",
  optional: "Optional",
  technical: "Technical",
};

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
  const [activeTab, setActiveTab] = useState<"category" | "tag">("category");
  const [selectedTag, setSelectedTag] = useState<CheckTag | "all">("all");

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

  // Group checks by tag
  const checksByTag = useMemo(() => {
    if (!metadata) return new Map<CheckTag, CheckMetadata[]>();

    const grouped = new Map<CheckTag, CheckMetadata[]>();
    metadata.checks.forEach((check) => {
      check.tags.forEach((tag) => {
        if (!grouped.has(tag as CheckTag)) {
          grouped.set(tag as CheckTag, []);
        }
        grouped.get(tag as CheckTag)!.push(check);
      });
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

  const handleToggleCategoryChecks = (
    category: string,
    checks: CheckMetadata[]
  ) => {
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

  const handleSelectByTag = (tag: CheckTag) => {
    const checksWithTag =
      metadata?.checks.filter((c) => c.tags.includes(tag)) || [];
    const newSet = new Set(selectedCheckTypes);
    checksWithTag.forEach((check) => newSet.add(check.checkType));
    setSelectedCheckTypes(newSet);
  };

  const handleConfirm = () => {
    if (selectedCheckTypes.size === 0) {
      return; // Validation prevents this
    }
    onConfirm(Array.from(selectedCheckTypes));
  };

  const hasError = selectedCheckTypes.size === 0;

  // Filter checks by selected tag
  const filteredChecks = useMemo(() => {
    if (!metadata || selectedTag === "all") return metadata?.checks || [];
    return metadata.checks.filter((check) => check.tags.includes(selectedTag));
  }, [metadata, selectedTag]);

  // Category labels
  const categoryLabels: Record<string, string> = {
    TAGS: "Tags",
    DATES_NUMBERS: "Dates & Numbers",
    PUNCTUATION: "Punctuation",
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
            Choose specific quality checks to execute. Select by category or
            filter by tags.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "category" | "tag")}
          className="flex-1 overflow-hidden flex flex-col"
        >
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="category">By Category</TabsTrigger>
            <TabsTrigger value="tag">By Tag</TabsTrigger>
          </TabsList>

          <div className="flex-1 overflow-auto mt-4">
            <TabsContent value="category" className="mt-0 h-full overflow-auto">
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
                              handleToggleCategoryChecks(category, checks)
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
                                className="flex items-start space-x-3 p-2 rounded hover:bg-muted/30"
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
                                  <div className="flex gap-1 mt-1.5">
                                    {check.tags.map((tag) => (
                                      <Badge
                                        key={tag}
                                        variant="outline"
                                        className={`text-xs ${tagColors[tag as CheckTag]}`}
                                      >
                                        {tagLabels[tag as CheckTag]}
                                      </Badge>
                                    ))}
                                  </div>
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
            </TabsContent>

            <TabsContent value="tag" className="mt-0 h-full overflow-auto">
              <div className="space-y-4">
                {/* Tag filter buttons */}
                <div className="flex gap-2 flex-wrap sticky top-0 bg-background pb-2 z-10">
                  <Button
                    type="button"
                    variant={selectedTag === "all" ? "default" : "outline"}
                    size="sm"
                    onClick={() => setSelectedTag("all")}
                  >
                    All ({metadata.checks.length})
                  </Button>
                  {(Object.keys(tagLabels) as CheckTag[]).map((tag) => {
                    const count = checksByTag.get(tag)?.length || 0;
                    return (
                      <Button
                        key={tag}
                        type="button"
                        variant={selectedTag === tag ? "default" : "outline"}
                        size="sm"
                        onClick={() => setSelectedTag(tag)}
                        className={selectedTag === tag ? "" : tagColors[tag]}
                      >
                        {tagLabels[tag]} ({count})
                      </Button>
                    );
                  })}
                </div>

                {/* Quick select by tag */}
                <div className="p-3 border rounded-lg bg-muted/30">
                  <p className="text-sm font-medium mb-2">
                    Quick Select by Tag:
                  </p>
                  <div className="flex gap-2 flex-wrap">
                    {(Object.keys(tagLabels) as CheckTag[]).map((tag) => (
                      <Button
                        key={tag}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleSelectByTag(tag)}
                        className={tagColors[tag]}
                      >
                        Select all {tagLabels[tag]}
                      </Button>
                    ))}
                  </div>
                </div>

                {/* Filtered checks */}
                <div className="space-y-2">
                  {filteredChecks.map((check) => (
                    <div
                      key={check.checkType}
                      className="flex items-start space-x-3 p-3 rounded border hover:bg-muted/30"
                    >
                      <Checkbox
                        id={`tag-${check.checkType}`}
                        checked={selectedCheckTypes.has(check.checkType)}
                        onCheckedChange={() =>
                          handleToggleCheck(check.checkType)
                        }
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 mb-1">
                          <Label
                            htmlFor={`tag-${check.checkType}`}
                            className="text-sm font-medium cursor-pointer"
                          >
                            {check.displayName}
                          </Label>
                          <Badge variant="secondary" className="text-xs">
                            {categoryLabels[check.category]}
                          </Badge>
                        </div>
                        <p className="text-xs text-muted-foreground">
                          {check.description}
                        </p>
                        <div className="flex gap-1 mt-1.5">
                          {check.tags.map((tag) => (
                            <Badge
                              key={tag}
                              variant="outline"
                              className={`text-xs ${tagColors[tag as CheckTag]}`}
                            >
                              {tagLabels[tag as CheckTag]}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </TabsContent>
          </div>
        </Tabs>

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
