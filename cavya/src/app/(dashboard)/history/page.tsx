import { Suspense } from "react";
import { TableSkeleton } from "@/components/prompts/TableSkeleton";
import UsersDashboard from "@/components/shared/Usersdashboard";

export default function UsersPage() {
  return (
    <main className="container mx-auto">
      <h1 className="text-2xl font-bold mb-6">Your Activity</h1>
      <Suspense fallback={<TableSkeleton />}>
        <UsersDashboard adminView={false} />
      </Suspense>
    </main>
  );
}
