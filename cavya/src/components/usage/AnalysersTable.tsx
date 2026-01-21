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
  getFileNamesByAnalyserId,
  getAnalysers,
} from "@/lib/actions/analyser-actions";
import { Eye, Loader2, Text } from "lucide-react";
import {
  formatDate,
  getGenerationCost,
  getAIProviderDisplayName,
} from "@/utils/constants";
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

type Analyser = {
  analyser_id: string;
  user_id: string;
  ai_provider: string;
  email: string;
  name: string;
  file_name: string;
  file_type: string;
  created_at: string;
  revision_count: number;
  input_tokens: number;
  output_tokens: number;
  is_multiple_files: boolean;
  file_count: number;
  total_file_size: number;
};

type PaginatedResponse = {
  data: Analyser[];
  count: number;
  page: number;
  pageSize: number;
  totalPages: number;
};

export default function AnalysersTable() {
  const [analysers, setAnalysers] = useState<Analyser[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [fileNamesByAnalyserId, setFileNamesByAnalyserId] = useState<
    Record<string, string[]>
  >({});

  const pageSize = 15;
  const router = useRouter();

  useEffect(() => {
    async function loadAnalysers() {
      try {
        setLoading(true);
        const response = (await getAnalysers(
          currentPage,
          pageSize,
        )) as PaginatedResponse;

        setAnalysers(response.data);
        setTotalPages(response.totalPages);
        setTotalCount(response.count);

        // Load all file names grouped by analyser ID
        const groupedFiles = await getFileNamesByAnalyserId();
        setFileNamesByAnalyserId(groupedFiles);
      } catch (error) {
        console.error("Failed to load analysers:", error);
      } finally {
        setLoading(false);
      }
    }

    loadAnalysers();
  }, [currentPage]);

  const handleRowClick = (analyserId: string) => {
    router.push(`/usage/details?type=3&id=${analyserId}`);
  };

  const handlePageChange = (page: number) => {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
  };

  // Get file names for an analyser
  const getFileNamesForAnalyser = (analyser: Analyser): string[] => {
    if (!analyser.is_multiple_files) {
      return [analyser.file_name];
    }

    const fileNames = fileNamesByAnalyserId[analyser.analyser_id];
    if (!fileNames || fileNames.length === 0) {
      return [analyser.file_name]; // Fallback to original file name
    }

    return fileNames;
  };

  // Generate page numbers to display
  const getPageNumbers = () => {
    const pages = [];
    const maxPagesToShow = 5;

    if (totalPages <= maxPagesToShow) {
      // Show all pages if there are fewer than maxPagesToShow
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      // Always show first page
      pages.push(1);

      // Calculate start and end of page range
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
              <TableHead>File Name(s)</TableHead>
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
            {analysers.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={8}
                  className="text-center py-6 text-muted-foreground"
                >
                  No analysers found
                </TableCell>
              </TableRow>
            ) : (
              analysers.map((analyser) => (
                <TableRow key={analyser.analyser_id}>
                  <TableCell className="font-medium">
                    {analyser?.email}
                  </TableCell>
                  <TableCell className="max-w-[250px]">
                    <GroupedFileItem
                      fileName={analyser.file_name}
                      filenames={getFileNamesForAnalyser(analyser)}
                      length={25}
                    />
                  </TableCell>
                  <TableCell>
                    {formatFileSize(analyser.total_file_size)}
                  </TableCell>
                  <TableCell>
                    {getAIProviderDisplayName(analyser.ai_provider)}
                  </TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    {analyser.revision_count > 0 ? (
                      <Button
                        className="px-3"
                        variant="outline"
                        disabled
                        onClick={(e) => e.stopPropagation()}
                      >
                        <Text size={16} className="text-primary" />{" "}
                        {analyser.revision_count}
                      </Button>
                    ) : (
                      "--"
                    )}
                  </TableCell>
                  <TableCell>{formatDate(analyser.created_at)}</TableCell>
                  <TableCell>
                    $
                    {getGenerationCost(
                      analyser.input_tokens,
                      analyser.output_tokens,
                    ) || "0"}
                  </TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    <Button
                      variant="outline"
                      onClick={() => handleRowClick(analyser.analyser_id)}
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
            Showing {analysers.length} of {totalCount} entries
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
