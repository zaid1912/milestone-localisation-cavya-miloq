import { AlertTriangle, Check } from "lucide-react";

interface TagListProps {
  text: string;
  isEditing?: boolean;
}

export function TagList({ text, isEditing = false }: TagListProps) {
  // Check for EXTRACTION_CRITERIA tag pair
  const extractionCriteriaRegex =
    /<EXTRACTION_CRITERIA>[\s\S]*?<\/EXTRACTION_CRITERIA>/;
  const hasExtractionCriteria = extractionCriteriaRegex.test(text);

  if (!isEditing) {
    // When not editing, show the required tag
    return (
      <div className="space-y-1">
        <div className="inline-flex items-center rounded-md bg-muted px-2 py-1 text-xs font-medium mr-1 mb-1">
          EXTRACTION_CRITERIA
        </div>
      </div>
    );
  }

  // When editing, show whether the EXTRACTION_CRITERIA tag is present
  return (
    <div className="space-y-3">
      <div className="text-sm font-medium">Required Tags</div>

      {hasExtractionCriteria ? (
        <div className="text-sm text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-950/30 rounded-md px-3 py-2 flex items-center">
          <Check className="h-4 w-4 mr-2" />
          &lt;EXTRACTION_CRITERIA&gt; tag is present
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2 bg-red-50 dark:bg-red-950/30 rounded-md px-3 py-2">
            <div className="text-sm text-destructive font-medium flex items-center">
              <AlertTriangle className="h-4 w-4 mr-2" />
              Missing required tag:
            </div>
            <div className="space-y-1">
              <div className="inline-flex items-center rounded-md bg-destructive/10 text-destructive px-2 py-1 text-xs font-medium mr-1 mb-1">
                &lt;EXTRACTION_CRITERIA&gt; ... &lt;/EXTRACTION_CRITERIA&gt;
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
