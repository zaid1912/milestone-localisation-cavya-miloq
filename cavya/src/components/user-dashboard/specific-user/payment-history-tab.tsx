import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import PaymentTable from "./payment-table";
import { PaymentTableSkeleton } from "./Skeletons";
interface PaymentHistoryTabProps {
  user: {
    firstName: string;
    paymentHistory: Array<{
      package: string;
      date: string;
      amount: string;
      credits: number;
      stripeCustomerId?: string;
      stripeSessionId?: string;
      invoiceNumber: string;
      status: string;
    }>;
  };
  loading: boolean;
}

export default function PaymentHistoryTab({
  user,
  loading,
}: PaymentHistoryTabProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>Payment History</CardTitle>
        <CardDescription>Payment history for {user.firstName}</CardDescription>
      </CardHeader>
      <CardContent>
        {loading ? (
          <PaymentTableSkeleton />
        ) : (
          <PaymentTable payments={user.paymentHistory} />
        )}
      </CardContent>
    </Card>
  );
}
