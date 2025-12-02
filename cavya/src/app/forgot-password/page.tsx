"use client";

import type React from "react";

import { useState } from "react";
import Image from "next/image";
import { resetPassword } from "../login/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { useUser } from "@/contexts/UserContext";
import LoadingState from "@/components/shared/LoadingState";

export default function ForgotPasswordPage() {
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const { user, loading: userLoading } = useUser();
  if (user) {
    window.location.href = "/welcome";
  }
  if (userLoading) {
    return <LoadingState />;
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setSuccess(null);
    setLoading(true);

    const formData = new FormData(event.currentTarget);
    const result = await resetPassword(formData);
    console.log("Reset password result:", result);

    if (result?.error) {
      setError(result.error);
    } else if (result?.success) {
      setSuccess(result.message || "Password reset email sent successfully!");
    }

    setLoading(false);
  };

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
          <h2 className="text-2xl font-medium mt-6 mb-8">
            Reset your password
          </h2>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {error && <p className="text-red-500 text-sm">{error}</p>}
          {success && <p className="text-green-600 text-sm">{success}</p>}

          <div className="mb-4">
            <p className="text-gray-600 text-center mb-6">
              Enter your email address and we&apos;ll send you a link to reset
              your password.
            </p>
            <Input
              id="email"
              name="email"
              type="email"
              required
              placeholder="name@email.com"
              className="h-14 text-base"
            />
          </div>

          <Button
            type="submit"
            className="w-full transition-all h-14 hover:brightness-125 text-lg"
            disabled={loading}
          >
            {loading ? "Sending reset link..." : "Send reset link"}
          </Button>

          <div className="text-left">
            <span className="text-sm text-gray-600">
              Remember your password?{" "}
              <Link
                href="/"
                className="font-semibold text-gray-900 hover:underline"
              >
                Back to login
              </Link>
            </span>
          </div>
        </form>
      </div>
    </div>
  );
}
