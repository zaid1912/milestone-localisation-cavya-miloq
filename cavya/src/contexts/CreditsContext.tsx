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

    // Listen for credit updates from Miloq (embedded)
    const handleCreditsUpdate = () => {
      console.log('[CreditsContext] Received miloq-credits-updated event, refetching credits...');
      fetchCredits();
    };

    window.addEventListener('miloq-credits-updated', handleCreditsUpdate);

    // Cleanup
    return () => {
      window.removeEventListener('miloq-credits-updated', handleCreditsUpdate);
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
