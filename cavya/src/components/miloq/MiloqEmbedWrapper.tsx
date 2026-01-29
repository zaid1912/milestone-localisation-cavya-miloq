"use client";

import {
  useLayoutEffect,
  useEffect,
  useRef,
  useCallback,
  useState,
} from "react";
import { createClient } from "@/utils/supabase/client";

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
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [iframeKey, setIframeKey] = useState(0);
  const supabase = createClient();

  // Sync token to localStorage
  const syncToken = useCallback(
    (token: string) => {
      try {
        const previousUserId = localStorage.getItem("supabase-user-id");
        const userChanged = previousUserId && previousUserId !== userId;

        if (userChanged) {
          console.log("[Cavya → Miloq] User changed, clearing old auth data");
          localStorage.removeItem("auth-store");
        }

        localStorage.setItem("supabase-token", token);
        localStorage.setItem("supabase-user-id", userId);
        localStorage.setItem("supabase-user-email", userEmail);

        console.log("[Cavya → Miloq] Auth synced:", { userId, userEmail });
      } catch (error) {
        console.error("[Cavya → Miloq] Failed to sync token:", error);
      }
    },
    [userId, userEmail],
  );

  useLayoutEffect(() => {
    syncToken(accessToken);
  }, [accessToken, syncToken]);

  useEffect(() => {
    const handleVisibilityChange = async () => {
      if (document.visibilityState === "visible") {
        console.log("[Cavya → Miloq] Tab became visible, checking session...");

        try {
          // Get fresh session - Supabase SDK auto-refreshes if expired
          const { data, error } = await supabase.auth.getSession();

          if (error || !data.session) {
            console.error(
              "[Cavya → Miloq] Session expired or invalid, redirecting to login",
            );
            window.location.href = "/login";
            return;
          }

          const newToken = data.session.access_token;
          const currentToken = localStorage.getItem("supabase-token");

          if (newToken !== currentToken) {
            console.log("[Cavya → Miloq] Token refreshed, updating...");
            syncToken(newToken);

            setIframeKey((prev) => prev + 1);
          }
        } catch (error) {
          console.error("[Cavya → Miloq] Error refreshing session:", error);
        }
      }
    };

    // Check immediately when component mounts
    handleVisibilityChange();

    // Listen for tab visibility changes
    document.addEventListener("visibilitychange", handleVisibilityChange);

    const refreshInterval = setInterval(
      async () => {
        try {
          const { data } = await supabase.auth.getSession();
          if (data.session) {
            const newToken = data.session.access_token;
            const currentToken = localStorage.getItem("supabase-token");
            if (newToken !== currentToken) {
              console.log("[Cavya → Miloq] Periodic token refresh");
              syncToken(newToken);
            }
          }
        } catch (error) {
          console.error("[Cavya → Miloq] Periodic refresh error:", error);
        }
      },
      50 * 60 * 1000,
    ); // 50 minutes

    return () => {
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      clearInterval(refreshInterval);
    };
  }, [supabase, syncToken]);

  return (
    <div className="flex flex-col h-full w-full">
      <iframe
        key={iframeKey}
        ref={iframeRef}
        src={`/miloq-app${path}`}
        className="w-full h-[calc(100vh-50px)] border-0"
        title="Miloq Translation QA"
        allow="clipboard-read; clipboard-write"
      />
    </div>
  );
}
