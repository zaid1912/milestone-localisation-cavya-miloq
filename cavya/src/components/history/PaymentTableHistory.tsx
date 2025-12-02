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
import { transactionService } from "@/app/services/activity.service";

// Utility function for formatting currency
const formatCurrency = (amount: number | bigint, currency = "USD") => {
  return new Intl.NumberFormat("en-US", {
    style: "currency",
    currency: currency,
  }).format(amount);
};

import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

import { useUser } from "@/contexts/UserContext";
import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { getTransactionType } from "../shared/TransactionBadge";

type Payment = {
  id: number;
  payment_id: string;
  user_id: string;
  amount: number;
  credits: number;
  currency: string;
  status: "pending" | "completed" | "failed" | "refunded";
  payment_method: string;
  description: string;
  created_at: string;
  updated_at: string;
  invoice_number: string;
};

export default function PaymentsTableHistory() {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const { user } = useUser();

  const pageSize = 15;

  useEffect(() => {
    async function loadPayments() {
      try {
        setLoading(true);

        // Fetch payments from the service
        const response = await transactionService.getTransactions(
          currentPage,
          pageSize,
          user?.id || ""
        );

        setPayments(response.data);
        setTotalPages(response.totalPages);
        setTotalCount(response.count);
      } catch (error) {
        console.error("Failed to load payments:", error);
      } finally {
        setLoading(false);
      }
    }

    loadPayments();
  }, [currentPage, user?.id]);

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

  const getStatusBadge = (
    status: "pending" | "completed" | "failed" | "refunded"
  ) => {
    const statusStyles: Record<typeof status, string> = {
      completed: "bg-teal text-primary-foreground hover:bg-teal/90",
      pending: "bg-muted text-yellow-300 hover:bg-muted/40",
      failed:
        "bg-destructive text-destructive-foreground hover:bg-destructive/90",
      refunded: "bg-coral text-primary-foreground hover:bg-coral/80",
    };

    return (
      <Badge className={statusStyles[status] + " cursor-default"}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    );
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
              <TableHead>Invoice #</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Credits</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Payment Method</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Invoice</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {payments.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-center py-6 text-muted-foreground"
                >
                  No payment records found
                </TableCell>
              </TableRow>
            ) : (
              payments.map((payment, index) => (
                <TableRow
                  key={`${payment.payment_id}-${index}`}
                  className="h-14"
                >
                  <TableCell>{payment.invoice_number}</TableCell>
                  <TableCell>
                    {formatCurrency(payment.amount, payment.currency)}
                  </TableCell>
                  <TableCell>
                    {getTransactionType("credit", payment.credits)}
                  </TableCell>
                  <TableCell>{formatDate(payment.created_at)}</TableCell>
                  <TableCell>{payment.payment_method}</TableCell>
                  <TableCell>{getStatusBadge(payment.status)}</TableCell>
                  <TableCell>
                    <Button
                      variant={"ghost"}
                      size="sm"
                      className="flex items-center gap-2 "
                      onClick={() =>
                        window.open(
                          `/api/invoices/${payment?.id}`,
                          "_blank"
                        )
                      }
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
            Showing {payments.length} of {totalCount} payments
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
