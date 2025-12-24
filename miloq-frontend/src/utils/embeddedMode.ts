/**
 * Detects if Miloq is running in embedded mode (inside Cavya)
 */
export function isEmbeddedMode(): boolean {
  return !!localStorage.getItem('supabase-token');
}

/**
 * Gets Supabase tokens from localStorage
 */
export function getSupabaseTokens() {
  return {
    token: localStorage.getItem('supabase-token'),
    userId: localStorage.getItem('supabase-user-id'),
    userEmail: localStorage.getItem('supabase-user-email'),
  };
}

/**
 * Gets the active auth token (Supabase or Miloq)
 * Priority: supabase-token > auth-token
 */
export function getActiveToken(): string | null {
  return localStorage.getItem('supabase-token') || localStorage.getItem('auth-token');
}

/**
 * Clears Supabase tokens from localStorage
 */
export function clearSupabaseTokens() {
  localStorage.removeItem('supabase-token');
  localStorage.removeItem('supabase-user-id');
  localStorage.removeItem('supabase-user-email');
}
