"use client";

import { useEffect, useState } from "react";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Download, Loader2 } from "lucide-react";
import { formatDate } from "@/utils/constants";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

import { Button } from "../ui/button";
import { useUser } from "@/contexts/UserContext";
import { Badge } from "../ui/badge";
import FileItem from "../shared/FileItem";
import { fileService } from "@/app/services/activity.service";

type FileRecord = {
  file_id: string;
  user_id: string;
  file_name: string;
  file_url: string;
  file_type: string;
  created_at: string;
  updated_at: string;
  processing_time?: number;
  tokens_used?: number;
  file_category: "document" | "image" | "audio" | "code" | "other";
};

export default function FileHistoryTable() {
  const [files, setFiles] = useState<FileRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const { user } = useUser();

  useEffect(() => {
    async function loadFiles() {
      try {
        setLoading(true);

        if (!user?.id) {
          throw new Error("User not logged in");
        }

        const response = await fileService.getUserFiles();

        setFiles(
          response.map((file, index) => ({
            file_id: `${file.file_name}-${index}-${Date.now()}`,
            user_id: user.id,
            file_url: file.file_url,
            file_name: file.file_name,
            file_type: "unknown", // File type is not returned by the API
            created_at: file.created_at,
            updated_at: file.created_at,
            file_category: "document", // Assuming all files are documents
          }))
        );
        setTotalPages(1); // Assuming no pagination from the API
        setTotalCount(response.length);
      } catch (error) {
        console.error("Failed to load files:", error);
      } finally {
        setLoading(false);
      }
    }

    loadFiles();
  }, [currentPage, user?.id]);

  const handleRowClick = (fileUrl: string) => {
    window.open(fileUrl, "_blank");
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

  const getFileExtension = (fileName: string): string => {
    return fileName.split(".").pop()?.toUpperCase() || "";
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
              <TableHead>File Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Uploaded</TableHead>
              <TableHead className="justify-center align-middle items-center flex">
                View File
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {files.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-center py-6 text-muted-foreground"
                >
                  No files found
                </TableCell>
              </TableRow>
            ) : (
              files.map((file) => (
                <TableRow key={file.file_id} className="w-14">
                  <TableCell>
                    <FileItem fileName={file.file_name} />
                  </TableCell>
                  <TableCell>
                    <Badge variant="outline">
                      {getFileExtension(file.file_name)}
                    </Badge>
                  </TableCell>
                  <TableCell>{formatDate(file.created_at)}</TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    <Button
                      variant={"ghost"}
                      size="sm"
                      className="flex items-center gap-2 "
                      onClick={() => handleRowClick(file.file_url)}
                    >
                      <Download className="w-4 h-4" />
                      Download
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
            Showing {files.length} of {totalCount} files
          </div>
          <Pagination className="justify-end">
            <PaginationContent>
              <PaginationItem>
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
                <PaginationItem key={i}>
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

              <PaginationItem>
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
