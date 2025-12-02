import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import {generateInvoiceNumber} from "@/utils/constants";

// Define transaction status type to match the client component
type TransactionStatus = "pending" | "completed" | "failed" | "refunded";

// Define transaction type based on your database schema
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
  status: TransactionStatus;
  payment_method: string;
  invoice_number: string;
};

export async function GET(req: NextRequest) {
  try {
    const supabase = createAdminClient();

    // Get query parameters
    const url = new URL(req.url);
    const page = parseInt(url.searchParams.get("page") || "1");
    const pageSize = parseInt(url.searchParams.get("pageSize") || "15");

    // Optional: Add filtering options for admin view
    const statusFilter = url.searchParams.get("status");
    const searchUserId = url.searchParams.get("search_user_id");
    const fromDate = url.searchParams.get("from_date");
    const toDate = url.searchParams.get("to_date");

    // Calculate pagination
    const startRow = (page - 1) * pageSize;

    // Build query for counting transactions using the view
    let countQuery = supabase
      .from("transactions_with_users")
      .select("*", { count: "exact", head: true });

    // Build query for fetching transactions using the view
    let transactionsQuery = supabase
      .from("transactions_with_users")
      .select("*")
      .order("created_at", { ascending: false });

    // Apply filters if provided
    if (statusFilter) {
      if (statusFilter === "pending") {
        countQuery = countQuery
          .not("stripe_session_id", "is", null)
          .is("stripe_customer_id", null);
        transactionsQuery = transactionsQuery
          .not("stripe_session_id", "is", null)
          .is("stripe_customer_id", null);
      } else if (statusFilter === "completed") {
        countQuery = countQuery.not("stripe_customer_id", "is", null);
        transactionsQuery = transactionsQuery.not(
          "stripe_customer_id",
          "is",
          null
        );
      }
    }

    if (searchUserId) {
      countQuery = countQuery.eq("user_id", searchUserId);
      transactionsQuery = transactionsQuery.eq("user_id", searchUserId);
    }

    if (fromDate) {
      countQuery = countQuery.gte("created_at", fromDate);
      transactionsQuery = transactionsQuery.gte("created_at", fromDate);
    }

    if (toDate) {
      countQuery = countQuery.lte("created_at", toDate);
      transactionsQuery = transactionsQuery.lte("created_at", toDate);
    }

    // Get transactions count for pagination
    const { count, error: countError } = await countQuery;

    if (countError) {
      console.error("Error fetching transactions count:", countError);
      return NextResponse.json(
        { error: "Failed to fetch transactions" },
        { status: 500 }
      );
    }

    // Fetch transactions with pagination
    const { data: transactions, error } = await transactionsQuery.range(
      startRow,
      startRow + pageSize - 1
    );

    if (error) {
      console.error("Error fetching transactions:", error);
      return NextResponse.json(
        { error: "Failed to fetch transactions" },
        { status: 500 }
      );
    }

    // Transform database records to match the client expected format
    const formattedTransactions = (transactions || []).map(
      (transaction): Transaction => {
        // Convert cents to dollars for display
        const amountInDollars = transaction.amount;

        // Generate an invoice number based on creation date and ID
        const date = new Date(transaction.created_at);
        const invoiceNumber = generateInvoiceNumber(date, transaction.id);

        // Determine status
        let status: TransactionStatus = "completed";
        if (transaction.stripe_session_id && !transaction.stripe_customer_id) {
          status = "pending";
        }

        return {
          id: transaction.id,
          user_id: transaction.user_id,
          user_email: transaction.user_email,
          user_name: transaction.user_name,
          amount: amountInDollars,
          credits: transaction.credits,
          package_name: transaction.package_name,
          stripe_session_id: transaction.stripe_session_id,
          stripe_customer_id: transaction.stripe_customer_id,
          created_at: transaction.created_at,
          status: status,
          payment_method: "Credit Card",
          invoice_number: invoiceNumber,
        };
      }
    );

    // Calculate total pages
    const totalPages = Math.ceil((count || 0) / pageSize);

    // Return the response with pagination metadata
    return NextResponse.json({
      data: formattedTransactions,
      count: count || 0,
      page,
      pageSize,
      totalPages,
      filters: {
        status: statusFilter,
        searchUserId: searchUserId,
        fromDate: fromDate,
        toDate: toDate,
      },
    });
  } catch (e) {
    console.error("Unexpected error in transactions route:", e);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
