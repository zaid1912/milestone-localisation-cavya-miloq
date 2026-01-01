import { useEffect, lazy, Suspense } from "react";
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route } from "react-router-dom";
import { AppLayout } from "./components/layout/AppLayout";
import { ProtectedRoute } from "./components/auth/ProtectedRoute";
import { AdminRoute } from "./components/auth/AdminRoute";
import { useAuthStore } from "./store/useAuthStore";
import { isEmbeddedMode } from "./utils/embeddedMode";
import { useSupabaseAuth } from "./hooks/useSupabaseAuth";
import { Loader2 } from "lucide-react";

// Eager load only critical auth pages
import Login from "./pages/Login";
import Signup from "./pages/Signup";

// Lazy load all authenticated pages for better initial load performance
const Dashboard = lazy(() => import("./pages/Dashboard"));
const ProjectsList = lazy(() => import("./pages/projects/ProjectsList"));
const NewProject = lazy(() => import("./pages/projects/NewProject"));
const ProjectDetail = lazy(() => import("./pages/projects/ProjectDetail"));
const Settings = lazy(() => import("./pages/Settings"));
const Usage = lazy(() => import("./pages/admin/Usage"));
const NotFound = lazy(() => import("./pages/NotFound"));

const queryClient = new QueryClient();

// Loading fallback component for lazy-loaded pages
const PageLoader = () => (
  <div className="flex items-center justify-center min-h-screen">
    <Loader2 className="h-8 w-8 animate-spin text-primary" />
  </div>
);

// Inner component that handles auth initialization
// Must be inside QueryClientProvider to use React Query hooks
const AppContent = () => {
  const { initializeAuth, setAuth, isAuthenticated } = useAuthStore();
  const embedded = isEmbeddedMode();

  // Fetch user from backend when in embedded mode
  const { data: supabaseUser } = useSupabaseAuth(
    embedded && !isAuthenticated
  );

  useEffect(() => {
    initializeAuth();
  }, [initializeAuth]);

  // When Supabase user is fetched, set auth
  useEffect(() => {
    if (embedded && supabaseUser && !isAuthenticated) {
      const token = localStorage.getItem('supabase-token');
      if (token) {
        setAuth(supabaseUser, token);
      }
    }
  }, [embedded, supabaseUser, isAuthenticated, setAuth]);

  // Set basename to "/miloq-app" when in embedded mode (matches Cavya's iframe src)
  const basename = embedded ? "/miloq-app" : "";

  return (
    <BrowserRouter basename={basename}>
      <Routes>
        {/* Auth pages - eager loaded */}
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />

        {/* Protected pages - lazy loaded with Suspense */}
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Suspense fallback={<PageLoader />}><Dashboard /></Suspense>} />
          <Route path="projects" element={<Suspense fallback={<PageLoader />}><ProjectsList /></Suspense>} />
          <Route path="new-project" element={<Suspense fallback={<PageLoader />}><NewProject /></Suspense>} />
          <Route path="projects/:id" element={<Suspense fallback={<PageLoader />}><ProjectDetail /></Suspense>} />
          <Route
            path="settings"
            element={
              <AdminRoute>
                <Suspense fallback={<PageLoader />}><Settings /></Suspense>
              </AdminRoute>
            }
          />
          <Route
            path="admin/usage"
            element={
              <AdminRoute>
                <Suspense fallback={<PageLoader />}><Usage /></Suspense>
              </AdminRoute>
            }
          />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<Suspense fallback={<PageLoader />}><NotFound /></Suspense>} />
        </Route>
      </Routes>
    </BrowserRouter>
  );
};

const App = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider>
        <Toaster />
        <Sonner />
        <AppContent />
      </TooltipProvider>
    </QueryClientProvider>
  );
};

export default App;
