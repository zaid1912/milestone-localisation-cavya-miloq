"use client";

import type React from "react";
import { useState, useEffect, Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { login, signInWithGoogle } from "./actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Image from "next/image";
import { Checkbox } from "@/components/ui/checkbox";
import Link from "next/link";
import { useUser } from "@/contexts/UserContext";
import LoadingState from "@/components/shared/LoadingState";
import { Eye, EyeOff } from "lucide-react";
import { toast } from "sonner";

function LoginContent() {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const searchParams = useSearchParams();

  const { user, loading: userLoading } = useUser();

  // Handle URL parameters for messages/errors
  useEffect(() => {
    const message = searchParams.get('message');
    const error = searchParams.get('error');

    if (message === 'email-confirmed') {
      toast.success('Email confirmed successfully! You can now sign in.');
    } else if (message === 'email-already-confirmed') {
      toast.info('Email was already confirmed. You can sign in.');
    } else if (error === 'invalid-confirmation-link') {
      toast.error('Invalid confirmation link. Please try again.');
    } else if (error === 'confirmation-link-expired') {
      toast.error('Confirmation link has expired. Please request a new one.');
    } else if (error === 'confirmation-failed') {
      toast.error('Email confirmation failed. Please try again.');
    }
  }, [searchParams]);

  if (user) {
    const returnTo = searchParams.get('returnTo');
    window.location.href = returnTo || "/welcome";
  }

  if (userLoading) {
    return <LoadingState />;
  }

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    setLoading(true);

    const formData = new FormData(event.currentTarget);
    const result = await login(formData);

    if (result?.error) {
      setError(result.error);
      toast.error(result.error);
      setLoading(false);
    } else {
      const returnTo = searchParams.get('returnTo');
      window.location.href = returnTo || "/welcome";
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      setError(null);
      setGoogleLoading(true);
      const returnTo = searchParams.get('returnTo');
      const result = await signInWithGoogle(returnTo);

      if (result?.error) {
        setError(result.error);
        toast.error(result.error);
      } else if (result?.url) {
        // Redirect to the OAuth provider URL
        window.location.href = result.url;
      }
    } catch (err) {
      toast.error("Failed to initialize Google sign-in");
      console.error(err);
    } finally {
      setGoogleLoading(false);
    }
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
          <h2 className="text-2xl font-medium mt-6 mb-8">Welcome back!</h2>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {error && <p className="text-red-500 text-sm">{error}</p>}

          <div>
            <Input
              id="email"
              name="email"
              type="email"
              required
              placeholder="name@email.com"
              className="h-14 text-base"
            />
          </div>

          {/* Password with Eye Icon */}
          <div className="relative">
            <Input
              id="password"
              name="password"
              type={showPassword ? "text" : "password"}
              required
              placeholder="Password"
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

          <div className="flex items-center justify-between">
            <div className="flex items-center">
              <Checkbox id="remember" name="remember" className="mr-2" />
              <label htmlFor="remember" className="text-sm">
                Remember me
              </label>
            </div>
            <Link
              href="/forgot-password"
              className="text-sm font-medium hover:underline"
            >
              Reset password
            </Link>
          </div>

          <Button
            type="submit"
            className="w-full transition-all h-14 hover:brightness-125 text-lg"
            disabled={loading}
          >
            {loading ? "Signing in..." : "Sign in"}
          </Button>

          <div className="text-left">
            <span className="text-sm text-gray-600">
              Don&apos;t have an account?{" "}
              <Link
                href="/signup"
                className="font-semibold text-gray-900 hover:underline"
              >
                Sign up
              </Link>
            </span>
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-200"></div>
            </div>
            <div className="relative flex justify-center text-sm">
              <span className="px-4 bg-background text-gray-500">or</span>
            </div>
          </div>

          <div className="space-y-3">
            <Button
              type="button"
              variant="outline"
              className="w-full h-14 border border-gray-200 flex items-center justify-center gap-2"
              onClick={handleGoogleSignIn}
              disabled={googleLoading}
            >
              {/* Google Icon */}
              <svg
                width="20"
                height="20"
                viewBox="0 0 20 20"
                fill="none"
                xmlns="http://www.w3.org/2000/svg"
              >
                <path
                  d="M18.1711 8.36788H17.5V8.33329H10V11.6666H14.6422C13.9272 13.6063 12.1133 15 10 15C7.23859 15 5.00001 12.7614 5.00001 9.99998C5.00001 7.23856 7.23859 5 10 5C11.2558 5 12.4033 5.48875 13.2819 6.28752L15.6066 3.96288C14.1066 2.54375 12.1711 1.66666 10 1.66666C5.39773 1.66666 1.66667 5.39771 1.66667 9.99998C1.66667 14.6022 5.39773 18.3333 10 18.3333C14.6023 18.3333 18.3333 14.6022 18.3333 9.99998C18.3333 9.44293 18.2758 8.89788 18.1711 8.36788Z"
                  fill="#FFC107"
                />
                <path
                  d="M2.62744 6.12124L5.36018 8.12916C6.10018 6.29499 7.90017 5 9.99997 5C11.2558 5 12.4033 5.48875 13.2819 6.28752L15.6066 3.96288C14.1066 2.54375 12.1711 1.66666 9.99997 1.66666C6.74856 1.66666 3.92784 3.47374 2.62744 6.12124Z"
                  fill="#FF3D00"
                />
                <path
                  d="M10 18.3333C12.1255 18.3333 14.0211 17.4912 15.5044 16.1344L12.9522 13.9905C12.0878 14.6427 11.0277 15 10 15C7.89772 15 6.09051 13.6176 5.36994 11.6906L2.68732 13.7594C3.97088 16.4562 6.81111 18.3333 10 18.3333Z"
                  fill="#4CAF50"
                />
                <path
                  d="M18.1711 8.36788H17.5V8.33329H10V11.6666H14.6422C14.2987 12.5986 13.7065 13.4116 12.9511 14.0009L12.9522 14.0002L15.5044 16.1441C15.3255 16.3066 18.3333 14.1666 18.3333 9.99998C18.3333 9.44293 18.2758 8.89788 18.1711 8.36788Z"
                  fill="#1976D2"
                />
              </svg>
              {googleLoading ? "Connecting..." : "Continue with Google"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<LoadingState />}>
      <LoginContent />
    </Suspense>
  );
}