"use client";

import { useLayoutEffect } from "react";

interface MiloqEmbedWrapperProps {
  accessToken: string;
  userId: string;
  userEmail: string;
  path?: string;
}

export default function MiloqEmbedWrapper({
  accessToken,
  userId,
  userEmail,
  path = "",
}: MiloqEmbedWrapperProps) {
  // Use useLayoutEffect to sync token synchronously BEFORE paint
  // This eliminates the render waterfall and hydration blocking
  useLayoutEffect(() => {
    try {
      // Check if user has changed (different userId than previously stored)
      const previousUserId = localStorage.getItem("supabase-user-id");
      const userChanged = previousUserId && previousUserId !== userId;

      if (userChanged) {
        // Clear Miloq's persisted auth store when user changes
        console.log("[Cavya → Miloq] User changed, clearing old auth data");
        localStorage.removeItem("auth-store");
      }

      localStorage.setItem("supabase-token", accessToken);
      localStorage.setItem("supabase-user-id", userId);
      localStorage.setItem("supabase-user-email", userEmail);

      console.log("[Cavya → Miloq] Auth synced:", { userId, userEmail });
    } catch (error) {
      console.error("[Cavya → Miloq] Failed to sync token:", error);
    }
  }, [accessToken, userId, userEmail]);

  // Render iframe immediately - no loading state needed
  // Token is synced synchronously before paint via useLayoutEffect
  return (
    <div className="flex flex-col h-full w-full">
      <iframe
        src={`/miloq-app${path}`}
        className="w-full h-[calc(100vh-50px)] border-0"
        title="Miloq Translation QA"
        allow="clipboard-read; clipboard-write"
      />
    </div>
  );
}
