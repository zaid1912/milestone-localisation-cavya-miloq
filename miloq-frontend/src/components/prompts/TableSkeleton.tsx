import { Skeleton } from "@/components/ui/skeleton";

export function TableSkeleton() {
  return (
    <div className="space-y-4 px-4 sm:px-6 max-w-full overflow-hidden">
      <div className="space-y-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <div key={index} className="border rounded-lg p-3 sm:p-4 min-w-0">
            <div className="flex flex-col gap-3 sm:gap-4">
              {/* Header skeleton */}
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-2">
                <div className="min-w-0 flex-1">
                  <Skeleton className="h-5 w-full max-w-[180px] mb-2" />
                  <Skeleton className="h-4 w-20 rounded-full" />
                </div>
                {/* Actions skeleton */}
                <div className="flex flex-row gap-2 shrink-0">
                  <Skeleton className="h-8 w-8 rounded-md" />
                  <Skeleton className="h-8 w-8 rounded-md" />
                </div>
              </div>

              {/* Content skeleton */}
              <div className="border-t pt-3 min-w-0">
                <div className="space-y-2">
                  <Skeleton className="h-4 w-full max-w-[90%]" />
                  <Skeleton className="h-4 w-full max-w-[70%]" />
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function PromptRowSkeleton() {
  return (
    <div className="space-y-2">
      <Skeleton className="h-4 w-[90%]" />
      <Skeleton className="h-4 w-[70%]" />
    </div>
  );
}
