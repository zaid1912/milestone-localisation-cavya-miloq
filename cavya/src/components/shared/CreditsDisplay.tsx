"use client";

import { Plus, Coins } from "lucide-react";
import Link from "next/link";
import { Button } from "../ui/button";
import { useCredits } from "@/contexts/CreditsContext";
import { useUser } from "@/contexts/UserContext";

const CreditsDisplay = ({
  setIsDialogOpen,
}: {
  setIsDialogOpen: React.Dispatch<React.SetStateAction<boolean>>;
}) => {
  const { credits, isLoading, error } = useCredits();
  const { user } = useUser();

  if (!user) {
    return null;
  }

  // Static data for demonstration
  const creditsAmount = credits !== null ? credits : 0;

  return (
    <div className="p-3 rounded-xl border shadow-sm mb-4 gap-1 bg-white flex flex-col items-center text-center">
      <div className="bg-popover-foreground rounded-full p-2">
        <Coins className="w-3 h-3 text-primary-foreground" />
      </div>
      <span className="text-gray-600 text-sm font-medium mb-1">Credits</span>
      <h2 className="text-3xl font-bold text-gray-800 mb-2">
        {isLoading ? (
          <div className="h-12 w-24 bg-gray-200 rounded animate-pulse" />
        ) : error ? (
          <span className="text-red-500">Error</span>
        ) : (
          creditsAmount
        )}
      </h2>
      <Link
        onClick={() => setIsDialogOpen(false)}
        href="/pricing"
        className="w-full"
      >
        <Button
          size="sm"
          className="bg-teal flex justify-center w-full items-center gap-2 hover:bg-teal/90 text-white"
        >
          <Plus className="w-3 h-3" /> Add Credits
        </Button>
      </Link>
    </div>
  );
};

export default CreditsDisplay;
