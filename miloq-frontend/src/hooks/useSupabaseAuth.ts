import { useQuery } from '@tanstack/react-query';
import { api } from '@/lib/api';

interface SupabaseUserResponse {
  status: number;
  message: string;
  data: {
    user: {
      id: string;
      email: string;
      name: string;
      role: string;
    };
  };
}

/**
 * Fetches user info from Miloq backend using Supabase token
 * This triggers JIT (Just-In-Time) user provisioning if user doesn't exist
 */
export function useSupabaseAuth(enabled: boolean) {
  return useQuery({
    queryKey: ['supabase-auth'],
    queryFn: async () => {
      const response = await api.get<SupabaseUserResponse>('/auth/test-supabase-auth');
      return response.data.data.user;
    },
    enabled,
    retry: false,
    staleTime: Infinity, // Don't refetch automatically
  });
}
