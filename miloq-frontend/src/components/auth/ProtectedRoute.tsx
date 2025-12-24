import { Navigate } from "react-router-dom";
import { useAuthStore } from "@/store/useAuthStore";
import { isEmbeddedMode, getSupabaseTokens } from "@/utils/embeddedMode";
import { Loader2 } from "lucide-react";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    // In embedded mode, check if token exists (authentication in progress)
    if (isEmbeddedMode()) {
      const { token } = getSupabaseTokens();

      // If token exists, show loading instead of error (authentication in progress)
      if (token) {
        return (
          <div className="flex items-center justify-center min-h-screen">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
          </div>
        );
      }

      // No token, session actually expired
      return (
        <div className="flex items-center justify-center min-h-screen">
          <div className="text-center">
            <h1 className="text-2xl font-bold mb-4">Session Expired</h1>
            <p className="text-gray-600 mb-4">
              Your Cavya session has expired. Please return to Cavya and try again.
            </p>
            <a
              href="http://localhost:3001"
              className="text-primary hover:underline"
            >
              Return to Cavya
            </a>
          </div>
        </div>
      );
    }

    // In standalone mode, redirect to login
    return <Navigate to="/login" replace />;
  }

  return <>{children}</>;
}
