interface Analyser {
  id: string;
  fileName: string;
  generatedText: string;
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
import FileItem from "@/components/shared/FileItem";

export default function AnalysersTab({
  analysers,
  loading,
}: {
  analysers: Analyser[];
  loading: boolean;
}) {
  const router = useRouter();

  const handleRowClick = (analyserId: string) => {
    router.push(`/usage/details?type=3&id=${analyserId}`);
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
              <TableHead>File Name</TableHead>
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
            {analysers.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-center py-6 text-muted-foreground"
                >
                  No analysers found
                </TableCell>
              </TableRow>
            ) : (
              analysers.map((analyser) => (
                <TableRow key={analyser.id}>
                  <TableCell className="max-w-[200px]">
                    <FileItem fileName={analyser.fileName} />
                  </TableCell>
                  <TableCell>
                    {analyser.aiProvider ? analyser.aiProvider : "N/A"}
                  </TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    {analyser.revisionCount > 0 ? (
                      <Button
                        className="px-3"
                        variant="outline"
                        disabled
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Text size={16} className="text-primary" />{" "}
                        {analyser.revisionCount}
                      </Button>
                    ) : (
                      "--"
                    )}
                  </TableCell>
                  <TableCell>{formatDate(analyser.createdAt)}</TableCell>
                  <TableCell>
                    $
                    {getGenerationCost(
                      analyser.inputTokens,
                      analyser.outputTokens
                    ) || "0"}
                  </TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    <Button
                      variant="outline"
                      onClick={() => handleRowClick(analyser.id)}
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