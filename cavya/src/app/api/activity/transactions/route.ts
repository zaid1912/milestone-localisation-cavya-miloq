import { NextRequest, NextResponse } from "next/server";
import { createAdminClient } from "@/utils/supabase/admin";
import {generateInvoiceNumber} from "@/utils/constants";

// Define transaction status type to match the client component
type TransactionStatus = "pending" | "completed" | "failed" | "refunded";

// Define transaction type based on your database schema
type Transaction = {
  id: number;
  user_id: string;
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
    const userId = url.searchParams.get("user_id");

    if (!userId) {
      return NextResponse.json(
        { error: "User ID is required" },
        { status: 400 }
      );
    }

    // Calculate pagination
    const startRow = (page - 1) * pageSize;

    // Get transactions count for pagination
    const { count, error: countError } = await supabase
      .from("transactions")
      .select("*", { count: "exact", head: true })
      .eq("user_id", userId);

    if (countError) {
      console.error("Error fetching transactions count:", countError);
      return NextResponse.json(
        { error: "Failed to fetch transactions" },
        { status: 500 }
      );
    }

    // Fetch transactions with pagination
    const { data: transactions, error } = await supabase
      .from("transactions")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .range(startRow, startRow + pageSize - 1);

    if (error) {
      console.error("Error fetching transactions:", error);
      return NextResponse.json(
        { error: "Failed to fetch transactions" },
        { status: 500 }
      );
    }

    // Transform database records to match the client expected format
    const formattedTransactions = transactions.map(
      (transaction): Transaction => {
        // Convert cents to dollars for display
        const amountInDollars = transaction.amount;

        // Generate an invoice number based on creation date and ID
        const date = new Date(transaction.created_at);
        const invoiceNumber = generateInvoiceNumber(date, transaction.id);

        // Determine status (in a real app, this might come from the database or be calculated)
        let status: TransactionStatus = "completed";
        if (transaction.stripe_session_id && !transaction.stripe_customer_id) {
          status = "pending";
        }

        return {
          id: transaction.id,
          user_id: transaction.user_id,
          amount: amountInDollars,
          credits: transaction.credits, // Assuming this is the credits used
          package_name: transaction.package_name,
          stripe_session_id: transaction.stripe_session_id,
          stripe_customer_id: transaction.stripe_customer_id,
          created_at: transaction.created_at,
          status: status,
          payment_method: "Credit Card", // Default value, in real app would come from database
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
    });
  } catch (e) {
    console.error("Unexpected error in transactions route:", e);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
