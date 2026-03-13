"use client";

import type React from "react";
import { useState, useEffect, Suspense } from "react";
import { login, signInWithGoogle } from "@/app/login/actions";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import Link from "next/link";
import { useUser } from "@/contexts/UserContext";
import LoadingState from "@/components/shared/LoadingState";
import {
  Eye,
  EyeOff,
  Languages,
  Book,
  FileText,
  FileSearch,
} from "lucide-react";
import { toast } from "sonner";
import { saveIP } from "./services/auth.service";
import { useSearchParams } from "next/navigation";
import Image from "next/image";

// Email confirmation handler
function EmailConfirmationHandler({
  mounted,
  setIsProcessingConfirmation,
}: {
  mounted: boolean;
  setIsProcessingConfirmation: (value: boolean) => void;
}) {
  const searchParams = useSearchParams();
  const [hasProcessed, setHasProcessed] = useState(false);

  useEffect(() => {
    const handleEmailConfirmation = async () => {
      if (!mounted || !searchParams || hasProcessed) return;

      const token = searchParams.get("token");
      const email = searchParams.get("email");

      if (token && email) {
        setHasProcessed(true);
        setIsProcessingConfirmation(true);

        try {
          const response = await fetch("/api/send-welcome-email", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token, email: decodeURIComponent(email) }),
          });

          const result = await response.json();

          if (response.ok) {
            toast.success("Email confirmed successfully! Welcome email sent.");
            window.history.replaceState(
              {},
              document.title,
              window.location.pathname,
            );
          } else {
            toast.error(result.error || "Failed to confirm email");
            setHasProcessed(false);
          }
        } catch (error) {
          console.error("Email confirmation error:", error);
          toast.error("Failed to confirm email");
          setHasProcessed(false);
        } finally {
          setIsProcessingConfirmation(false);
        }
      }
    };

    if (mounted) {
      handleEmailConfirmation();
    }
  }, [searchParams, mounted, setIsProcessingConfirmation, hasProcessed]);

  return null;
}

