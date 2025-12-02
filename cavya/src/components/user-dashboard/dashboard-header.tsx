"use client";

import { Download, ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CardTitle } from "@/components/ui/card";
import { User } from "@/types/user-dashboard.types";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

interface DashboardHeaderProps {
  filteredUsers: User[];
  totalUsers: number;
}

export function DashboardHeader({ filteredUsers, totalUsers }: DashboardHeaderProps) {
  // Function to download CSV of filtered users
  const downloadFilteredCSV = () => {
    generateAndDownloadCSV(filteredUsers, "filtered_users.csv");
  };

  // Function to download CSV of all users
  const downloadAllUsersCSV = async () => {
    try {
      // Fetch all users from the API
      const response = await fetch("/api/user-dashboard?limit=10000");
      if (!response.ok) {
        throw new Error(`Failed to fetch all users: ${response.statusText}`);
      }

      const data = await response.json();
      generateAndDownloadCSV(data.users, "all_users.csv");
    } catch (error) {
      console.error("Error downloading all users:", error);
      alert("Failed to download all users. Please try again.");
    }
  };

  // Helper function to generate and download CSV
  const generateAndDownloadCSV = (users: User[], filename: string) => {
    console.log("Generating CSV for users:", users);
    // Create CSV header
    const headers = [
      "First Name",
      "Last Name",
      "Email",
      "Credits",
      "IP",
      "Status",
      "Sign Up Date",
      "Email Verified",
      "Auth Provider",
      "Amount Spent",
      "Marketing Enabled",
    ];

    // Create CSV content
    const csvContent = [
      headers.join(","),
      ...users.map((user) => {
        // Split the first_name if it contains multiple names
        const nameParts = user.first_name ? user.first_name.trim().split(/\s+/) : [];

        // Determine first name and last name
        const firstName = nameParts[0] || "";
        const lastNameFromSplit = nameParts.length > 1 ? nameParts[nameParts.length - 1] : "";
        const displayLastName = user.last_name || lastNameFromSplit;

        return [
          `"${firstName}"`,
          `"${displayLastName}"`,
          `"${user.email}"`,
          user.credits,
          `"${user.ip || ""}"`,
          `"${user.status}"`,
          `"${user.signUpDate}"`,
          user.emailVerified ? "Yes" : "No",
          `"${user.authProvider}"`,
          user.amountSpent,
          user.marketingEnabled ? "Yes" : "No",
        ].join(",");
      }),
    ].join("\n");

    // Create a blob and download it
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.setAttribute("href", url);
    link.setAttribute("download", filename);
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
      <div>
        <CardTitle className="text-2xl font-bold">
          User Management
          {filteredUsers.length === 0 ? "" : ` (${totalUsers || filteredUsers.length})`}
        </CardTitle>
        <p className="text-muted-foreground">
          Manage and analyze your user data
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3 w-full md:w-auto">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button className="w-full sm:w-auto" variant="default">
              <Download className="mr-2 h-4 w-4" />
              Download CSV
              <ChevronDown className="ml-2 h-4 w-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-56">
            <DropdownMenuItem
              onClick={downloadFilteredCSV}
              className="cursor-pointer"
            >
              Download Filtered Users
            </DropdownMenuItem>
            <DropdownMenuItem
              onClick={downloadAllUsersCSV}
              className="cursor-pointer"
            >
              Download All Users
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}
