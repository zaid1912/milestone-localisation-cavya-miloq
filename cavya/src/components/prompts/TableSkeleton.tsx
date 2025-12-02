import { Skeleton } from "@/components/ui/skeleton";
import { Card, CardContent, CardHeader } from "@/components/ui/card";

export function TableSkeleton() {
  return (
    <div className="space-y-4">
      <Card>
        <CardHeader className="pb-3">
          <div className="flex items-center justify-between">
            <Skeleton className="h-8 w-[250px]" />
            <Skeleton className="h-10 w-64" />
          </div>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <div key={index} className="border rounded-lg p-4">
                <div className="flex flex-col md:flex-row gap-4">
                  <div className="md:w-1/4">
                    <Skeleton className="h-5 w-[180px] mb-2" />
                    <Skeleton className="h-4 w-20 rounded-full" />
                  </div>
                  <div className="md:w-2/3 border-l pl-4">
                    <div className="space-y-2">
                      <Skeleton className="h-4 w-[90%]" />
                      <Skeleton className="h-4 w-[70%]" />
                      <Skeleton className="h-4 w-[85%]" />
                    </div>
                  </div>
                  <div className="md:w-1/12 flex md:flex-col gap-2 justify-end md:items-end">
                    <Skeleton className="h-9 w-9 rounded-md" />
                    <Skeleton className="h-9 w-9 rounded-md" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </CardContent>
      </Card>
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
