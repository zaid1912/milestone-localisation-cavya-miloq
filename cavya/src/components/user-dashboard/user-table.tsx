"use client";

import { useState } from "react";
import { useUser } from "@/contexts/UserContext";
import {
  ChevronDown,
  ChevronUp,
  ShieldCheck,
  Bell,
  Eye,
  MoreHorizontal,
  Trash2,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TooltipProvider } from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { formatCurrency } from "@/lib/utils";
import type { User } from "@/types/user-dashboard.types";
import Link from "next/link";
import { Button } from "../ui/button";
import { DeleteUserTableModal } from "./delete-user-table-modal";

interface UserTableProps {
  users: User[];
}

const parseUserName = (
  first_name: string,
  last_name?: string
): [string, string] => {
  const fullName = first_name?.trim() || "";
  if (fullName.includes(" ")) {
    const [first, ...rest] = fullName.split(" ");
    return [first, rest.join(" ") || "—"];
  }
  return [first_name, last_name || "—"];
};

export function UserTable({ users }: UserTableProps) {
  const { user: currentUser } = useUser();
  const [sortField, setSortField] = useState<keyof User>("first_name");
  const [sortDirection, setSortDirection] = useState<"asc" | "desc">("asc");
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [selectedUser, setSelectedUser] = useState<User | null>(null);
  const [dropdownOpen, setDropdownOpen] = useState<string | null>(null);

  // Sort users
  const sortedUsers = [...users].sort((a, b) => {
    let aValue = a[sortField];
    let bValue = b[sortField];

    // Handle special cases for sorting
    if (sortField === "signUpDate") {
      aValue = new Date(a.signUpDate).getTime();
      bValue = new Date(b.signUpDate).getTime();
    }

    if ((aValue ?? 0) < (bValue ?? 0)) {
      return sortDirection === "asc" ? -1 : 1;
    }
    if ((aValue ?? 0) > (bValue ?? 0)) {
      return sortDirection === "asc" ? 1 : -1;
    }
    return 0;
  });

  // Handle sort
  const handleSort = (field: keyof User) => {
    if (field === sortField) {
      setSortDirection(sortDirection === "asc" ? "desc" : "asc");
    } else {
      setSortField(field);
      setSortDirection("asc");
    }
  };

  // Render sort indicator
  const renderSortIndicator = (field: keyof User) => {
    if (sortField !== field) return null;
    return sortDirection === "asc" ? (
      <ChevronUp className="ml-1 h-4 w-4" />
    ) : (
      <ChevronDown className="ml-1 h-4 w-4" />
    );
  };

  const truncateEmail = (email: string, maxLength: number = 20) => {
    if (email.length <= maxLength) return email;
    return email.substring(0, maxLength) + "...";
  };

  // Handle delete user action
  const handleDeleteUser = (user: User, e?: React.MouseEvent) => {
    // Prevent event propagation
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }

    // Close any open dropdown
    setDropdownOpen(null);

    // Set selected user and show modal
    setSelectedUser(user);
    setShowDeleteModal(true);
  };

  // Handle modal close
  const handleCloseModal = () => {
    setShowDeleteModal(false);
    setSelectedUser(null);
    // Ensure dropdown state is reset
    setDropdownOpen(null);
  };

  // Handle user deletion success
  const handleUserDeleted = () => {
    // The component will re-render with updated users list from parent
    handleCloseModal();
  };

  return (
    <TooltipProvider>
      <div className="space-y-4">
        {/* Apply a container with relative positioning */}
        <div className="flex flex-col h-[calc(100vh-370px)] space-y-4">
          <div className="overflow-y-auto border rounded-md">
            <Table>
              {/* Ensure the TableHeader has sticky positioning */}
              <TableHeader className="sticky top-0 z-20 bg-white">
                <TableRow>
                  <TableHead
                    className="cursor-pointer w-28 whitespace-nowrap"
                    onClick={() => handleSort("first_name")}
                  >
                    <div className="flex items-center">
                      First Name {renderSortIndicator("first_name")}
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer w-24 whitespace-nowrap hidden lg:table-cell"
                    onClick={() => handleSort("last_name")}
                  >
                    <div className="flex items-center">
                      Last Name {renderSortIndicator("last_name")}
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer"
                    onClick={() => handleSort("email")}
                  >
                    <div className="flex items-center">
                      Email {renderSortIndicator("email")}
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hidden md:table-cell"
                    onClick={() => handleSort("credits")}
                  >
                    <div className="flex items-center">
                      Credits {renderSortIndicator("credits")}
                    </div>
                  </TableHead>
                  <TableHead className="hidden lg:w-24 lg:table-cell">
                    IP
                  </TableHead>
                  <TableHead
                    className="cursor-pointer"
                    onClick={() => handleSort("status")}
                  >
                    <div className="flex items-center">
                      Status {renderSortIndicator("status")}
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hidden md:table-cell"
                    onClick={() => handleSort("signUpDate")}
                  >
                    <div className="flex items-center">
                      Sign Up {renderSortIndicator("signUpDate")}
                    </div>
                  </TableHead>
                  <TableHead className="hidden xl:table-cell">
                    Verified
                  </TableHead>
                  <TableHead className="hidden lg:table-cell">
                    Provider
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hidden xl:table-cell"
                    onClick={() => handleSort("userRoleLabel")}
                  >
                    <div className="flex items-center">
                      User Role {renderSortIndicator("userRoleLabel")}
                    </div>
                  </TableHead>
                  <TableHead
                    className="cursor-pointer hidden md:table-cell"
                    onClick={() => handleSort("amountSpent")}
                  >
                    <div className="flex items-center">
                      Spent {renderSortIndicator("amountSpent")}
                    </div>
                  </TableHead>
                  <TableHead className="text-center">
                    <div className="flex items-center justify-center">
                      <Bell className="h-4 w-4 mr-1" />
                      Marketing
                    </div>
                  </TableHead>
                  <TableHead className="text-center">
                    <div className="flex items-center justify-center">
                      <ShieldCheck className="h-4 w-4 mr-1" />
                      Admin
                    </div>
                  </TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {sortedUsers.length === 0 ? (
                  <TableRow>
                    <TableCell colSpan={13} className="text-center py-8">
                      No users found. Try adjusting your search or filters.
                    </TableCell>
                  </TableRow>
                ) : (
                  sortedUsers.map((user) => {
                    const [firstName, lastName] = parseUserName(
                      user.first_name,
                      user.last_name
                    );
                    return (
                      <TableRow key={user.id}>
                        <TableCell
                          className="w-28 font-medium truncate whitespace-nowrap"
                          title={firstName}
                        >
                          {firstName}
                        </TableCell>
                        <TableCell
                          className="w-24 font-medium truncate whitespace-nowrap hidden lg:table-cell"
                          title={lastName}
                        >
                          {lastName}
                        </TableCell>

                        <TableCell className="w-48 truncate whitespace-nowrap cursor-pointer">
                          {truncateEmail(user.email)}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {user.credits}
                        </TableCell>
                        <TableCell className="hidden lg:w-24 lg:table-cell">
                          <div
                            className="truncate max-w-[100px] whitespace-nowrap overflow-hidden"
                            title={user.ip || "—"}
                          >
                            {user.ip || "—"}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              user.status === "paid" ? "default" : "secondary"
                            }
                          >
                            {user.status}
                          </Badge>
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {new Date(user.signUpDate).toLocaleDateString(
                            "en-US",
                            {
                              year: "numeric",
                              month: "long",
                              day: "numeric",
                            }
                          )}{" "}
                        </TableCell>
                        <TableCell className="hidden xl:table-cell">
                          {user.emailVerified ? "Yes" : "No"}
                        </TableCell>
                        <TableCell className="hidden lg:table-cell">
                          {user.authProvider}
                        </TableCell>
                        <TableCell className="hidden xl:table-cell">
                          {user.userRoleLabel ? (
                            <Badge variant="outline" className="capitalize">
                              {user.userRoleLabel.replace(/_/g, " ")}
                            </Badge>
                          ) : (
                            <span className="text-muted-foreground">—</span>
                          )}
                        </TableCell>
                        <TableCell className="hidden md:table-cell">
                          {formatCurrency(user.amountSpent)}
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="flex justify-center font-semibold">
                            {user.marketingEnabled ? "Yes" : "No"}
                          </div>
                        </TableCell>
                        <TableCell className="text-center">
                          <div className="flex justify-center font-semibold">
                            {user.isAdmin ? "Yes" : "No"}
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <DropdownMenu
                            open={dropdownOpen === user.id}
                            onOpenChange={(open) =>
                              setDropdownOpen(open ? user.id : null)
                            }
                          >
                            <DropdownMenuTrigger asChild>
                              <Button variant="outline" size="icon">
                                <MoreHorizontal className="h-4 w-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem asChild>
                                <Link
                                  href={`/user-dashboard/${user.id}`}
                                  className="cursor-pointer"
                                >
                                  <Eye className="mr-2 h-4 w-4" />
                                  Show Details
                                </Link>
                              </DropdownMenuItem>
                              <DropdownMenuItem
                                onClick={(e) => handleDeleteUser(user, e)}
                                className="text-red-600 cursor-pointer"
                                disabled={
                                  currentUser?.id === user.id &&
                                  currentUser?.role === "marketing"
                                }
                              >
                                <Trash2 className="mr-2 h-4 w-4" />
                                {currentUser?.id === user.id &&
                                currentUser?.role === "marketing"
                                  ? "Cannot Delete Yourself"
                                  : "Delete User"}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })
                )}
              </TableBody>
            </Table>
          </div>
        </div>
      </div>

      {selectedUser && (
        <DeleteUserTableModal
          isOpen={showDeleteModal}
          onClose={handleCloseModal}
          onUserDeleted={handleUserDeleted}
          user={{
            id: selectedUser.id,
            firstName: selectedUser.first_name,
            lastName: selectedUser.last_name || "",
            email: selectedUser.email,
          }}
        />
      )}
    </TooltipProvider>
  );
}
