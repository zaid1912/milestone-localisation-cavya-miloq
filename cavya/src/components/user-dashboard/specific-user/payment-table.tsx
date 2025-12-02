import { getTransactionType } from "@/components/shared/TransactionBadge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDate } from "@/utils/constants";

interface PaymentTableProps {
  payments: Array<{
    package: string;
    date: string;
    amount: string;
    credits: number;
    stripeCustomerId?: string;
    stripeSessionId?: string;
    invoiceNumber: string;
    status: string;
  }>;
}
export default function PaymentTable({ payments }: PaymentTableProps) {
  return (
    <div className="overflow-y-auto border rounded-md bg-white">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Invoice Number</TableHead>
            <TableHead>Amount</TableHead>
            <TableHead>Credits</TableHead>
            <TableHead>Package</TableHead>
            <TableHead>Date</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {payments.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={9}
                className="text-center py-6 text-muted-foreground"
              >
                No transaction records found
              </TableCell>
            </TableRow>
          ) : (
            payments.map((transaction, index) => (
              <TableRow key={`${transaction.date}-${index}`} className="h-14">
                <TableCell className="font-medium">
                  {transaction.invoiceNumber}
                </TableCell>
                <TableCell>{transaction.amount}</TableCell>
                <TableCell>
                  {getTransactionType("credit", transaction.credits)}
                </TableCell>
                <TableCell>
                  <span className="text-sm">
                    {transaction.package || "N/A"}
                  </span>
                </TableCell>
                <TableCell>{formatDate(transaction.date)}</TableCell>
              </TableRow>
            ))
          )}
        </TableBody>
      </Table>
    </div>
  );
}
