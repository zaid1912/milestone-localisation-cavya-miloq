import { Navigate } from "react-router-dom";
import { useAuthStore } from "@/store/useAuthStore";
import { isEmbeddedMode } from "@/utils/embeddedMode";

interface ProtectedRouteProps {
  children: React.ReactNode;
}

export function ProtectedRoute({ children }: ProtectedRouteProps) {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  if (!isAuthenticated) {
    // In embedded mode, show error message instead of redirecting
    if (isEmbeddedMode()) {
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
