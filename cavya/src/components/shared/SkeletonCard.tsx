import { Skeleton } from "@/components/ui/skeleton";


const SkeletonCard = () => {
  return (
    <div className="space-y-4">
    <div className="flex justify-between items-center mb-3">
      <Skeleton className="h-7 w-48" />
      <Skeleton className="h-8 w-32" />
    </div>
    <div className="space-y-4">
      <Skeleton className="h-[150px] w-full rounded-xl" />
      <Skeleton className="h-4 w-2/3" />
      <Skeleton className="h-4 w-5/6" />
    </div>
  </div>
  );
};
export default SkeletonCard;