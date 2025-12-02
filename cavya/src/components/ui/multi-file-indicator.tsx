import type * as React from "react";
import { cn } from "@/lib/utils";

interface MultiFileIndicatorProps extends React.HTMLAttributes<HTMLDivElement> {
  /**
   * The number of files to display in the indicator
   */
  count: number;
  /**
   * Optional maximum count to display before showing a "+" suffix
   */
  maxDisplay?: number;
}

export function MultiFileIndicator({
  count,
  maxDisplay = 99,
  className,
  ...props
}: MultiFileIndicatorProps) {
  // Format the count to show "99+" if it exceeds maxDisplay
  const displayCount = count > maxDisplay ? `${maxDisplay}+` : count.toString();

  // Don't render anything if count is 0
  if (count === 0) return null;

  return (
    <div
      className={cn(
        "inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground",
        className
      )}
      {...props}
    >
      {displayCount}
    </div>
  );
}
