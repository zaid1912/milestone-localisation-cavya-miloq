"use client";

import React, { createContext, useContext, useEffect, useState } from "react";
import { createClient } from "@/utils/supabase/client";

interface User {
  id: string;
  email: string;
  firstName?: string;
  lastName?: string;
  fullName?: string;
  role: "superadmin" | "user" | "marketing";
  userRoleLabel?: "linguist" | "project_manager" | "lsp_owner" | "translation_manager" | "other";
  provider?: string;
}

interface UserContextType {
  user: User | null;
  loading: boolean;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
}

const UserContext = createContext<UserContextType | undefined>(undefined);

export const UserProvider = ({ children }: { children: React.ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const supabase = createClient();

  const fetchUserDetails = async () => {
    try {
      const { data } = await supabase.auth.getUser();

      if (data?.user) {
        const userId = data.user.id;
        const email = data.user.email ?? "";
        const firstName = data.user.user_metadata?.first_name ?? "";
        const lastName = data.user.user_metadata?.last_name ?? "";
        const fullName = data.user.user_metadata?.full_name ?? "";
        const provider = data.user.app_metadata?.provider ?? "";

        // Explicitly define the expected response type
        type RoleResponse = { roles: { role_type: "superadmin" | "user" | "marketing" } | null };

        // Fetch user roles
        const { data: rolesData, error: rolesError } = (await supabase
          .from("user_roles")
          .select("roles(role_type)")
          .eq("user_id", userId)) as {
          data: RoleResponse[] | null;
          // eslint-disable-next-line @typescript-eslint/no-explicit-any
          error: any;
        };

        if (rolesError) throw rolesError;

        // Fetch user_role_label from user_meta table
        const { data: userMetaData } = await supabase
          .from("user_meta")
          .select("user_role_label")
          .eq("id", userId)
          .single();

        // Extract role types
        const roles = (rolesData
          ?.map((r) => r.roles?.role_type)
          .filter((v): v is "superadmin" | "user" | "marketing" => Boolean(v)) ) || [];

        // Determine the user's role
        let role: User["role"];
        if (roles.includes("superadmin")) {
          role = "superadmin";
        } else if (roles.includes("marketing")) {
          role = "marketing";
        } else {
          role = "user";
        }

        setUser({
          id: userId,
          email,
          role,
          userRoleLabel: userMetaData?.user_role_label || undefined,
          firstName,
          lastName,
          fullName,
          provider,
        });
      }
    } catch (err) {
      console.error("Error fetching user:", err);
      setUser(null);
    }
  };

  const refreshUser = async () => {
    setLoading(true);
    try {
      await fetchUserDetails();
    } catch (error) {
      console.error("Error refreshing user:", error);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const checkUser = async () => {
      await fetchUserDetails();
      setLoading(false);
    };

    const { data: subscription } = supabase.auth.onAuthStateChange(() => {
      checkUser();
    });

    checkUser();

    return () => {
      subscription?.subscription?.unsubscribe();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [supabase]);

  const logout = async () => {
    await supabase.auth.signOut();
    setUser(null);
  };

  return (
    <UserContext.Provider value={{ user, loading, logout, refreshUser }}>
      {children}
    </UserContext.Provider>
  );
};

export const useUser = () => {
  const context = useContext(UserContext);
  if (!context) {
    throw new Error("useUser must be used within a UserProvider");
  }
  return context;
};
