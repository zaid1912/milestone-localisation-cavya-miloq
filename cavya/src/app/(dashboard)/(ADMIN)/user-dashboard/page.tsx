import { TableSkeleton } from "@/components/prompts/TableSkeleton";
import { UserDashboard } from "@/components/user-dashboard/user-dashboard";
import { Suspense } from "react";

export default function Home() {
  return (
    <main className="container mx-auto">
      <Suspense fallback={<TableSkeleton />}>
        <UserDashboard />
      </Suspense>
    </main>
  );
}
