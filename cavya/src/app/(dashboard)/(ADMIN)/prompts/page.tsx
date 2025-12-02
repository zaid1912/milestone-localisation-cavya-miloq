import { Suspense } from "react";
import PromptTable from "@/components/prompts/PromptTable";
import { TableSkeleton } from "@/components/prompts/TableSkeleton";

export default function Home() {
  return (
    <main className="container mx-auto px-0">
      <Suspense fallback={<TableSkeleton />}>
        <PromptTable />
      </Suspense>
    </main>
  );
}
