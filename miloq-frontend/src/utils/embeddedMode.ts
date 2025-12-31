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

/**
 * Gets the URL prefix based on embedded mode
 * - Embedded mode (in Cavya): /miloq
 * - Standalone mode: empty string
 */
export function getUrlPrefix(): string {
  return isEmbeddedMode() ? '/miloq' : '';
}

/**
 * Constructs a full URL path based on embedded mode
 * @param path - The path without prefix (e.g., '/projects/123')
 * @returns Full path with correct prefix for current mode
 */
export function buildUrl(path: string): string {
  const prefix = getUrlPrefix();
  // Ensure path starts with /
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${prefix}${normalizedPath}`;
}
