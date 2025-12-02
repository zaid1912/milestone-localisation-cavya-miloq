import { AlertTriangle, Check } from "lucide-react";
import { extractTags, validateRequiredTags } from "@/lib/data";

interface TagListProps {
  text: string;
  requiredTags: string[];
  isEditing?: boolean;
}

export function TagList({ text, requiredTags, isEditing = false }: TagListProps) {
  const { isValid, missingTags } = validateRequiredTags(text, requiredTags);
  const usedTags = extractTags(text);

  if (!isEditing) {
    // When not editing, show all required tags
    return (
      <div className="space-y-1">
        {requiredTags.map((tag, index) => (
          <div
            key={index}
            className="inline-flex items-center rounded-md bg-muted px-2 py-1 text-xs font-medium mr-1 mb-1"
          >
            &lt;{tag}&gt;
          </div>
        ))}
      </div>
    );
  }

  // When editing, show tag validation status
  return (
    <div className="space-y-3">
      <div className="text-sm font-medium">Required Tags</div>

      {requiredTags.length === 0 ? (
        <div className="text-sm text-muted-foreground">
          No required tags for this prompt
        </div>
      ) : isValid ? (
        <div className="text-sm text-green-600 dark:text-green-400 bg-green-50 dark:bg-green-950/30 rounded-md px-3 py-2 flex items-center">
          <Check className="h-4 w-4 mr-2" />
          All required tags are present
        </div>
      ) : (
        <div className="space-y-4">
          <div className="space-y-2 bg-red-50 dark:bg-red-950/30 rounded-md px-3 py-2">
            <div className="text-sm text-destructive font-medium flex items-center">
              <AlertTriangle className="h-4 w-4 mr-2" />
              Missing required tags:
            </div>
            <div className="space-y-1">
              {missingTags.map((tag, index) => (
                <div
                  key={index}
                  className="inline-flex items-center rounded-md bg-destructive/10 text-destructive px-2 py-1 text-xs font-medium mr-1 mb-1"
                >
                  &lt;{tag}&gt; ... &lt;/{tag}&gt;
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {isEditing && usedTags.length > 0 && (
        <div className="space-y-2">
          <div className="text-sm font-medium">Tags Found in Prompt</div>
          <div className="space-y-1">
            {usedTags.map((tag, index) => (
              <div
                key={index}
                className={`inline-flex items-center rounded-md px-2 py-1 text-xs font-medium mr-1 mb-1 ${
                  requiredTags.includes(tag)
                    ? "bg-green-100 text-green-800 dark:bg-green-950/30 dark:text-green-400"
                    : "bg-blue-100 text-blue-800 dark:bg-blue-950/30 dark:text-blue-400"
                }`}
              >
                &lt;{tag}&gt;
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
