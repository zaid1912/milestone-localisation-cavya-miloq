"use client";

import { creditsService } from "@/app/services/credits.service";
import React, {
  createContext,
  useState,
  useContext,
  useEffect,
  ReactNode,
} from "react";

interface CreditsContextType {
  credits: number | null;
  isLoading: boolean;
  error: string | null;
  refetchCredits: () => Promise<void>;
}

const CreditsContext = createContext<CreditsContextType | undefined>(undefined);

export function useCredits(): CreditsContextType {
  const context = useContext(CreditsContext);
  if (context === undefined) {
    throw new Error("useCredits must be used within a CreditsProvider");
  }
  return context;
}

interface CreditsProviderProps {
  children: ReactNode;
}

export function CreditsProvider({ children }: CreditsProviderProps) {
  const [credits, setCredits] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const fetchCredits = async () => {
    setIsLoading(true);
    try {
      const result = await creditsService.getUserCredits();
      if (!result.error) {
        setCredits(result.credits);
        setError(null);
      } else {
        setError(result.error);
      }
    } catch (err) {
      console.error("Error fetching credits:", err);
      setError("Failed to load credits");
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchCredits();

    // Listen for credit updates from Miloq via localStorage
    // This works across separate JS contexts (Vite app + Next.js app)
    const handleStorageChange = (e: StorageEvent) => {
      if (e.key === 'miloq-credits-updated' && e.newValue) {
        console.log('[CreditsContext] Detected localStorage change, refetching credits...');
        fetchCredits();
      }
    };

    // Listen for custom event (fallback)
    const handleCreditsUpdate = () => {
      console.log('[CreditsContext] Received miloq-credits-updated event, refetching credits...');
      fetchCredits();
    };

    // Storage event fires when localStorage changes in another window/context
    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('miloq-credits-updated', handleCreditsUpdate);

    // Also check localStorage periodically (as a backup)
    let lastCheck = localStorage.getItem('miloq-credits-updated') || '0';
    const pollInterval = setInterval(() => {
      const current = localStorage.getItem('miloq-credits-updated') || '0';
      if (current !== lastCheck) {
        console.log('[CreditsContext] Polling detected credits update, refetching...');
        lastCheck = current;
        fetchCredits();
      }
    }, 2000); // Check every 2 seconds

    // Cleanup
    return () => {
      window.removeEventListener('storage', handleStorageChange);
      window.removeEventListener('miloq-credits-updated', handleCreditsUpdate);
      clearInterval(pollInterval);
    };
  }, []);

  const value = {
    credits,
    isLoading,
    error,
    refetchCredits: fetchCredits,
  };

  return (
    <CreditsContext.Provider value={value}>{children}</CreditsContext.Provider>
  );
}
