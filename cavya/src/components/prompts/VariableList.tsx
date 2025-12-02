interface VariableListProps {
  text: string;
  requiredVariables: string[];
  isEditing?: boolean;
}

export function VariableList({
  text,
  requiredVariables,
  isEditing = false,
}: VariableListProps) {
  // Extract all ${} variables from the text
  const usedVariables =
    text.match(/\$\{([^}]+)\}/g)?.map((v) => v.slice(2, -1)) || [];

  if (!isEditing) {
    // When not editing, show all required variables
    return (
      <div className="space-y-1">
        {requiredVariables.map((variable, index) => (
          <div
            key={index}
            className="inline-flex items-center rounded-md bg-muted px-2 py-1 text-xs font-medium mr-1 mb-1"
          >
            ${"{"}
            {variable}
            {"}"}
          </div>
        ))}
      </div>
    );
  }

  // When editing, show missing variables
  const missingVariables = requiredVariables.filter(
    (v) => !usedVariables.includes(v)
  );

  if (missingVariables.length === 0) {
    return (
      <div className="text-sm text-green-600 dark:text-green-400">
        All required variables are present
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="text-sm text-destructive font-medium">
        Missing required variables:
      </div>
      <div className="space-y-1">
        {missingVariables.map((variable, index) => (
          <div
            key={index}
            className="inline-flex items-center rounded-md bg-destructive/10 text-destructive px-2 py-1 text-xs font-medium mr-1 mb-1"
          >
            ${"{"}
            {variable}
            {"}"}
          </div>
        ))}
      </div>
    </div>
  );
}
