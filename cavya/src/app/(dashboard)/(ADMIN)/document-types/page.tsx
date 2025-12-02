import DocumentTypeTable from "@/components/document-managements/documentTypeTable";
import { TableSkeleton } from "@/components/prompts/TableSkeleton";
import { Suspense } from "react";

export default function DocumentTypesPage() {
  return (
    <main className="container mx-auto px-0">
      <Suspense fallback={<TableSkeleton />}>
        <DocumentTypeTable />
      </Suspense>
    </main>
  );
}
