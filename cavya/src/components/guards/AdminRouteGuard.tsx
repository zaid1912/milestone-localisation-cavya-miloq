// src/components/guards/AdminRouteGuard.tsx
"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useUser } from "@/contexts/UserContext";
import LoadingState from "@/components/shared/LoadingState";

interface AdminRouteGuardProps {
  children: React.ReactNode;
}

const AdminRouteGuard = ({ children }: AdminRouteGuardProps) => {
  const { user, loading } = useUser();
  const allowedRoles = ["superadmin", "marketing"];
  const router = useRouter();

  useEffect(() => {
    // If finished loading and either no user or not a superadmin
    if (!loading && (!user || !allowedRoles.includes(user.role))) {
      router.push("/unauthorized");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, loading, router]);

  // Show loading while checking auth status
  if (loading || !user || !allowedRoles.includes(user.role)) {
    return <LoadingState />;
  }

  // If we reach here, the user is a superadmin
  return <>{children}</>;
};

export default AdminRouteGuard;
