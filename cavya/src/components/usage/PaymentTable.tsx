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
import { Download, Loader2, Filter, X } from "lucide-react";
import { formatDate } from "@/utils/constants";
import { transactionService } from "@/app/services/activity.service";
import { toast } from "sonner";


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

import { Badge } from "../ui/badge";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "../ui/select";
import { Card, CardContent } from "../ui/card";
import { getTransactionType } from "../shared/TransactionBadge";

// Updated type to match API response
type Transaction = {
  id: number;
  user_id: string;
  user_email: string | null;
  user_name: string | null;
  amount: number;
  credits: number;
  package_name: string | null;
  stripe_session_id: string | null;
  stripe_customer_id: string | null;
  created_at: string;
  status: "pending" | "completed" | "failed" | "refunded";
  payment_method: string;
  invoice_number: string;
};

type FilterOptions = {
  status?: "pending" | "completed" | "failed" | "refunded";
  from_date?: string;
  to_date?: string;
};

export default function PaymentsTableAdmin() {
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [filters, setFilters] = useState<FilterOptions>({});
  const [tempFilters, setTempFilters] = useState<FilterOptions>({});
  const [downloadingId, setDownloadingId] = useState<number | null>(null);

  const pageSize = 15;

  useEffect(() => {
    async function loadTransactions() {
      try {
        setLoading(true);

        // Fetch transactions from the service with filters
        const response = await transactionService.getTransactionsForAll(
          currentPage,
          pageSize,
          filters
        );
        console.log("Fetched transactions:", response);

        setTransactions(response.data);
        setTotalPages(response.totalPages);
        setTotalCount(response.count);
      } catch (error) {
        console.error("Failed to load transactions:", error);
      } finally {
        setLoading(false);
      }
    }

    loadTransactions();
  }, [currentPage, filters]);

  const handleDownloadInvoice = async (
    transactionId: number,
    invoiceNumber: string
  ) => {
    try {
      setDownloadingId(transactionId); 

      const response = await fetch(`/api/invoices/${transactionId}`);

      if (!response.ok) {
        toast.error("Failed to download invoice");
        throw new Error("Failed to download invoice");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement("a");

      link.href = url;
      link.download = `invoice-${invoiceNumber || transactionId}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);

      toast.success("Invoice downloaded successfully");
    } catch (error) {
      toast.error("Failed to download invoice. Please try again.");
      console.error("Error downloading invoice:", error);
    } finally {
      setDownloadingId(null); 
    }
  };

  const handlePageChange = (page: number) => {
    if (page < 1 || page > totalPages) return;
    setCurrentPage(page);
  };

  const applyFilters = () => {
    setFilters(tempFilters);
    setCurrentPage(1); // Reset to first page when applying filters
    setShowFilters(false);
  };

  const clearFilters = () => {
    setFilters({});
    setTempFilters({});
    setCurrentPage(1);
    setShowFilters(false);
  };

  const hasActiveFilters = Object.values(filters).some((value) => value);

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
      {/* Filter Controls */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowFilters(!showFilters)}
            className="flex items-center gap-2"
          >
            <Filter className="w-4 h-4" />
            Filters
            {hasActiveFilters && (
              <Badge variant="secondary" className="ml-1 px-1.5 py-0.5 text-xs">
                {Object.values(filters).filter(Boolean).length}
              </Badge>
            )}
          </Button>
          {hasActiveFilters && (
            <Button
              variant="ghost"
              size="sm"
              onClick={clearFilters}
              className="flex items-center gap-1"
            >
              <X className="w-3 h-3" />
              Clear
            </Button>
          )}
        </div>
        <div className="text-sm text-muted-foreground">
          Total: {totalCount} transactions
        </div>
      </div>

      {/* Filter Panel */}
      {showFilters && (
        <Card>
          <CardContent className="p-4">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="space-y-2">
                <label className="text-sm font-medium">Status</label>
                <Select
                  value={tempFilters.status || "all"}
                  onValueChange={(value) =>
                    setTempFilters((prev) => ({
                      ...prev,
                      status:
                        value === "all"
                          ? undefined
                          : (value as FilterOptions["status"]),
                    }))
                  }
                >
                  <SelectTrigger>
                    <SelectValue placeholder="All statuses" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All statuses</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="pending">Pending</SelectItem>
                    <SelectItem value="failed">Failed</SelectItem>
                    <SelectItem value="refunded">Refunded</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">From Date</label>
                <Input
                  type="date"
                  value={tempFilters.from_date || ""}
                  onChange={(e) =>
                    setTempFilters((prev) => ({
                      ...prev,
                      from_date: e.target.value || undefined,
                    }))
                  }
                />
              </div>

              <div className="space-y-2">
                <label className="text-sm font-medium">To Date</label>
                <Input
                  type="date"
                  value={tempFilters.to_date || ""}
                  onChange={(e) =>
                    setTempFilters((prev) => ({
                      ...prev,
                      to_date: e.target.value || undefined,
                    }))
                  }
                />
              </div>
            </div>

            <div className="flex items-center gap-2 mt-4">
              <Button onClick={applyFilters} size="sm">
                Apply Filters
              </Button>
              <Button
                variant="outline"
                onClick={() => {
                  setTempFilters({});
                  setShowFilters(false);
                }}
                size="sm"
              >
                Cancel
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Table */}
      <div className="overflow-y-auto border rounded-md bg-white">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice #</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Amount</TableHead>
              <TableHead>Credits</TableHead>
              <TableHead>Package</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Payment Method</TableHead>
              <TableHead>Status</TableHead>
              <TableHead>Invoice</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transactions.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={9}
                  className="text-center py-6 text-muted-foreground"
                >
                  No transaction records found
                </TableCell>
              </TableRow>
            ) : (
              transactions.map((transaction, index) => (
                <TableRow key={`${transaction.id}-${index}`} className="h-14">
                  <TableCell className="font-mono text-sm">
                    {transaction.invoice_number}
                  </TableCell>
                  <TableCell>
                    <div className="flex flex-col text-sm">
                      {transaction.user_email}
                    </div>
                  </TableCell>
                  <TableCell>{formatCurrency(transaction.amount)}</TableCell>
                  <TableCell>
                    {getTransactionType("credit", transaction.credits)}
                  </TableCell>
                  <TableCell>
                    <span className="text-sm">
                      {transaction.package_name || "N/A"}
                    </span>
                  </TableCell>
                  <TableCell>{formatDate(transaction.created_at)}</TableCell>
                  <TableCell>{transaction.payment_method}</TableCell>
                  <TableCell>{getStatusBadge(transaction.status)}</TableCell>
                  <TableCell>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="flex items-center gap-2"
                      onClick={() =>
                        handleDownloadInvoice(
                          transaction.id,
                          transaction.invoice_number
                        )
                      }
                      disabled={downloadingId === transaction.id} // Optional: disable while downloading
                    >
                      {downloadingId === transaction.id ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Downloading...
                        </>
                      ) : (
                        <>
                          <Download className="w-4 h-4" />
                          Download
                        </>
                      )}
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
            Showing {transactions.length} of {totalCount} transactions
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
