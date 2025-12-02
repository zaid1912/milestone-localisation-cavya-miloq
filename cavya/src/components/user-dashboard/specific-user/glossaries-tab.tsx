interface Glossary {
  id: string;
  targetLanguages: string[];
  sourceLanguage: string;
  documentType: string;
  generatedGlossary: string;
  createdAt: string;
  revisionCount: number;
  inputTokens: number;
  outputTokens: number;
  fileUrl: string;
  isMultipleFiles: boolean;
  fileCount: number;
  aiProvider: string;
}

import { useRouter } from "next/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

import { Eye, Text } from "lucide-react";

import { Button } from "@/components/ui/button";
import { formatDate, getGenerationCost } from "@/utils/constants";
import { StyleGuidesAndGlossaryTableSkeleton } from "./Skeletons";

export default function GlossariesTab({
  glossaries,
  loading,
}: {
  glossaries: Glossary[];
  loading: boolean;
}) {
  const router = useRouter();

  const handleRowClick = (glossaryId: string) => {
    router.push(`/usage/details?type=2&id=${glossaryId}`);
  };

  if (loading) {
    return <StyleGuidesAndGlossaryTableSkeleton />;
  }

  return (
    <div className="flex flex-col h-[calc(100vh-220px)] space-y-4">
      <div className="overflow-y-auto border rounded-md bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>AI Provider</TableHead>
              <TableHead className="justify-center align-middle items-center flex">
                Revisions
              </TableHead>
              <TableHead>Created At</TableHead>
              <TableHead>Total Cost</TableHead>
              <TableHead className="justify-center align-middle items-center flex">
                View Details
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {glossaries.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
                  className="text-center py-6 text-muted-foreground"
                >
                  No glossaries found
                </TableCell>
              </TableRow>
            ) : (
              glossaries.map((glossary) => (
                <TableRow key={glossary.id}>
                  <TableCell>
                    {glossary.aiProvider ? glossary.aiProvider : "N/A"}
                  </TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    {glossary.revisionCount > 0 ? (
                      <Button
                        className="px-3"
                        variant="outline"
                        disabled
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Text size={16} className="text-primary" />{" "}
                        {glossary.revisionCount}
                      </Button>
                    ) : (
                      "--"
                    )}
                  </TableCell>
                  <TableCell>{formatDate(glossary.createdAt)}</TableCell>
                  <TableCell>
                    $
                    {getGenerationCost(
                      glossary.inputTokens,
                      glossary.outputTokens
                    ) || "0"}
                  </TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    <Button
                      variant="outline"
                      onClick={() => handleRowClick(glossary.id)}
                    >
                      <Eye size={16} className="text-primary" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
