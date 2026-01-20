import { Suspense } from "react";
import { TableSkeleton } from "@/components/prompts/TableSkeleton";
import UsersDashboard from "@/components/shared/Usersdashboard";
import { ArrowRight } from "lucide-react";

export default function UsersPage() {
  return (
    <main className="container mx-auto">
      <h1 className="text-2xl font-bold mb-2">Your Activity</h1>
      <h3 className="text-lg font-medium mb-2">
        Your QA activity is available under CavyaQA
        <span>
          <ArrowRight className="inline h-4 w-4 ml-1 mr-1" />
        </span>
        Projects
      </h3>
      <Suspense fallback={<TableSkeleton />}>
        <UsersDashboard adminView={false} />
      </Suspense>
    </main>
  );
}
