import { useState, useEffect } from "react";
import { Navigate, Link, useSearchParams } from "react-router-dom";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { useAuthStore } from "@/store/useAuthStore";
import { useSignup, useSignupWithInvitation } from "@/hooks/useAuth";
import { usePageTitle } from "@/hooks/usePageTitle";
import { authApi } from "@/lib/api";
import { isEmbeddedMode } from "@/utils/embeddedMode";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Loader2, AlertCircle } from "lucide-react";

// Regular signup schema
const signupSchema = z.object({
  name: z
    .string()
    .min(2, "Name must be at least 2 characters")
    .max(50, "Name must be less than 50 characters"),
  email: z.string().email("Please enter a valid email address"),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(100, "Password must be less than 100 characters"),
});

// Invitation signup schema (no email field needed)
const invitationSignupSchema = z.object({
  name: z
    .string()
    .min(2, "Name must be at least 2 characters")
    .max(50, "Name must be less than 50 characters"),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters")
    .max(100, "Password must be less than 100 characters"),
});

type SignupForm = z.infer<typeof signupSchema>;
type InvitationSignupForm = z.infer<typeof invitationSignupSchema>;

export default function Signup() {
  usePageTitle("Sign Up");
  const { isAuthenticated } = useAuthStore();
  const [searchParams] = useSearchParams();
  const token = searchParams.get('token');

  const [invitationEmail, setInvitationEmail] = useState<string | null>(null);
  const [isValidatingToken, setIsValidatingToken] = useState(!!token);
  const [tokenError, setTokenError] = useState<string | null>(null);

  const signupMutation = useSignup();
  const signupWithInvitationMutation = useSignupWithInvitation();

  const isInvitationMode = !!token && !!invitationEmail;

  const form = useForm<SignupForm | InvitationSignupForm>({
    resolver: zodResolver(isInvitationMode ? invitationSignupSchema : signupSchema),
    defaultValues: {
      name: "",
      ...(isInvitationMode ? {} : { email: "" }),
      password: "",
    },
  });

  // Validate invitation token on mount
  useEffect(() => {
    if (token) {
      validateInvitationToken(token);
    }
  }, [token]);

  const validateInvitationToken = async (token: string) => {
    try {
      const response = await authApi.getInvitationByToken(token);
      if (response.status === 200) {
        setInvitationEmail(response.data.email);
        setTokenError(null);
      } else {
        setTokenError("This invitation link is invalid or has expired.");
      }
    } catch (error: any) {
      console.error("Token validation error:", error);
      setTokenError("This invitation link is invalid or has expired.");
    } finally {
      setIsValidatingToken(false);
    }
  };

  // Redirect to dashboard if in embedded mode or already authenticated
  if (isEmbeddedMode() || isAuthenticated) {
    return <Navigate to="/" replace />;
  }

  // Show error state for invalid token
  if (token && tokenError) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center p-4">
        <div className="text-center mb-6">
          <img src="/Logo.png" width={200} alt="Miloq Logo" />
        </div>
        <Card className="w-full max-w-md">
          <CardContent className="pt-6">
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>{tokenError}</AlertDescription>
            </Alert>
            <div className="mt-4 text-center">
              <p className="text-sm text-muted-foreground mb-4">
                Contact your administrator for a new invitation link.
              </p>
              <Link to="/login">
                <Button variant="outline">Back to Login</Button>
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Show loading state while validating token
  if (isValidatingToken) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center p-4">
        <div className="text-center mb-6">
          <img src="/Logo.png" width={200} alt="Miloq Logo" />
        </div>
        <Card className="w-full max-w-md">
          <CardContent className="pt-6">
            <div className="flex items-center justify-center space-x-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              <span>Validating invitation...</span>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // Block public signup if no invitation token
  if (!token) {
    return (
      <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center p-4">
        <div className="text-center mb-6">
          <img src="/Logo.png" width={200} alt="Miloq Logo" />
        </div>
        <Card className="w-full max-w-md">
          <CardHeader className="text-center">
            <CardTitle className="text-2xl font-bold text-primary">
              Invitation Required
            </CardTitle>
            <CardDescription>
              Account creation is by invitation only
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                You need an invitation to create an account. Please contact your administrator for an invitation link.
              </AlertDescription>
            </Alert>
            <div className="mt-6 text-center">
              <p className="text-sm text-muted-foreground">
                Already have an account?{" "}
                <Link
                  to="/login"
                  className="text-primary hover:text-primary/80 underline underline-offset-4"
                >
                  Sign in
                </Link>
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  const onSubmit = async (data: SignupForm | InvitationSignupForm) => {
    if (isInvitationMode && token) {
      // Invitation-based signup
      const invitationData = {
        ...(data as InvitationSignupForm),
        token,
      };

      signupWithInvitationMutation.mutate(invitationData, {
        onSuccess: () => {
          form.reset();
        },
      });
    } else {
      // Regular signup (this path shouldn't be reached with current logic)
      signupMutation.mutate(data as SignupForm, {
        onSuccess: () => {
          form.reset();
        },
      });
    }
  };

  return (
    <div className="min-h-screen bg-gradient-subtle flex flex-col items-center justify-center p-4">
      <div className="text-center mb-6">
        <img src="/Logo.png" width={200} alt="Miloq Logo" />
      </div>
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <CardTitle className="text-2xl font-bold text-primary">
            Create Account
          </CardTitle>
          <CardDescription>
            {isInvitationMode
              ? `Complete your registration for ${invitationEmail}`
              : "Join Miloq AI to manage your localization QA projects"
            }
          </CardDescription>
        </CardHeader>
        <CardContent>
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
              <FormField
                control={form.control}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Full Name</FormLabel>
                    <FormControl>
                      <Input placeholder="Enter your full name" {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {/* Show email field for regular signup, disabled field for invitation */}
              {isInvitationMode ? (
                <FormItem>
                  <FormLabel>Email</FormLabel>
                  <FormControl>
                    <Input
                      value={invitationEmail || ""}
                      disabled
                      className="bg-muted"
                    />
                  </FormControl>
                </FormItem>
              ) : (
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Email</FormLabel>
                      <FormControl>
                        <Input
                          placeholder="Enter your email"
                          type="email"
                          {...field}
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              )}

              <FormField
                control={form.control}
                name="password"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Password</FormLabel>
                    <FormControl>
                      <Input
                        placeholder="Enter your password (min 6 characters)"
                        type="password"
                        {...field}
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              <Button
                type="submit"
                className="w-full"
                disabled={
                  (isInvitationMode ? signupWithInvitationMutation.isPending : signupMutation.isPending)
                }
              >
                {(isInvitationMode ? signupWithInvitationMutation.isPending : signupMutation.isPending) ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Creating Account...
                  </>
                ) : (
                  "Create Account"
                )}
              </Button>
            </form>
          </Form>

          <div className="mt-6 text-center">
            <p className="text-sm text-muted-foreground">
              Already have an account?{" "}
              <Link
                to="/login"
                className="text-primary hover:text-primary/80 underline underline-offset-4"
              >
                Sign in
              </Link>
            </p>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}