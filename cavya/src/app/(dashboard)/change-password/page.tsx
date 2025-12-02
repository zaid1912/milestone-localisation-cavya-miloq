"use client";

import type React from "react";

import { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Eye,
  EyeOff,
  Lock,
  KeyRound,
  ShieldCheck,
  Check,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { useUser } from "@/contexts/UserContext";
import LoadingState from "@/components/shared/LoadingState";
import { createClient } from "@/utils/supabase/client";

// Function to validate password complexity
const validatePassword = (password: string) => {
  const requirements = [
    {
      id: "length",
      label: "Minimum 8 characters long",
      test: (pwd: string) => pwd.length >= 8,
      met: false,
    },
    {
      id: "lowercase",
      label: "At least one lowercase character",
      test: (pwd: string) => /[a-z]/.test(pwd),
      met: false,
    },
    {
      id: "uppercase",
      label: "At least one uppercase character",
      test: (pwd: string) => /[A-Z]/.test(pwd),
      met: false,
    },
    {
      id: "digit",
      label: "At least one number (0-9)",
      test: (pwd: string) => /[0-9]/.test(pwd),
      met: false,
    },
    {
      id: "symbol",
      label: "At least one symbol (!@#$%^&*()_+-=[]{};':\"\\|<>?,./)",
      test: (pwd: string) => /[!@#$%^&*()_\+\-=\[\]{};':"\\|<>?,./]/.test(pwd),
      met: false,
    },
  ];

  // Evaluate each requirement and update the 'met' status
  const updatedRequirements = requirements.map((req) => ({
    ...req,
    met: req.test(password),
  }));

  return updatedRequirements;
};

export default function ChangePasswordPage() {
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showCurrentPassword, setShowCurrentPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [passwordRequirements, setPasswordRequirements] = useState(() =>
    validatePassword("")
  );

  const router = useRouter();
  const { user, loading: userLoading } = useUser();
  const supabase = createClient();

  useEffect(() => {
    if (user?.provider === "google") {
      router.push("/welcome");
    }
  }, [user, router]);

  // Update password validation in real-time
  useEffect(() => {
    setPasswordRequirements(validatePassword(newPassword));
  }, [newPassword]);

  if (userLoading) {
    return <LoadingState />;
  }

  if (!user) {
    router.push("/");
    return <LoadingState />;
  }

  // Check if all requirements are met
  const areAllRequirementsMet = passwordRequirements.every((req) => req.met);

  const handleUpdatePassword = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    if (!currentPassword || !newPassword || !confirmPassword) {
      toast.error("Please fill in all password fields.");
      return;
    }

    // Validate new password
    if (!areAllRequirementsMet) {
      toast.error("Please ensure your password meets all requirements.");
      return;
    }

    if (newPassword !== confirmPassword) {
      toast.error("New passwords do not match.");
      return;
    }

    setLoading(true);

    try {
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });

      if (signInError) {
        toast.error("Current password is incorrect.");
        setLoading(false);
        return;
      }

      const { error: updateError } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (updateError) {
        toast.error(updateError.message);
      } else {
        toast.success("Password updated successfully!");
        setCurrentPassword("");
        setNewPassword("");
        setConfirmPassword("");
        // Reset password requirements
        setPasswordRequirements(validatePassword(""));
      }
    } catch {
      toast.error("An error occurred. Please try again.");
    }

    setLoading(false);
  };

  return (
    <div className="container">
      <div className="max-w-xl mx-auto px-6 lg:px-0">
        <div className="border-none">
          <div className="text-center pb-2">
            <div className="mx-auto bg-gray-50 p-4 rounded-full mb-4 w-16 h-16 flex items-center justify-center">
              <ShieldCheck className="h-8 w-8 text-gray-700" />
            </div>
            <h1 className="text-2xl text-center font-bold mb-2">
              Set a new Password
            </h1>
            <p>Enter your new password below to reset it</p>
          </div>
          <div>
            <form onSubmit={handleUpdatePassword} className="space-y-6 mt-6">
              <div className="space-y-5">
                {/* Current Password Input */}
                <div className="space-y-2">
                  <label
                    htmlFor="current-password"
                    className="block text-sm font-medium "
                  >
                    Current Password
                  </label>
                  <div className="relative group">
                    <div className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400">
                      <KeyRound size={18} />
                    </div>
                    <Input
                      id="current-password"
                      name="current-password"
                      type={showCurrentPassword ? "text" : "password"}
                      required
                      placeholder="Enter your current password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                      className="h-12 text-base pl-10 pr-12 bg-gray-50 border-0 focus:ring-2 focus:ring-gray-200 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowCurrentPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-700 transition-colors"
                      tabIndex={-1}
                    >
                      {showCurrentPassword ? (
                        <EyeOff size={18} />
                      ) : (
                        <Eye size={18} />
                      )}
                    </button>
                  </div>
                </div>

                {/* New Password Input */}
                <div className="space-y-2">
                  <label
                    htmlFor="new-password"
                    className="block text-sm font-medium "
                  >
                    New Password
                  </label>
                  <div className="relative group">
                    <div className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400">
                      <Lock size={18} />
                    </div>
                    <Input
                      id="new-password"
                      name="new-password"
                      type={showNewPassword ? "text" : "password"}
                      required
                      placeholder="Enter your new password"
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="h-12 text-base pl-10 pr-12 bg-gray-50 border-0 focus:ring-2 focus:ring-gray-200 transition-all"
                      aria-describedby="password-requirements"
                    />
                    <button
                      type="button"
                      onClick={() => setShowNewPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-700 transition-colors"
                      tabIndex={-1}
                    >
                      {showNewPassword ? (
                        <EyeOff size={18} />
                      ) : (
                        <Eye size={18} />
                      )}
                    </button>
                  </div>

                  {/* Password Requirements */}
                  <div
                    id="password-requirements"
                    className="mt-3 bg-gray-50 p-4 rounded-lg"
                  >
                    <div className="flex items-center font-medium mb-2">
                      <ShieldCheck className="mr-2 h-5 w-5 text-gray-700" />
                      <span>Password Requirements</span>
                    </div>
                    <div className="space-y-2">
                      {passwordRequirements.map((req) => (
                        <div key={req.id} className="flex items-center text-sm">
                          {req.met ? (
                            <Check className="h-4 w-4 mr-2 text-green-500 flex-shrink-0" />
                          ) : (
                            <X className="h-4 w-4 mr-2 text-red-500 flex-shrink-0" />
                          )}
                          <span
                            className={
                              req.met ? "text-green-700" : "text-red-700"
                            }
                          >
                            {req.label}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Confirm New Password Input */}
                <div className="space-y-2">
                  <label
                    htmlFor="confirm-password"
                    className="block text-sm font-medium"
                  >
                    Confirm New Password
                  </label>
                  <div className="relative group">
                    <div className="absolute left-3 top-1/2 transform -translate-y-1/2 text-gray-400">
                      <Lock size={18} />
                    </div>
                    <Input
                      id="confirm-password"
                      name="confirm-password"
                      type={showConfirmPassword ? "text" : "password"}
                      required
                      placeholder="Confirm your new password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      className="h-12 text-base pl-10 pr-12 bg-gray-50 border-0 focus:ring-2 focus:ring-gray-200 transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-400 hover:text-gray-700 transition-colors"
                      tabIndex={-1}
                    >
                      {showConfirmPassword ? (
                        <EyeOff size={18} />
                      ) : (
                        <Eye size={18} />
                      )}
                    </button>
                  </div>

                  {/* Password matching indicator */}
                  {confirmPassword && (
                    <div
                      className={`mt-2 flex items-center text-sm ${
                        newPassword === confirmPassword
                          ? "text-green-600"
                          : "text-red-600"
                      }`}
                    >
                      {newPassword === confirmPassword ? (
                        <>
                          <Check className="h-4 w-4 mr-2" />
                          Passwords match
                        </>
                      ) : (
                        <>
                          <X className="h-4 w-4 mr-2" />
                          Passwords do not match
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <Button
                type="submit"
                className="w-full transition-all h-12 text-white"
                disabled={
                  loading ||
                  !areAllRequirementsMet ||
                  newPassword !== confirmPassword
                }
              >
                {loading ? "Updating password..." : "Update Password"}
              </Button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
}
