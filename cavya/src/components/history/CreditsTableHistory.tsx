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
import { Coins, Loader2 } from "lucide-react";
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
import { creditsService } from "@/app/services/credits.service";
import { transactionService } from "@/app/services/activity.service";
import { getTransactionType } from "../shared/TransactionBadge";

type CreditTransaction = {
  transaction_id: string;
  user_id: string;
  amount: number;
  type: "credit" | "debit";
  reason: string;
  created_at: string;
  reference_id?: string;
  reference_type?: "Glossary" | "Style Guide" | "Analyser" | "Credit";
};

// Utility function for formatting currency

export default function CreditsHistoryTable() {
  const [transactions, setTransactions] = useState<CreditTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [currentPage, setCurrentPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const { user } = useUser();

  const router = useRouter();

  useEffect(() => {
    async function loadTransactions() {
      try {
        setLoading(true);

        // Fetch data using creditsService.getUsageData
        const usageData = await creditsService.getUsageData();

        // Transform glossary usage data into the required format
        const glossaryTransactions: CreditTransaction[] =
          usageData.glossaryUsage.map((item) => ({
            transaction_id: item.id,
            user_id: user?.id || "user123",
            amount: item.credits,
            type: "debit", // Glossary usage is a debit
            reference_type: "Glossary",
            reason: `Glossary - ${item.name}`,
            created_at: item.created_at, // Placeholder, adjust as needed
          }));

        // Transform style guide usage data into the required format
        const styleGuideTransactions: CreditTransaction[] =
          usageData.styleGuideUsage.map((item) => ({
            transaction_id: item.id,
            user_id: user?.id || "user123",
            amount: item.credits,
            reference_type: "Style Guide",
            type: "debit", // Style guide usage is a debit
            reason: `Style Guide - ${item.name}`,
            created_at: item.created_at, // Placeholder, adjust as needed
          }));

        // Transform analyser usage data into the required format
        const analyserTransactions: CreditTransaction[] =
          usageData.analyserUsage.map((item) => ({
            transaction_id: item.id,
            user_id: user?.id || "user123",
            amount: item.credits,
            reference_type: "Analyser",
            type: "debit", // Analyser usage is a debit
            reason: `Analyser - ${item.name}`,
            created_at: item.created_at,
          }));

        // Fetch payment transactions for credit additions
        const paymentResponse = await transactionService.getTransactions(
          currentPage,
          15,
          user?.id || ""
        );
        const paymentTransactions: CreditTransaction[] =
          paymentResponse.data.map((payment) => ({
            transaction_id: payment.payment_id,
            user_id: payment.user_id,
            amount: payment.credits,
            reference_type: "Credit",
            type: "credit", // Payments are credits
            reason: `${payment.package_name}`,
            created_at: payment.created_at,
          }));

        // Combine glossary, style guide, analyser, and payment transactions
        const allTransactions = [
          ...glossaryTransactions,
          ...styleGuideTransactions,
          ...analyserTransactions,
          ...paymentTransactions,
        ];

        // Sort transactions by date - latest first (descending order)
        const sortedTransactions = allTransactions.sort((a, b) => {
          return (
            new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
          );
        });

        setTransactions(sortedTransactions);
        setTotalPages(1); // Adjust based on actual data
        setTotalCount(sortedTransactions.length);
      } catch (error) {
        console.error("Failed to load credit transactions:", error);
      } finally {
        setLoading(false);
      }
    }

    loadTransactions();
  }, [currentPage, user?.id]);

  const handleRowClick = (transaction: CreditTransaction, ID: string) => {
    if (transaction.reference_type === "Glossary") {
      router.push(`history/details?type=2&id=${ID}`);
    } else if (transaction.reference_type === "Style Guide") {
      router.push(`history/details?type=1&id=${ID}`);
    } else if (transaction.reference_type === "Analyser") {
      router.push(`history/details?type=3&id=${ID}`);
    }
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

  const getReferenceTypeBadge = (
    type: "Glossary" | "Style Guide" | "Analyser" | "Credit"
  ) => {
    const styles: Record<string, string> = {
      Glossary: "bg-teal text-primary-foreground hover:bg-teal/80",
      "Style Guide": "bg-coral text-primary-foreground hover:bg-coral/80",
      Analyser: "bg-purple-600 text-primary-foreground hover:bg-purple-600/80",
      Credit: "bg-primary text-primary-foreground hover:bg-primary/80",
    };
    if (type === "Analyser") {
      return <Badge className={styles[type]}>Document Analyser</Badge>;
    }
    return (
      <Badge className={styles[type]}>
        {type.charAt(0).toUpperCase() + type.slice(1)}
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
              <TableHead>Transaction</TableHead>
              <TableHead>Reason</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="justify-center align-middle items-center flex">
                Details
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {transactions.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={6}
                  className="text-center py-6 text-muted-foreground"
                >
                  No credit transactions found
                </TableCell>
              </TableRow>
            ) : (
              transactions.map((transaction, index) => (
                <TableRow key={`${transaction.transaction_id}-${index}`}>
                  <TableCell>
                    {getTransactionType(transaction.type, transaction.amount)}
                  </TableCell>
                  <TableCell>{transaction.reason}</TableCell>
                  <TableCell>
                    {transaction.reference_type &&
                      getReferenceTypeBadge(transaction.reference_type)}
                  </TableCell>

                  <TableCell>{formatDate(transaction.created_at)}</TableCell>
                  <TableCell className="flex flex-1 justify-center">
                    <Button
                      disabled={
                        !transaction.reference_type ||
                        transaction.reference_type === "Credit"
                      }
                      variant="outline"
                      onClick={() =>
                        handleRowClick(transaction, transaction.transaction_id)
                      }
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
