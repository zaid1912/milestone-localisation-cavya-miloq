"use client";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate, formatCurrency } from "@/lib/utils";
import { toast } from "sonner";
import type { User } from "@/types/user-dashboard.types";
import { useState, useEffect } from "react";
import { userManagementService } from "@/app/services/user-dashboard.service";

export type ModalMode = "view" | "edit" | "paymentAttachment";

interface UserModalProps {
  user: User | null;
  isOpen: boolean;
  onClose: () => void;
  mode: ModalMode;
  onUserUpdate?: (updatedUser: User) => void; // New prop for updating user
}

export function UserModal({
  user,
  isOpen,
  onClose,
  mode,
  onUserUpdate,
}: UserModalProps) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [formValues, setFormValues] = useState({
    first_name: "",
    last_name: "",
    isAdmin: false,
    marketingEnabled: false,
  });

  // Initialize form values when user changes
  useEffect(() => {
    if (user) {
      setFormValues({
        first_name: user.first_name || "",
        last_name: user.last_name || "",
        isAdmin: user.isAdmin || false,
        marketingEnabled: user.marketingEnabled || false,
      });
    }
  }, [user]);

  const handleInputChange = (field: string, value: string | boolean) => {
    setFormValues((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleSave = async () => {
    // Validate required fields
    if (!formValues.first_name.trim()) {
      toast.error("First name cannot be empty");
      return;
    }

    // Ensure user exists before attempting to update
    if (!user) {
      toast.error("No user selected for update");
      return;
    }

    try {
      setIsSubmitting(true);

      // Prepare updated user data
      const updatedUserData = {
        first_name: formValues.first_name,
        last_name: formValues.last_name,
        isAdmin: formValues.isAdmin,
        marketingEnabled: formValues.marketingEnabled,
      };

      // Call the updateUser method from userManagementService
      const response = await userManagementService.updateUser(
        user.id,
        updatedUserData
      );

      if (response.success) {
        // Create a new user object with updated fields
        const updatedUser = {
          ...user,
          ...updatedUserData,
        };

        toast.success("User updated successfully");

        // Call the onUserUpdate callback if provided
        if (onUserUpdate) {
          onUserUpdate(updatedUser);
        }

        onClose();
      } else {
        toast.error("Failed to update user");
      }
    } catch (error) {
      console.error("Error updating user:", error);
      toast.error("Failed to update user");
    } finally {
      setIsSubmitting(false);
    }
  };
  // Render different content based on mode
  const renderModalContent = () => {
    if (!user) return null;

    switch (mode) {
      case "view":
        return (
          <>
            <DialogHeader>
              <DialogTitle>User Details</DialogTitle>
              <DialogDescription>
                Detailed information for{" "}
                <span className="font-semibold">{user.first_name}</span>
              </DialogDescription>
            </DialogHeader>
            <div className="grid grid-cols-2 gap-4 py-4">
              <div className="space-y-1">
                <p className="text-sm font-medium">Name</p>
                <p>{user.first_name}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Email</p>
                <p>{user.email}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Credits</p>
                <p>{user.credits}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Status</p>
                <Badge
                  variant={user.status === "paid" ? "default" : "secondary"}
                >
                  {user.status}
                </Badge>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Sign Up Date</p>
                <p>{formatDate(user.signUpDate)}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Email Verified</p>
                <p>{user.emailVerified ? "Yes" : "No"}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Auth Provider</p>
                <p>{user.authProvider}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Amount Spent</p>
                <p>{formatCurrency(user.amountSpent)}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">IP Address</p>
                <p>{user.ip || "—"}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Marketing</p>
                <p>{user.marketingEnabled ? "Enabled" : "Disabled"}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm font-medium">Admin Access</p>
                <p>{user.isAdmin ? "Enabled" : "Disabled"}</p>
              </div>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </>
        );

      case "edit":
        return (
          <>
            <DialogHeader>
              <DialogTitle>Edit User</DialogTitle>
              <DialogDescription>
                Update editable fields for <strong>{user.email}</strong>.
              </DialogDescription>
            </DialogHeader>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleSave();
              }}
            >
              <div className="grid grid-cols-2 gap-4 py-4">
                {/* Editable Fields */}
                <div className="space-y-2">
                  <label
                    htmlFor={`first_name_${user.id}`}
                    className="text-sm font-medium"
                  >
                    First Name *
                  </label>
                  <Input
                    id={`first_name_${user.id}`}
                    name="first_name"
                    type="text"
                    value={formValues.first_name}
                    onChange={(e) =>
                      handleInputChange("first_name", e.target.value)
                    }
                    className="w-full"
                    required
                    autoComplete="off"
                  />
                </div>
                <div className="space-y-2">
                  <label
                    htmlFor={`last_name_${user.id}`}
                    className="text-sm font-medium"
                  >
                    Last Name
                  </label>
                  <Input
                    id={`last_name_${user.id}`}
                    name="last_name"
                    type="text"
                    value={formValues.last_name}
                    onChange={(e) =>
                      handleInputChange("last_name", e.target.value)
                    }
                    className="w-full"
                    autoComplete="off"
                  />
                </div>
                <div className="col-span-2 grid grid-cols-2 gap-4">
                  {/* Marketing Select */}
                  <div className="space-y-2">
                    <label
                      htmlFor={`marketing_${user.id}`}
                      className="text-sm font-medium"
                    >
                      Marketing
                    </label>
                    <Select
                      value={formValues.marketingEnabled ? "yes" : "no"}
                      onValueChange={(value) =>
                        handleInputChange("marketingEnabled", value === "yes")
                      }
                    >
                      <SelectTrigger
                        id={`marketing_${user.id}`}
                        className="w-full"
                      >
                        <SelectValue placeholder="Select" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="yes">Yes</SelectItem>
                        <SelectItem value="no">No</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {/* Admin Select */}
                  <div className="space-y-2">
                    <label
                      htmlFor={`admin_${user.id}`}
                      className="text-sm font-medium"
                    >
                      Admin
                    </label>
                    <Select
                      value={formValues.isAdmin ? "yes" : "no"}
                      onValueChange={(value) =>
                        handleInputChange("isAdmin", value === "yes")
                      }
                    >
                      <SelectTrigger id={`admin_${user.id}`} className="w-full">
                        <SelectValue placeholder="Select" />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="yes">Yes</SelectItem>
                        <SelectItem value="no">No</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Read-only Fields */}
                <div className="space-y-1">
                  <p className="text-sm font-medium">Email</p>
                  <p>{user.email}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium">Sign Up</p>
                  <p>{formatDate(user.signUpDate)}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium">Verified</p>
                  <p>{user.emailVerified ? "Yes" : "No"}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium">Credits</p>
                  <p>{user.credits}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium">Status</p>
                  <p>{user.status}</p>
                </div>
                <div className="space-y-1">
                  <p className="text-sm font-medium">IP</p>
                  <p>{user.ip || "—"}</p>
                </div>
              </div>
              <DialogFooter className="gap-2">
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? "Saving..." : "Save Changes"}
                </Button>
                <Button type="button" variant="outline" onClick={onClose}>
                  Cancel
                </Button>
              </DialogFooter>
            </form>
          </>
        );

      case "paymentAttachment":
        return (
          <>
            <DialogHeader>
              <DialogTitle>Payment History</DialogTitle>
              <DialogDescription>
                Payment history for {user.first_name}
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4 py-4">
              {user.paymentHistory && user.paymentHistory.length > 0 ? (
                <div className="space-y-4">
                  {user.paymentHistory.map((payment, index) => (
                    <div
                      key={index}
                      className="flex justify-between items-center border-b pb-2"
                    >
                      <div>
                        <p className="font-medium">{payment.description}</p>
                        <p className="text-sm text-muted-foreground">
                          {formatDate(payment.date)}
                        </p>
                      </div>
                      <Badge variant="outline">
                        {formatCurrency(payment.amount)}
                      </Badge>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-center py-4 text-muted-foreground">
                  No payment history available
                </p>
              )}
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={onClose}>
                Close
              </Button>
            </DialogFooter>
          </>
        );

      default:
        return null;
    }
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
    >
      <DialogContent className="w-fit max-w-full">
        {renderModalContent()}
      </DialogContent>
    </Dialog>
  );
}
