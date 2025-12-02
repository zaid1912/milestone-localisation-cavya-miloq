import { useState } from "react";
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
import { Loader2 } from "lucide-react";

type CheckCategory =
  | "TAGS"
  | "DATES_NUMBERS"
  | "PUNCTUATION"
  | "CONSISTENCY"
  | "TRANSLATION_MEMORY"
  | "FORMATTING"
  | "OTHER"
  | "TERMINOLOGY";

interface CheckCategorySelectionModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (selectedCategories: CheckCategory[]) => void;
  isRunning: boolean;
}

// Active categories
const ACTIVE_CATEGORIES: CheckCategory[] = [
  "TAGS",
  "DATES_NUMBERS",
  "PUNCTUATION",
  "CONSISTENCY",
  "TRANSLATION_MEMORY",
  "FORMATTING",
  "OTHER",
  "TERMINOLOGY",
];

// Category labels
const categoryLabels: Record<CheckCategory, string> = {
  TAGS: "Tags",
  DATES_NUMBERS: "Dates & Numbers",
  PUNCTUATION: "Punctuation",
  CONSISTENCY: "Consistency",
  TRANSLATION_MEMORY: "Translation Memory",
  FORMATTING: "Formatting",
  OTHER: "Other",
  TERMINOLOGY: "Terminology",
};

// Category descriptions
const categoryDescriptions: Record<CheckCategory, string> = {
  TAGS: "XML/HTML tag consistency between source and target",
  DATES_NUMBERS: "Number formats, dates, and decimal consistency",
  PUNCTUATION: "Punctuation marks and quotation consistency",
  CONSISTENCY: "Same source text should have same translation",
  TRANSLATION_MEMORY: "Checks for consistent translation of repeated phrases",
  FORMATTING: "Whitespace, line breaks, and text formatting",
  OTHER: "URLs, phone numbers, and email addresses",
  TERMINOLOGY: "Terminology compliance (requires term list)",
};

export function CheckCategorySelectionModal({
  open,
  onOpenChange,
  onConfirm,
  isRunning,
}: CheckCategorySelectionModalProps) {
  // Initialize with all categories selected
  const [selectedCategories, setSelectedCategories] = useState<Set<CheckCategory>>(
    new Set(ACTIVE_CATEGORIES)
  );

  // Reset to all selected when modal opens
  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen) {
      setSelectedCategories(new Set(ACTIVE_CATEGORIES));
    }
    onOpenChange(newOpen);
  };

  const handleToggleCategory = (category: CheckCategory) => {
    const newSet = new Set(selectedCategories);
    if (newSet.has(category)) {
      newSet.delete(category);
    } else {
      newSet.add(category);
    }
    setSelectedCategories(newSet);
  };

  const handleSelectAll = () => {
    setSelectedCategories(new Set(ACTIVE_CATEGORIES));
  };

  const handleDeselectAll = () => {
    setSelectedCategories(new Set());
  };

  const handleConfirm = () => {
    if (selectedCategories.size === 0) {
      return; // Validation prevents this
    }
    onConfirm(Array.from(selectedCategories));
  };

  const hasError = selectedCategories.size === 0;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-2xl max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Select Check Categories to Run</DialogTitle>
          <DialogDescription>
            Choose which quality check categories to execute. At least one category must be selected.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Select All / Deselect All buttons */}
          <div className="flex gap-2">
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
          </div>

          {/* Category checkboxes */}
          <div className="space-y-3">
            {ACTIVE_CATEGORIES.map((category) => (
              <div
                key={category}
                className="flex items-start space-x-3 p-3 rounded-lg border hover:bg-muted/50"
              >
                <Checkbox
                  id={category}
                  checked={selectedCategories.has(category)}
                  onCheckedChange={() => handleToggleCategory(category)}
                />
                <div className="flex-1">
                  <Label
                    htmlFor={category}
                    className="text-sm font-medium cursor-pointer"
                  >
                    {categoryLabels[category]}
                  </Label>
                  <p className="text-sm text-muted-foreground mt-1">
                    {categoryDescriptions[category]}
                  </p>
                </div>
              </div>
            ))}
          </div>

          {/* Validation error */}
          {hasError && (
            <p className="text-sm text-destructive">
              Please select at least one category
            </p>
          )}
        </div>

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
              "Run Selected Checks"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
