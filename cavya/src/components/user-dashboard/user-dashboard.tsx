"use client";

import { useState, useEffect, useMemo } from "react";
import { User } from "@/types/user-dashboard.types";
import { DashboardHeader } from "./dashboard-header";
import { SearchFilters } from "./search-filter";
import { UserTable } from "./user-table";
import { AlertCircle, RefreshCcw, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { Skeleton } from "../ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner"; // Assuming you're using sonner for notifications
import { userManagementService } from "@/app/services/user-dashboard.service";

export function UserDashboard() {
  const [users, setUsers] = useState<User[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [totalUsers, setTotalUsers] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [searchTerm, setSearchTerm] = useState("");
  const [debouncedSearchTerm, setDebouncedSearchTerm] = useState("");
  const [pageSize, setPageSize] = useState(15);
  const [filters, setFilters] = useState({
    status: "all",
    verified: "all",
    provider: "all",
    marketing: "all",
    role: "all",
  });

  const pageSizeOptions = [15, 25, 50, 100];

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearchTerm(searchTerm);
    }, 300);

    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    const fetchUsers = async () => {
      setLoading(true);
      try {
        const params = {
          limit: pageSize,
          offset: (page - 1) * pageSize,
          search: debouncedSearchTerm || undefined,
          status:
            filters.status === "all"
              ? undefined
              : (filters.status as "paid" | "free"),
        };

        const {
          users,
          total,
          totalPages: fetchedTotalPages,
        } = await userManagementService.getUsers(params);

        // Add isAdmin property to each user (temporary for demo)
        const usersWithAdmin = users.map((user: User) => ({
          ...user,
          isAdmin: Boolean(user.isAdmin), // Ensure the property exists
        }));

        setUsers(usersWithAdmin);
        setTotalUsers(total);
        setTotalPages(fetchedTotalPages);
      } catch (err) {
        setError(
          err instanceof Error ? err.message : "An unknown error occurred"
        );
        toast.error("Failed to fetch users", {
          description: err instanceof Error ? err.message : undefined,
        });
      } finally {
        setLoading(false);
      }
    };

    fetchUsers();
  }, [page, debouncedSearchTerm, filters.status, pageSize]);

  const filteredUsers = useMemo(() => {
    return users.filter((user) => {
      if (
        filters.provider !== "all" &&
        user.authProvider !== filters.provider
      ) {
        return false;
      }

      if (
        filters.verified !== "all" &&
        ((filters.verified === "verified" && !user.emailVerified) ||
          (filters.verified === "unverified" && user.emailVerified))
      ) {
        return false;
      }

      if (
        filters.marketing !== "all" &&
        ((filters.marketing === "enabled" && !user.marketingEnabled) ||
          (filters.marketing === "disabled" && user.marketingEnabled))
      ) {
        return false;
      }

      if (
        filters.role !== "all" &&
        user.userRoleLabel !== filters.role
      ) {
        return false;
      }

      return true;
    });
  }, [users, filters]);

  const handlePageChange = (newPage: number) => {
    setPage(newPage);
    window.scrollTo(0, 0);
  };

  const handleFilterChange = (newFilters: typeof filters) => {
    setFilters(newFilters);
    setPage(1);
  };

  const handleSearchChange = (term: string) => {
    setSearchTerm(term);
    setPage(1);
  };

  const handlePageSizeChange = (size: number) => {
    setPageSize(size);
    setPage(1);
  };


  if (error) {
    return (
      <div className="flex items-center justify-center p-6 sm:p-8 bg-primary text-primary-foreground rounded-xl shadow-lg animate-fade-in">
        <div className="flex gap-4 align-middle items-center justify-center">
          <div className="space-y-3">
            <div className="flex flex-row gap-x-4 items-center align-middle justify-center">
              <AlertCircle className="w-6 h-6 mt-1 text-primary-foreground" />
              <h3 className="text-base font-semibold">Something went wrong</h3>
            </div>
            <p className="text-sm text-destructive">{error}</p>
            <div className="flex flex-row justify-center">
              <button
                onClick={() => window.location.reload()}
                className="inline-flex items-center gap-2 px-4 py-2 text-sm font-medium text-white bg-destructive hover:bg-red-700 rounded-md transition-colors"
              >
                <RefreshCcw className="w-4 h-4" />
                Try Again
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <DashboardHeader filteredUsers={filteredUsers} totalUsers={totalUsers} />
      <SearchFilters
        searchTerm={searchTerm}
        setSearchTerm={handleSearchChange}
        filters={filters}
        setFilters={handleFilterChange}
      />

      {loading ? (
        <div className="space-y-4 px-4">
          <div className="flex justify-between items-center">
            <Skeleton className="h-6 w-1/4" />
            <Skeleton className="h-6 w-20" />
          </div>
          <div className="grid grid-cols-6 gap-4">
            {Array.from({ length: 6 }).map((_, i) => (
              <Skeleton key={i} className="h-4 col-span-1" />
            ))}
          </div>
          {[...Array(5)].map((_, idx) => (
            <div
              key={idx}
              className="grid grid-cols-6 gap-4 items-center py-2 border-b"
            >
              {Array.from({ length: 6 }).map((_, i) => (
                <Skeleton key={i} className="h-4 col-span-1" />
              ))}
            </div>
          ))}
        </div>
      ) : (
        <>
          <UserTable users={filteredUsers} />

          {/* Responsive Pagination Controls */}
          <div className="flex flex-col space-y-3 sm:space-y-0 sm:flex-row sm:justify-between sm:items-center mt-2 px-2 sm:px-4 gap-x-4">
            {/* Results Info */}
            <div className="text-xs sm:text-sm text-gray-500 text-center sm:text-left">
              {filteredUsers.length > 0 ? (
                <>
                  <span className="hidden sm:inline">
                    Showing {(page - 1) * pageSize + 1} to{" "}
                    {Math.min(page * pageSize, totalUsers)} of {totalUsers} users
                  </span>
                  <span className="sm:hidden">
                    {(page - 1) * pageSize + 1}-{Math.min(page * pageSize, totalUsers)} of {totalUsers}
                  </span>
                </>
              ) : (
                <>No users found</>
              )}
            </div>

            {/* Controls Container */}
            <div className="flex flex-col space-y-2 sm:space-y-0 sm:flex-row sm:items-center sm:gap-4">
              {/* Page Size Dropdown */}
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button className="flex items-center justify-center gap-1 sm:gap-2 px-2 sm:px-4 py-1 sm:py-2 border rounded-md bg-white text-xs sm:text-sm">
                    <span className="hidden sm:inline">{pageSize} per page</span>
                    <span className="sm:hidden">{pageSize}/page</span>
                    <ChevronDown className="w-3 h-3 sm:w-4 sm:h-4" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end" className="w-28 sm:w-32">
                  {pageSizeOptions.map((size) => (
                    <DropdownMenuItem
                      key={size}
                      onClick={() => handlePageSizeChange(size)}
                      className="cursor-pointer text-xs sm:text-sm"
                    >
                      <span className="hidden sm:inline">{size} per page</span>
                      <span className="sm:hidden">{size}/page</span>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>

              {/* Pagination Buttons */}
              <div className="flex items-center justify-center space-x-1 sm:space-x-2">
                {/* Previous Button */}
                <button
                  onClick={() => handlePageChange(page - 1)}
                  disabled={page === 1}
                  className="flex items-center justify-center px-2 sm:px-4 py-1 sm:py-2 border rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 transition-colors text-xs sm:text-sm min-w-[60px] sm:min-w-[80px]"
                >
                  <ChevronLeft className="w-3 h-3 sm:w-4 sm:h-4 sm:mr-1" />
                  <span className="hidden sm:inline">Previous</span>
                  <span className="sm:hidden">Prev</span>
                </button>

                {/* Page Info */}
                <div className="flex items-center px-3 sm:px-4 py-1 sm:py-2 text-xs sm:text-sm font-medium text-gray-700 min-w-[80px] sm:min-w-[120px] justify-center">
                  <span className="hidden sm:inline">
                    Page {page} of {totalPages}
                  </span>
                  <span className="sm:hidden">
                    {page}/{totalPages}
                  </span>
                </div>

                {/* Next Button */}
                <button
                  onClick={() => handlePageChange(page + 1)}
                  disabled={page === totalPages}
                  className="flex items-center justify-center px-2 sm:px-4 py-1 sm:py-2 border rounded-md disabled:opacity-50 disabled:cursor-not-allowed hover:bg-gray-50 transition-colors text-xs sm:text-sm min-w-[60px] sm:min-w-[80px]"
                >
                  <span className="hidden sm:inline">Next</span>
                  <span className="sm:hidden">Next</span>
                  <ChevronRight className="w-3 h-3 sm:w-4 sm:h-4 sm:ml-1" />
                </button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
