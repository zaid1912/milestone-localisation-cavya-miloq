import { MinusCircle, PlusCircle } from "lucide-react";
import { Badge } from "../ui/badge";

const formatCredits = (amount: number) => {
  return new Intl.NumberFormat("en-US").format(amount);
};

export const getTransactionIcon = (type: "credit" | "debit") => {
  return type === "credit" ? (
    <PlusCircle size={16} className="text-teal mr-1" />
  ) : (
    <MinusCircle size={16} className="text-coral mr-1" />
  );
};

export const getTransactionType = (
  type: "credit" | "debit",
  amount: number
) => {
  const styles =
    type === "credit"
      ? "bg-teal text-primary-foreground hover:bg-teal/80"
      : "bg-coral text-primary-foreground hover:bg-coral/80";

  return (
    <div className="flex items-center">
      {getTransactionIcon(type)}
      <Badge className={styles}>
        {type === "credit" ? "+" : "-"}
        {formatCredits(amount)}
      </Badge>
    </div>
  );
};
