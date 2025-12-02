"use client";

import React, { useState, useEffect } from "react";
import { signup, signInWithGoogle } from "../login/actions";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import Link from "next/link";
import { useUser } from "@/contexts/UserContext";
import LoadingState from "@/components/shared/LoadingState";
import { toast } from "sonner";
import { Eye, EyeOff, ShieldCheck, Check, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// --- Password validation logic ---
function validatePassword(password: string) {
  const rules = [
    {
      id: "length",
      label: "Minimum 8 characters",
      met: password.length >= 8,
    },
    {
      id: "lowercase",
      label: "At least one lowercase letter (a-z)",
      met: /[a-z]/.test(password),
    },
    {
      id: "uppercase",
      label: "At least one uppercase letter (A-Z)",
      met: /[A-Z]/.test(password),
    },
    {
      id: "digit",
      label: "At least one number (0-9)",
      met: /[0-9]/.test(password),
    },
    {
      id: "symbol",
      label: "At least one symbol (!@#$%^&*()_+-=[]{};':\"\\|<>?,./)",
      met: /[!@#$%^&*()_\+\-=\[\]{};':"\\|<>?,./]/.test(password),
    },
  ];
  return rules;
}

export default function SignupPage() {
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [marketingAccepted, setMarketingAccepted] = useState(true);
  const [password, setPassword] = useState("");
  const [showPasswordRequirements, setShowPasswordRequirements] =
    useState(false);
  const [passwordRequirements, setPasswordRequirements] = useState(
    validatePassword("")
  );
  const [error, setError] = useState<string | null>(null);
  const [userRole, setUserRole] = useState<string>("");

  const router = useRouter();
  const { loading: userLoading } = useUser();

  useEffect(() => {
    setPasswordRequirements(validatePassword(password));
  }, [password]);

  if (userLoading) {
    return <LoadingState />;
  }

  const handlePasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setPassword(e.target.value);
  };

  const handlePasswordFocus = () => {
    setShowPasswordRequirements(true);
  };

  const handlePasswordBlur = () => {
    // Keep requirements visible if password is not empty or if there are unmet requirements
    if (password === "" || passwordRequirements.every((req) => req.met)) {
      setShowPasswordRequirements(false);
    }
  };

  const handleGoogleSignIn = async () => {
    try {
      setError(null);
      setGoogleLoading(true);
      const result = await signInWithGoogle();

      if (result?.error) {
        setError(result.error);
        toast.error(result.error);
      } else if (result?.url) {
        window.location.href = result.url;
      }
    } catch (error) {
      console.error("Google sign-in error:", error);
      toast.error("Failed to initialize Google sign-in");
    } finally {
      setGoogleLoading(false);
    }
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);

    const formData = new FormData(event.currentTarget);
    const password = formData.get("password") as string;
    const confirmPassword = formData.get("confirmPassword") as string;

    formData.append("marketingOptIn", marketingAccepted.toString());
    formData.append("userRoleLabel", userRole);

    const passwordErrors = validatePassword(password).filter((req) => !req.met);
    if (passwordErrors.length > 0) {
      toast.error("Please meet all password requirements");
      setLoading(false);
      return;
    }

    if (password !== confirmPassword) {
      toast.error("Passwords do not match");
      setLoading(false);
      return;
    }

    const result = await signup(formData);

    if (result?.error) {
      toast.error(result.error);
    } else if (result?.success) {
      // toast.success(result.message || "Account created successfully!");
      router.push("/account-created");
    }

    setLoading(false);
  };

  return (
    <div className="flex flex-col min-h-screen items-center justify-center px-4 sm:px-6 lg:px-8 py-7">
      {error && <p className="text-red-500 text-sm">{error}</p>}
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
          <h2 className="text-xl font-medium mt-6 mb-8">Create an account</h2>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          <div className="flex gap-4">
            <Input
              name="firstName"
              type="text"
              required
              placeholder="First name"
              className="h-14 text-base"
            />
            <Input
              name="lastName"
              type="text"
              required
              placeholder="Last name"
              className="h-14 text-base"
            />
          </div>

          <Input
            name="email"
            type="email"
            required
            placeholder="name@email.com"
            className="h-14 text-base"
          />

          <div className="space-y-2">
            <label htmlFor="role" className="text-sm font-medium text-gray-700">
              What describes you best?
            </label>
            <Select value={userRole} onValueChange={setUserRole} required>
              <SelectTrigger className="h-14 text-base">
                <SelectValue placeholder="Select your role" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="linguist">Linguist</SelectItem>
                <SelectItem value="project_manager">Project Manager</SelectItem>
                <SelectItem value="lsp_owner">LSP Owner</SelectItem>
                <SelectItem value="translation_manager">
                  Translation Manager
                </SelectItem>
                <SelectItem value="other">Other</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <div className="relative">
              <Input
                name="password"
                type={showPassword ? "text" : "password"}
                required
                placeholder="Create a password"
                className="h-14 text-base pr-12"
                onChange={handlePasswordChange}
                onFocus={handlePasswordFocus}
                onBlur={handlePasswordBlur}
                value={password}
              />
              <button
                type="button"
                onClick={() => setShowPassword((prev) => !prev)}
                className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-600"
              >
                {showPassword ? <EyeOff size={20} /> : <Eye size={20} />}
              </button>
            </div>

            {showPasswordRequirements && (
              <div className="mt-3 p-4 rounded-lg transition-all duration-200 ease-in-out">
                <div className="flex items-center font-medium mb-2">
                  <ShieldCheck className="mr-2 h-5 w-5 text-gray-700" />
                  Password Requirements
                </div>
                <div className="space-y-2">
                  {passwordRequirements.map((req) => (
                    <div key={req.id} className="flex items-center text-sm">
                      {req.met ? (
                        <Check className="h-4 w-4 mr-2 text-green-500" />
                      ) : (
                        <X className="h-4 w-4 mr-2 text-red-500" />
                      )}
                      <span
                        className={req.met ? "text-green-700" : "text-red-700"}
                      >
                        {req.label}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          <div className="relative">
            <Input
              name="confirmPassword"
              type={showConfirmPassword ? "text" : "password"}
              required
              placeholder="Confirm your password"
              className="h-14 text-base pr-12"
            />
            <button
              type="button"
              onClick={() => setShowConfirmPassword((prev) => !prev)}
              className="absolute right-3 top-1/2 transform -translate-y-1/2 text-gray-600"
            >
              {showConfirmPassword ? <EyeOff size={20} /> : <Eye size={20} />}
            </button>
          </div>

          <div className="flex items-start space-x-2">
            <Checkbox
              id="terms"
              checked={termsAccepted}
              onCheckedChange={(checked) => setTermsAccepted(checked === true)}
              className="mt-1"
            />
            <label htmlFor="terms" className="text-sm text-gray-600">
              I agree to the{" "}
              <Link
                href="https://cavya.ai/terms-and-conditions/"
                target="_blank"
                className="text-gray-900 underline font-semibold"
              >
                Terms and Conditions
              </Link>
            </label>
          </div>

          <div className="flex items-start space-x-2">
            <Checkbox
              id="marketing"
              checked={marketingAccepted}
              onCheckedChange={(checked) =>
                setMarketingAccepted(checked === true)
              }
              className="mt-1"
            />
            <label htmlFor="marketing" className="text-sm text-gray-600">
              Keep me informed about new features, industry trends, and
              exclusive resources. Unsubscribe at any time. View our{" "}
              <Link
                href="https://cavya.ai/privacy-policy"
                target="_blank"
                className="text-gray-900 underline font-semibold"
              >
                Privacy Policy
              </Link>
              .
            </label>
          </div>

          <Button
            type="submit"
            className="w-full transition-all h-14 hover:brightness-125 text-lg"
            disabled={
              loading ||
              !termsAccepted ||
              !userRole ||
              passwordRequirements.some((r) => !r.met)
            }
          >
            {loading ? "Creating account..." : "Create account"}
          </Button>

          <div className="text-left text-sm text-gray-600">
            Already have an account?{" "}
            <Link
              href="/"
              className="font-semibold text-gray-900 hover:underline"
            >
              Sign in
            </Link>
          </div>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-gray-200" />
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
              disabled={googleLoading || !termsAccepted}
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
              {googleLoading ? "Connecting..." : "Sign up with Google"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
