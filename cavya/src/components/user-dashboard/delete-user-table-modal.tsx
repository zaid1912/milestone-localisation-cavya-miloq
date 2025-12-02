"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { adminService } from "@/app/services/admin.service";
import { toast } from "sonner";
import { Trash2, AlertTriangle } from "lucide-react";

interface DeleteUserTableModalProps {
  isOpen: boolean;
  onClose: () => void;
  onUserDeleted?: (userId: string) => void;
  user: {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
  };
}

export function DeleteUserTableModal({
  isOpen,
  onClose,
  onUserDeleted,
  user,
}: DeleteUserTableModalProps) {
  const [isDeleting, setIsDeleting] = useState(false);

  const handleDelete = async () => {
    setIsDeleting(true);
    try {
      const result = await adminService.deleteUser(user.id);

      if (result.error) {
        throw new Error(result.error);
      }

      toast.success(
        `User ${user.firstName} ${user.lastName} has been permanently deleted.`
      );

      // Call the callback if provided
      if (onUserDeleted) {
        onUserDeleted(user.id);
      }

      // Close modal first
      onClose();

      // Refresh the page after a short delay
      setTimeout(() => {
        window.location.reload();
      }, 1500);
    } catch (error) {
      console.error("Error deleting user:", error);
      toast.error(
        error instanceof Error
          ? error.message
          : "Failed to delete user. Please try again."
      );
      setIsDeleting(false);
    }
  };

  const handleClose = useCallback(() => {
    if (!isDeleting) {
      onClose();
    }
  }, [isDeleting, onClose]);

  const handleOpenChange = useCallback(
    (open: boolean) => {
      if (!open && !isDeleting) {
        onClose();
      }
    },
    [isDeleting, onClose]
  );

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogContent
        className="sm:max-w-[525px]"
        onPointerDownOutside={(e) => {
          if (isDeleting) {
            e.preventDefault();
          }
        }}
      >
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100">
              <AlertTriangle className="h-6 w-6 text-red-600" />
            </div>
            <div>
              <DialogTitle className="text-xl font-semibold text-gray-900">
                Delete User Account
              </DialogTitle>
              <DialogDescription className="text-sm text-gray-600 mt-1">
                This action cannot be undone and will permanently delete all
                user data.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="rounded-lg bg-red-50 p-4 border border-red-200">
            <div className="flex items-start gap-3">
              <Trash2 className="h-5 w-5 text-red-600 mt-0.5" />
              <div className="space-y-2">
                <h4 className="font-medium text-red-800">
                  The following data will be permanently deleted:
                </h4>
                <ul className="text-sm text-red-700 space-y-1 ml-2">
                  <li>
                    • All generated style guides, glossaries, and analysers
                  </li>
                  <li>• All revision history and files</li>
                  <li>• Payment history and transaction records</li>
                  <li>• Credit usage history</li>
                  <li>• User feedback and ratings</li>
                  <li>• Account settings and preferences</li>
                </ul>
              </div>
            </div>
          </div>

          <div className="space-y-2">
            <h4 className="font-medium text-gray-900">User to be deleted:</h4>
            <div className="rounded-md bg-gray-50 p-3 border">
              <p className="font-medium">
                {user.firstName} {user.lastName}
              </p>
              <p className="text-sm text-gray-600">{user.email}</p>
            </div>
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={handleClose} disabled={isDeleting}>
            Cancel
          </Button>
          <Button
            variant="destructive"
            onClick={handleDelete}
            disabled={isDeleting}
            className="bg-red-600 hover:bg-red-700"
          >
            {isDeleting ? (
              <>
                <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white mr-2"></div>
                Deleting...
              </>
            ) : (
              <>
                <Trash2 className="h-4 w-4 mr-2" />
                Delete User Permanently
              </>
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
