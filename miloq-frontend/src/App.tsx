import { useEffect } from "react";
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
import Dashboard from "./pages/Dashboard";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ProjectsList from "./pages/projects/ProjectsList";
import NewProject from "./pages/projects/NewProject";
import ProjectDetail from "./pages/projects/ProjectDetail";
import Settings from "./pages/Settings";
import Usage from "./pages/admin/Usage";
import NotFound from "./pages/NotFound";

const queryClient = new QueryClient();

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
        <Route path="/login" element={<Login />} />
        <Route path="/signup" element={<Signup />} />
        <Route
          path="/"
          element={
            <ProtectedRoute>
              <AppLayout />
            </ProtectedRoute>
          }
        >
          <Route index element={<Dashboard />} />
          <Route path="projects" element={<ProjectsList />} />
          <Route path="new-project" element={<NewProject />} />
          <Route path="projects/:id" element={<ProjectDetail />} />
          <Route path="settings" element={<AdminRoute><Settings /></AdminRoute>} />
          <Route path="admin/usage" element={<AdminRoute><Usage /></AdminRoute>} />
          {/* ADD ALL CUSTOM ROUTES ABOVE THE CATCH-ALL "*" ROUTE */}
          <Route path="*" element={<NotFound />} />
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
