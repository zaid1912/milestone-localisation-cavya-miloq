"use client";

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
import {
  formatDate,
  getGenerationCost,
  getAIProviderDisplayName,
} from "@/utils/constants";
import { Button } from "@/components/ui/button";
import { StyleGuidesAndGlossaryTableSkeleton } from "./Skeletons";

interface StyleGuide {
  id: string;
  targetLanguages: string[];
  sourceLanguage: string;
  documentType: string;
  client?: string;
  targetAudience?: string;
  generatedText: string;
  createdAt: string;
  revisionCount: number;
  inputTokens: number;
  outputTokens: number;
  isLargeDocument: boolean | null;
  totalChunks: number | null;
  currentProcessedChunks: number | null;
  fileUrl: string;
  isMultipleFiles: boolean;
  fileCount: number;
  aiProvider: string;
}

export default function StyleGuidesTable({
  styleGuides,
  loading,
}: {
  styleGuides: StyleGuide[];
  loading: boolean;
}) {
  const router = useRouter();

  const handleRowClick = (styleGuideId: string) => {
    router.push(`/usage/details?type=1&id=${styleGuideId}`);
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
            {styleGuides.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-center py-6 text-muted-foreground"
                >
                  No style guides found
                </TableCell>
              </TableRow>
            ) : (
              styleGuides.map((guide) => (
                <TableRow key={guide.id}>
                  <TableCell>
                    {getAIProviderDisplayName(guide.aiProvider)}
                  </TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    {guide.revisionCount > 0 ? (
                      <Button
                        className="px-3"
                        variant="outline"
                        disabled
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Text size={16} className="text-primary" />{" "}
                        {guide.revisionCount}
                      </Button>
                    ) : (
                      "--"
                    )}
                  </TableCell>
                  <TableCell>{formatDate(guide.createdAt)}</TableCell>
                  <TableCell>
                    $
                    {getGenerationCost(guide.inputTokens, guide.outputTokens) ||
                      "0"}
                  </TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    <Button
                      variant="outline"
                      onClick={() => handleRowClick(guide.id)}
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
