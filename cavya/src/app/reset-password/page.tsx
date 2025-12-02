"use client";

import { useSearchParams, useRouter } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import { createClient } from "@/utils/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Image from "next/image";
import Link from "next/link";
import { Eye, EyeOff, Check, X } from "lucide-react";
import { toast } from "sonner";

// Password validation function (client-side)
function validatePassword(password: string) {
  const requirements = [
    {
      test: password.length >= 8,
      text: "At least 8 characters"
    },
    {
      test: /[a-z]/.test(password),
      text: "One lowercase letter (a-z)"
    },
    {
      test: /[A-Z]/.test(password),
      text: "One uppercase letter (A-Z)"
    },
    {
      test: /[0-9]/.test(password),
      text: "One number (0-9)"
    },
    {
      test: /[!@#$%^&*()_+\-=\[\]{};':"\\|<>?,.\/]/.test(password),
      text: "One symbol (!@#$%^&*()_+-=[]{};':\"\\|<>?,./))"
    }
  ];
  
  return requirements;
}

// Separate component that uses useSearchParams
function ResetPasswordForm() {
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [tokenValid, setTokenValid] = useState<boolean | null>(null);
  const [userEmail, setUserEmail] = useState<string>("");
  const [showRequirements, setShowRequirements] = useState(false);

  const searchParams = useSearchParams();
  const router = useRouter();
  const supabase = createClient();

  const token = searchParams.get("token");
  
  // Get password requirements
  const passwordRequirements = validatePassword(password);
  const allRequirementsMet = passwordRequirements.every(req => req.test);

  useEffect(() => {
    const validateToken = async () => {
      if (!token) {
        setTokenValid(false);
        return;
      }

      try {
        // Validate the token
        const { data, error } = await supabase
          .from('password_reset_tokens')
          .select('id, email, expires_at, used')
          .eq('token', token)
          .single();

        if (error || !data) {
          setTokenValid(false);
          return;
        }

        // Check if token is expired
        if (new Date(data.expires_at) < new Date()) {
          toast.error("Reset link has expired. Please request a new one.");
          setTokenValid(false);
          return;
        }

        // Check if token was already used
        if (data.used) {
          toast.error("This reset link has already been used.");
          setTokenValid(false);
          return;
        }

        setUserEmail(data.email);
        setTokenValid(true);

      } catch (error) {
        console.error('Token validation error:', error);
        setTokenValid(false);
      }
    };

    validateToken();
  }, [token, supabase]);

  const handleUpdatePassword = async (e: { preventDefault: () => void }) => {
    e.preventDefault();

    if (!password || !confirmPassword) {
      toast.error("Please fill in both password fields.");
      return;
    }

    if (!allRequirementsMet) {
      toast.error("Password does not meet all requirements.");
      return;
    }

    if (password !== confirmPassword) {
      toast.error("Passwords do not match.");
      return;
    }

    if (!token) {
      toast.error("Invalid reset token.");
      return;
    }

    setLoading(true);

    try {
      // Get user data from token
      const { data: tokenData, error: tokenError } = await supabase
        .from('password_reset_tokens')
        .select('id, email')
        .eq('token', token)
        .single();

      if (tokenError || !tokenData) {
        toast.error("Invalid reset token.");
        setLoading(false);
        return;
      }

      // Update user password
      const response = await fetch('/api/update-password', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          token: token,
          password: password,
        }),
      });

      // Check if the response is actually JSON
      const contentType = response.headers.get('content-type');

      if (!response.ok) {
        // Try to get error message from response
        let errorMessage = 'Failed to update password. Please try again.';
        
        if (contentType && contentType.includes('application/json')) {
          try {
            const errorData = await response.json();
            if (errorData.details && Array.isArray(errorData.details)) {
              // Show detailed password requirements errors
              errorData.details.forEach((detail: string) => toast.error(detail));
              setLoading(false);
              return;
            } else {
              errorMessage = errorData.error || errorMessage;
            }
          } catch (parseError) {
            console.error('Failed to parse error response:', parseError);
          }
        }
        
        toast.error(errorMessage);
        setLoading(false);
        return;
      }

      // Check if response is JSON before parsing
      if (contentType && contentType.includes('application/json')) {
        const result = await response.json();

        if (result.error) {
          toast.error(result.error);
        } else if (result.success) {
          toast.success("Password updated successfully! Redirecting to login...");
          setTimeout(() => router.push("/"), 2000);
        } else {
          toast.error("Unexpected response format.");
        }
      } else {
        // If we get here, the API might be redirecting or returning non-JSON
        console.error('Expected JSON response but got:', contentType);
        toast.error("Server error occurred. Please try again.");
      }

    } catch (error) {
      console.error('Password update error:', error);
      toast.error("Failed to update password. Please try again.");
    }

    setLoading(false);
  };

  if (tokenValid === null) {
    return <div className="text-center py-4">Validating reset link...</div>;
  }

  if (tokenValid === false) {
    return (
      <div className="text-center py-4">
        <p className="text-red-500 mb-4">Invalid or expired reset link.</p>
        <Link href="/forgot-password" className="text-blue-600 hover:underline">
          Request a new password reset
        </Link>
      </div>
    );
  }

  return (
    <form onSubmit={handleUpdatePassword} className="space-y-6">
      <div className="mb-4">
        <p className="text-gray-600 text-center mb-6">
          Enter your new password for {userEmail}
        </p>

        {/* New Password Input */}
        <div className="relative">
          <Input
            id="password"
            name="password"
            type={showPassword ? "text" : "password"}
            required
            placeholder="New password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            onFocus={() => setShowRequirements(true)}
            className="h-14 text-base pr-12"
          />
          <button
            type="button"
            onClick={() => setShowPassword((prev) => !prev)}
            className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-600"
            tabIndex={-1}
          >
            {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>

        {/* Password Requirements */}
        {showRequirements && password && (
          <div className="mt-3 p-4 bg-transparent">
            <p className="text-sm font-semibold text-gray-900 mb-2">Password Requirements:</p>
            <div className="space-y-1">
              {passwordRequirements.map((req, index) => (
                <div key={index} className="flex items-center text-sm">
                  {req.test ? (
                    <Check size={14} className="text-green-500 mr-2 flex-shrink-0" />
                  ) : (
                    <X size={14} className="text-red-500 mr-2 flex-shrink-0" />
                  )}
                  <span className={req.test ? "text-green-700" : "text-red-600"}>
                    {req.text}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Confirm Password Input */}
        <div className="relative mt-4">
          <Input
            id="confirm-password"
            name="confirm-password"
            type={showConfirmPassword ? "text" : "password"}
            required
            placeholder="Confirm new password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            className="h-14 text-base pr-12"
          />
          <button
            type="button"
            onClick={() => setShowConfirmPassword((prev) => !prev)}
            className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-600"
            tabIndex={-1}
          >
            {showConfirmPassword ? <EyeOff size={20} /> : <Eye size={20} />}
          </button>
        </div>

        {/* Password Match Indicator */}
        {confirmPassword && (
          <div className="mt-2">
            {password === confirmPassword ? (
              <div className="flex items-center text-sm text-green-600">
                <Check size={14} className="mr-1" />
                Passwords match
              </div>
            ) : (
              <div className="flex items-center text-sm text-red-600">
                <X size={14} className="mr-1" />
                Passwords do not match
              </div>
            )}
          </div>
        )}
      </div>

      <Button
        type="submit"
        className="w-full transition-all h-14 hover:brightness-125 text-lg"
        disabled={loading || !allRequirementsMet || password !== confirmPassword}
      >
        {loading ? "Updating password..." : "Update password"}
      </Button>

      <div className="text-left">
        <span className="text-sm text-gray-600">
          Back to{" "}
          <Link
            href="/"
            className="font-semibold text-gray-900 hover:underline"
          >
            login
          </Link>
        </span>
      </div>
    </form>
  );
}

// Loading fallback component
function LoadingFallback() {
  return <div className="text-center py-4">Loading password reset form...</div>;
}

// Main component that uses Suspense boundary
export default function ResetPassword() {
  return (
    <div className="flex flex-col min-h-screen items-center justify-center px-4 sm:px-6 lg:px-8">
      <div className="w-full max-w-md space-y-8">
        <div className="text-center">
          <div className="flex items-center justify-center gap-3 mb-2">
            <Link href="/">
              <Image
                src="/cavya-ai-cropped-bgremoved.png"
                width={150}
                height={150}
                alt="Milestone Logo"
              />
            </Link>
          </div>
          <h2 className="text-2xl font-medium mt-6 mb-8">Set a new password</h2>
        </div>

        <Suspense fallback={<LoadingFallback />}>
          <ResetPasswordForm />
        </Suspense>
      </div>
    </div>
  );
}