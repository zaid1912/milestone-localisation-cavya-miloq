"use client";

import React, { useState } from "react";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";

interface RoleSelectionModalProps {
  isOpen: boolean;
  onSubmit: (role: string) => Promise<void>;
  loading?: boolean;
  isMandatory?: boolean;
}

const roleOptions = [
  { value: "linguist", label: "Linguist" },
  { value: "project_manager", label: "Project Manager" },
  { value: "lsp_owner", label: "LSP Owner" },
  { value: "translation_manager", label: "Translation Manager" },
  { value: "other", label: "Other" },
];

export default function RoleSelectionModal({ 
  isOpen, 
  onSubmit, 
  loading = false,
  isMandatory = false
}: RoleSelectionModalProps) {
  const [selectedRole, setSelectedRole] = useState<string>("");

  const handleSubmit = async () => {
    if (selectedRole) {
      await onSubmit(selectedRole);
    }
  };

  const handleSkip = async () => {
    if (!isMandatory) {
      await onSubmit(""); // Submit with empty role to continue without selection
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={() => {}} modal>
      <DialogContent className="max-w-md mx-auto [&>button]:hidden">
        <DialogHeader className="text-center">
          <DialogTitle className="text-xl font-medium">
            {isMandatory ? "Select Your Role" : "Welcome to Cavya AI!"}
          </DialogTitle>
          <DialogDescription className="text-gray-600 mt-2">
            {isMandatory 
              ? "Please select your role to continue. This helps us provide you with relevant content and features."
              : "Help us personalize your experience by selecting what describes you best."
            }
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 mt-6">
          <div className="space-y-2">
            <label htmlFor="role" className="text-sm font-medium text-gray-700">
              What describes you best? {isMandatory && <span className="text-red-500">*</span>}
            </label>
            <Select value={selectedRole} onValueChange={setSelectedRole}>
              <SelectTrigger className="h-12 text-base">
                <SelectValue placeholder="Select your role" />
              </SelectTrigger>
              <SelectContent>
                {roleOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="flex flex-col gap-3">
            <Button 
              onClick={handleSubmit} 
              disabled={!selectedRole || loading}
              className="w-full h-12"
            >
              {loading ? "Saving..." : "Continue"}
            </Button>
            
            {!isMandatory && (
              <Button 
                variant="ghost" 
                onClick={handleSkip}
                disabled={loading}
                className="w-full h-12 text-gray-600"
              >
                Skip for now
              </Button>
            )}
          </div>
        </div>

        <p className="text-xs text-gray-500 text-center mt-4">
          This helps us provide you with relevant content and features. You can change this later in your profile settings.
        </p>
      </DialogContent>
    </Dialog>
  );
}