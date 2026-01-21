"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  getFileNamesByGlossaryId,
  getGlossaries,
} from "@/lib/actions/glossary-actions";
import {
  formatDate,
  getGenerationCost,
  getAIProviderDisplayName,
} from "@/utils/constants";
import { Eye, Loader2, Text } from "lucide-react";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import { Button } from "../ui/button";
import GroupedFileItem from "../shared/GroupedFileItem";
import { formatFileSize } from "@/lib/utils";

type Glossary = {
  id: string;
  glossary_id?: string;
  user_id: string;
  email: string;
  file_name: string;
  file_type: string;
  created_at: string;
  ai_provider: string;
  revision_count: number;
  input_tokens: number;
  output_tokens: number;
  is_multiple_files: boolean;
  file_count: number;
  total_file_size: number;
};

type PaginatedResponse = {
  data: Glossary[];
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export default function GlossariesTable() {
  const [glossaries, setGlossaries] = useState<Glossary[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [fileNamesByGlossaryId, setFileNamesByGlossaryId] = useState<
    Record<string, string[]>
  >({});
  const pageSize = 15;
  const router = useRouter();

  useEffect(() => {
    async function loadGlossaries() {
      try {
        setLoading(true);
        const response = (await getGlossaries(
          currentPage,
          pageSize,
        )) as PaginatedResponse;
        console.log("glossaries", response.data);
        setGlossaries(response.data);
        setTotalPages(response.totalPages);
        setTotalCount(response.count);

        // Load all file names grouped by style guide ID
        const groupedFiles = await getFileNamesByGlossaryId();
        setFileNamesByGlossaryId(groupedFiles);
      } catch (error) {
        console.error("Failed to load glossaries:", error);
      } finally {
        setLoading(false);
      }
    }

    loadGlossaries();
  }, [currentPage]);

  const handleRowClick = (glossaryId: string) => {
    router.push(`/usage/details?type=2&id=${glossaryId}`);
  };

  const handlePageChange = (page: number) => {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
  };

  // Generate page numbers to display
  const getPageNumbers = () => {
    const pages = [];
    const maxPagesToShow = 5;

    if (totalPages <= maxPagesToShow) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);

      let start = Math.max(2, currentPage - 1);
      let end = Math.min(totalPages - 1, currentPage + 1);

      // Adjust if we're at the beginning or end
      if (currentPage <= 2) {
        end = Math.min(totalPages - 1, maxPagesToShow - 1);
      } else if (currentPage >= totalPages - 1) {
        start = Math.max(2, totalPages - maxPagesToShow + 2);
      }

      // Add ellipsis if needed
      if (start > 2) {
        pages.push(-1); // -1 represents ellipsis
      }

      // Add middle pages
      for (let i = start; i <= end; i++) {
        pages.push(i);
      }

      // Add ellipsis if needed
      if (end < totalPages - 1) {
        pages.push(-2); // -2 represents ellipsis
      }

      // Always show last page
      if (totalPages > 1) {
        pages.push(totalPages);
      }
    }

    return pages;
  };

  // Get file names for a style guide
  const getFileNamesForGlossary = (glossary: Glossary): string[] => {
    if (!glossary.is_multiple_files) {
      return [glossary.file_name];
    }

    const fileNames =
      fileNamesByGlossaryId[glossary.glossary_id || glossary.id];
    if (!fileNames || fileNames.length === 0) {
      return [glossary.file_name]; // Fallback to original file name
    }

    return fileNames;
  };

  if (loading && currentPage === 1) {
    return (
      <div className="flex justify-center items-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-[calc(100vh-180px)] space-y-4">
      <div className="overflow-y-auto border rounded-md bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>User</TableHead>
              <TableHead>File Name</TableHead>
              <TableHead>File(s) Size</TableHead>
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
                  colSpan={8}
                  className="text-center py-6 text-muted-foreground"
                >
                  No glossaries found
                </TableCell>
              </TableRow>
            ) : (
              glossaries.map((glossary) => (
                <TableRow key={glossary.id}>
                  <TableCell className="font-medium">
                    {glossary?.email}
                  </TableCell>
                  <TableCell className="max-w-[250px]">
                    <GroupedFileItem
                      fileName={glossary.file_name}
                      filenames={getFileNamesForGlossary(glossary)}
                      length={25}
                    />{" "}
                  </TableCell>
                  <TableCell>
                    {formatFileSize(glossary.total_file_size)}
                  </TableCell>
                  <TableCell>
                    {getAIProviderDisplayName(glossary.ai_provider)}
                  </TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    {glossary.revision_count > 0 ? (
                      <Button
                        className="px-3"
                        variant="outline"
                        disabled
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Text size={16} className="text-primary" />{" "}
                        {glossary.revision_count}
                      </Button>
                    ) : (
                      "--"
                    )}
                  </TableCell>
                  <TableCell>{formatDate(glossary.created_at)}</TableCell>
                  <TableCell>
                    $
                    {getGenerationCost(
                      glossary.input_tokens,
                      glossary.output_tokens,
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

      {totalPages > 1 && (
        <div className="flex items-start gap-3 lg:gap-0 lg:items-center justify-between flex-col lg:flex-row">
          <div className="text-sm text-nowrap text-muted-foreground">
            Showing {glossaries.length} of {totalCount} entries
          </div>
          <Pagination className="justify-end">
            <PaginationContent>
              <PaginationItem className="cursor-pointer">
                <PaginationPrevious
                  onClick={
                    currentPage > 1
                      ? () => handlePageChange(currentPage - 1)
                      : undefined
                  }
                  isActive={currentPage > 1}
                />
              </PaginationItem>

              {getPageNumbers().map((page, i) => (
                <PaginationItem key={i} className="cursor-pointer">
                  {page === -1 || page === -2 ? (
                    <PaginationEllipsis />
                  ) : (
                    <PaginationLink
                      isActive={page === currentPage}
                      onClick={() => handlePageChange(page)}
                    >
                      {page}
                    </PaginationLink>
                  )}
                </PaginationItem>
              ))}

              <PaginationItem className="cursor-pointer">
                <PaginationNext
                  onClick={
                    currentPage < totalPages
                      ? () => handlePageChange(currentPage + 1)
                      : undefined
                  }
                  isActive={currentPage < totalPages}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        </div>
      )}
    </div>
  );
}

function PaginationEllipsis() {
  return (
    <span className="flex h-9 w-9 items-center justify-center">
      <span className="text-muted-foreground">...</span>
    </span>
  );
}
