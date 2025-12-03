"use client";

import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

interface MiloqEmbedWrapperProps {
  accessToken: string;
  userId: string;
  userEmail: string;
}

export default function MiloqEmbedWrapper({
  accessToken,
  userId,
  userEmail,
}: MiloqEmbedWrapperProps) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    // Sync token to localStorage for Miloq frontend
    try {
      localStorage.setItem("supabase-token", accessToken);
      localStorage.setItem("supabase-user-id", userId);
      localStorage.setItem("supabase-user-email", userEmail);

      console.log("[Cavya → Miloq] Auth synced:", { userId, userEmail });
      setMounted(true);
    } catch (error) {
      console.error("[Cavya → Miloq] Failed to sync token:", error);
    }
  }, [accessToken, userId, userEmail]);

  // Show loading during initial render (avoid hydration mismatch)
  if (!mounted) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-200px)]">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full">
      {/* Full-screen iframe */}
      <iframe
        src="/miloq-app"
        className="w-full h-[calc(100vh-50px)] border-0"
        title="Miloq Translation QA"
        allow="clipboard-read; clipboard-write"
      />
    </div>
  );
}