// Main login component
function LoginComponent() {
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [isProcessingConfirmation, setIsProcessingConfirmation] =
    useState(false);
  const [mounted, setMounted] = useState(false);
  const searchParams = useSearchParams();

  const { user, loading: userLoading } = useUser();

  useEffect(() => {
    setMounted(true);
  }, []);

  if (user) {
    const returnTo = searchParams.get("returnTo");
    window.location.href = returnTo || "/welcome";
  }

  if (userLoading || isProcessingConfirmation || !mounted) {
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
      await saveIP(formData);
      const returnTo = searchParams.get("returnTo");
      window.location.href = returnTo || "/welcome";
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      setError(null);
      setGoogleLoading(true);
      const returnTo = searchParams.get("returnTo");
      const result = await signInWithGoogle(returnTo);

      if (result?.error) {
        setError(result.error);
        toast.error(result.error);
      } else if (result?.url) {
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
    <>
      <Suspense fallback={null}>
        <EmailConfirmationHandler
          mounted={mounted}
          setIsProcessingConfirmation={setIsProcessingConfirmation}
        />
      </Suspense>

      <div className="min-h-screen flex flex-col bg-background pb-14">
        {/* Main content */}
        <div className="flex-1 flex items-center justify-center">
          <div className="w-full max-w-7xl flex flex-col md:flex-row px-6 py-10 md:px-16 md:py-14">
          {/* Left: Marketing panel */}
          <div className="w-full md:w-[58%] flex flex-col">
            {/* Logo */}
            <div className="mb-10">
              <Image
                src="/cavya-ai-cropped-bgremoved.png"
                alt="Cavya Logo"
                width={150}
                height={40}
                className="mb-4"
              />
            </div>

            {/* Headline */}
            <div className="mb-10">
              <h1 className="text-2xl md:text-[2rem] font-bold leading-tight mb-4 text-foreground">
                4 AI-Powered Translation Tools,{" "}
                <br />
                One Platform
              </h1>
              <p className="text-2xl md:text-[1.25rem] text-gray-600 leading-relaxed">
                Four powerful AI tools built for translation professionals.
                <br />
                10 free credits to try them.
              </p>
            </div>

            {/* Tool Cards 2x2 */}
            <div className="grid grid-cols-2 gap-4 max-w-xl">
              {/* CavyaQA - Yellow */}
              <div
                className="rounded-2xl p-5 shadow-lg h-full relative"
                style={{ backgroundColor: "#F9C22E" }}
              >
                <span
                  className="absolute -top-3 left-1/2 -translate-x-1/2 z-10 text-[13px] font-medium px-3 py-1 text-gray-800 whitespace-nowrap rounded-full"
                  style={{
                    background:
                      "radial-gradient(ellipse at center, rgba(211, 63, 68, 0.5) 0%, rgba(211, 63, 68, 0.45) 60%, rgba(242, 97, 102, 0) 100%)",
                  }}
                >
                  AI Linguistic QA
                </span>
                <div className="flex items-start justify-between mb-2">
                  <h3 className="text-base font-semibold text-foreground">
                    CavyaQA
                  </h3>
                  <div className="flex absolute right-3 top-2 h-10 w-10 shrink-0 items-center justify-center text-black mt-1">
                    <Languages size={30} />
                  </div>
                </div>
                <p
                  className="text-xs leading-relaxed"
                  style={{ color: "#3a3a2e" }}
                >
                  AI-powered linguistic QA that detects errors, terminology
                  issues, and inconsistencies before translations are
                  delivered.
                </p>
              </div>

              {/* Glossary Generator */}
              <div className="rounded-2xl p-5 relative bg-gray-200 shadow-lg">
                <div className="flex items-start justify-between mb-2">
                  <h3 className="text-base font-semibold text-foreground">
                    Glossary Generator
                  </h3>
                  <div className="flex absolute right-3 top-2 h-10 w-10 shrink-0 items-center justify-center text-black mt-1">
                    <Book size={30} />
                  </div>
                </div>
                <p className="text-xs text-gray-800 leading-relaxed">
                  Extract all relevant terms from your documents WITH context.
                  Get translation for all terms in 70+ languages.
                </p>
              </div>

              {/* Style Guide Creator */}
              <div className="rounded-2xl p-5 relative bg-gray-200">
                <div className="flex items-start justify-between mb-2">
                  <h3 className="text-base font-semibold text-foreground">
                    Style Guide Creator
                  </h3>
                  <div className="flex absolute right-3 top-2 h-10 w-10 shrink-0 items-center justify-center text-black mt-1">
                    <FileText size={30} />
                  </div>
                </div>
                <p className="text-xs text-gray-800 leading-relaxed">
                  Generate a translation style guide from your document to
                  ensure consistent tone, terminology, and formatting.
                </p>
              </div>

              {/* Document Analyzer - Teal */}
              <div
                className="rounded-2xl p-5 relative"
                style={{ backgroundColor: "#32746D" }}
              >
                <div className="flex items-start justify-between mb-2">
                  <h3 className="text-base font-semibold text-white">
                    Document Analyzer
                  </h3>
                  <div className="flex absolute right-3 top-2 h-10 w-10 shrink-0 items-center justify-center text-white mt-1">
                    <FileSearch size={30} />
                  </div>
                </div>
                <p className="text-xs leading-relaxed text-white">
                  Understand file complexity, legal risks, and the exact
                  expertise needed before the project begins.
                </p>
              </div>
            </div>
          </div>

          {/* Right: Login form */}
          <div className="w-full mt-10 md:mt-0 md:w-[42%] flex flex-col">
            <div className="w-full max-w-md">
              {/* Spacer matching logo height so "Welcome back" aligns with "4 AI-Powered" heading */}
              <div className="hidden md:block mb-10">
                <div style={{ height: '40px' }} className="mb-4" />
              </div>
              {/* Header */}
              <div className="mb-8">
                <h2 className="text-3xl font-bold mb-2 text-foreground">
                  Welcome back
                </h2>
                <p className="text-sm text-gray-600">
                  New to Cavya?{" "}
                  <Link
                    href="/signup"
                    className="font-bold hover:underline"
                    style={{ color: "#F37A7E" }}
                  >
                    Create a free account →
                  </Link>
                </p>
              </div>

              <form onSubmit={handleSubmit} className="space-y-5">
                {error && <p className="text-red-500 text-sm">{error}</p>}

                {/* Email */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="email"
                    className="block text-sm font-medium text-gray-800"
                  >
                    Email address
                  </label>
                  <Input
                    id="email"
                    name="email"
                    type="email"
                    required
                    placeholder="name@company.com"
                    className="h-12 text-sm bg-white border-gray-300 rounded-lg"
                  />
                </div>

                {/* Password */}
                <div className="space-y-1.5">
                  <label
                    htmlFor="password"
                    className="block text-sm font-medium text-gray-800"
                  >
                    Password
                  </label>
                  <div className="relative">
                    <Input
                      id="password"
                      name="password"
                      type={showPassword ? "text" : "password"}
                      required
                      placeholder="Enter your password"
                      className="h-12 text-sm bg-white border-gray-300 rounded-lg pr-12"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600"
                      tabIndex={-1}
                    >
                      {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                    </button>
                  </div>
                </div>

                {/* Remember me + Reset password */}
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <Checkbox id="remember" name="remember" />
                    <label
                      htmlFor="remember"
                      className="text-sm text-gray-700 cursor-pointer"
                    >
                      Remember me
                    </label>
                  </div>
                  <Link
                    href="/forgot-password"
                    className="text-sm font-bold hover:underline"
                    style={{ color: "#F37A7E" }}
                  >
                    Reset password
                  </Link>
                </div>

                {/* Sign in button */}
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full h-12 rounded-lg text-white font-semibold text-base bg-primary transition-opacity hover:opacity-90 disabled:opacity-70"
                >
                  {loading ? "Signing in..." : "Sign in"}
                </button>

                {/* Divider */}
                <div className="relative">
                  <div className="absolute inset-0 flex items-center">
                    <div className="w-full border-t border-gray-300" />
                  </div>
                  <div className="relative flex justify-center text-xs">
                    <span className="px-3 text-gray-500 bg-background">
                      or continue with
                    </span>
                  </div>
                </div>

                {/* Google button */}
                <button
                  type="button"
                  onClick={handleGoogleSignIn}
                  disabled={googleLoading}
                  className="w-full h-12 rounded-lg bg-white border border-gray-300 flex items-center justify-center gap-3 text-sm font-medium text-gray-700 hover:bg-gray-50 transition-colors disabled:opacity-70"
                >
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
                </button>

                {/* Terms */}
                <p className="text-xs text-center text-gray-500">
                  By signing in you agree to our{" "}
                  <Link
                    href="/terms"
                    className="hover:underline font-bold"
                    style={{ color: "#F37A7E" }}
                  >
                    Terms
                  </Link>{" "}
                  and{" "}
                  <Link
                    href="/privacy"
                    className="hover:underline font-bold"
                    style={{ color: "#F37A7E" }}
                  >
                    Privacy Policy
                  </Link>
                  .
                </p>
              </form>
            </div>
          </div>
        </div>
        </div>

        {/* Bottom security ribbon */}
        <div className="fixed bottom-0 left-0 right-0 bg-background py-4 px-8 z-50">
          <p className="text-center text-base font-medium text-gray-900">
            End-to-end encrypted &middot; Accessible only to you &middot; Zero AI training on
            your data &middot; NDA-compliant
          </p>
        </div>
      </div>
    </>
  );
}

export default function Home() {
  return (
    <Suspense fallback={<LoadingState />}>
      <LoginComponent />
    </Suspense>
  );
}
