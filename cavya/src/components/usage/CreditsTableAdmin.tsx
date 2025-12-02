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
import { Loader2, FileText, Palette, Coins, Search } from "lucide-react";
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
import { Badge } from "../ui/badge";
import { creditsService } from "@/app/services/credits.service";
import { getTransactionType } from "../shared/TransactionBadge";

type UsageDetail = {
  id: string;
  name: string;
  credits: number;
  used_at: string;
  user_id: string;
  user_email: string;
  user_name?: string;
  type: "glossary" | "style_guide" | "analyser";
};

export default function AdminCreditsUsageTable() {
  const [data, setData] = useState<UsageDetail[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const router = useRouter();
  const fetchCreditsUsage = async (page: number = 1) => {
    try {
      setLoading(true);

      const result = await creditsService.getAllUsageData({
        page,
        pageSize: 15,
      });

      setData(result.data);
      setCurrentPage(result.pagination.page);
      setTotalPages(result.pagination.totalPages);
      setTotalCount(result.pagination.totalCount);
    } catch (error) {
      console.error("Failed to load credits usage data:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchCreditsUsage();
  }, []);

  const handlePageChange = (page: number) => {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
    fetchCreditsUsage(page);
  };

  const handleRowClick = (item: UsageDetail) => {
    router.push(`user-dashboard/${item.user_id}`);
  };

  const getTypebadge = (type: "glossary" | "style_guide" | "analyser") => {
    const config = {
      glossary: {
        label: "Glossary",
        className: "bg-teal text-white hover:bg-teal/80",
        icon: <FileText className="w-3 h-3 mr-1" />,
      },
      style_guide: {
        label: "Style Guide",
        className: "bg-coral text-white hover:bg-coral/80",
        icon: <Palette className="w-3 h-3 mr-1" />,
      },
      analyser: {
        label: "Document Analyser",
        className: "bg-purple-600 text-white hover:bg-purple-600/80",
        icon: <Search className="w-3 h-3 mr-1" />,
      },
    };

    const { label, className } = config[type];

    return <Badge className={className}>{label}</Badge>;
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

      if (currentPage <= 2) {
        end = Math.min(totalPages - 1, maxPagesToShow - 1);
      } else if (currentPage >= totalPages - 1) {
        start = Math.max(2, totalPages - maxPagesToShow + 2);
      }

      if (start > 2) {
        pages.push(-1);
      }

      for (let i = start; i <= end; i++) {
        pages.push(i);
      }

      if (end < totalPages - 1) {
        pages.push(-2);
      }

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
    <div className="space-y-6">
      {/* Table */}
      <div className="flex flex-col h-[calc(100vh-180px)] space-y-4">
        <div className="overflow-y-auto border rounded-md bg-white">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>User</TableHead>
                <TableHead>Credits Used</TableHead>
                <TableHead>Type</TableHead>
                <TableHead>Date Used</TableHead>
                <TableHead className="text-center">Actions</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {data.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={5}
                    className="text-center py-8 text-muted-foreground"
                  >
                    No credit usage data found
                  </TableCell>
                </TableRow>
              ) : (
                data.map((item, index) => (
                  <TableRow
                    key={`${item.id}-${item.user_id}-${index}`}
                    className="hover:bg-muted/50 cursor-pointer"
                    onClick={() => handleRowClick(item)}
                  >
                    <TableCell>
                      <div className="space-y-1">
                        <div className="font-medium">{item.user_email}</div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <span className="font-medium">
                          {getTransactionType("debit", item.credits)}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell>{getTypebadge(item.type)}</TableCell>
                    <TableCell>{formatDate(item.used_at)}</TableCell>
                    <TableCell className="flex flex-1 justify-center">
                      <Button
                        variant="outline"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleRowClick(item);
                        }}
                      >
                        <Coins size={16} className="text-primary" />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div className="flex items-start gap-3 lg:gap-0 lg:items-center justify-between flex-col lg:flex-row">
            <div className="text-sm text-nowrap text-muted-foreground">
              Showing {data.length} of {totalCount} records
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
