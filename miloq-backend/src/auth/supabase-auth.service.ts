import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createClient, SupabaseClient } from '@supabase/supabase-js';

interface SupabaseUser {
  id: string;
  email: string;
  user_metadata: {
    first_name?: string;
    last_name?: string;
    full_name?: string;
  };
  app_metadata: {
    provider?: string;
  };
}

interface UserRole {
  role: 'superadmin' | 'marketing' | 'user';
}

@Injectable()
export class SupabaseAuthService {
  private supabase: SupabaseClient;
  private supabaseAdmin: SupabaseClient; // Admin client for querying user_roles

  constructor(private configService: ConfigService) {
    const supabaseUrl = this.configService.get<string>('SUPABASE_AUTH_URL');
    const supabaseAnonKey = this.configService.get<string>('SUPABASE_AUTH_ANON_KEY');
    const supabaseServiceKey = this.configService.get<string>('SUPABASE_AUTH_SERVICE_ROLE_KEY');

    if (!supabaseUrl || !supabaseAnonKey) {
      throw new Error(
        'SUPABASE_AUTH_URL and SUPABASE_AUTH_ANON_KEY must be defined in environment variables',
      );
    }

    if (!supabaseServiceKey) {
      throw new Error(
        'SUPABASE_AUTH_SERVICE_ROLE_KEY must be defined in environment variables',
      );
    }

    // Regular client for token verification
    this.supabase = createClient(supabaseUrl, supabaseAnonKey);

    // Admin client with service role key for querying user_roles (bypasses RLS)
    this.supabaseAdmin = createClient(supabaseUrl, supabaseServiceKey);
  }

  /**
   * Verify a Supabase JWT token and return the user data
   */
  async verifyToken(token: string): Promise<SupabaseUser> {
    try {
      const { data, error } = await this.supabase.auth.getUser(token);

      if (error || !data.user) {
        throw new UnauthorizedException('Invalid or expired token');
      }

      return data.user as SupabaseUser;
    } catch (error) {
      throw new UnauthorizedException('Token verification failed');
    }
  }

  /**
   * Get user role from Cavya's user_roles table
   * Maps Cavya roles to Miloq roles:
   * - superadmin → admin
   * - marketing → user
   * - user → user
   */
  async getUserRole(userId: string): Promise<'admin' | 'user'> {
    try {
      console.log(`[getUserRole] Fetching role for user: ${userId}`);

      // Query user_roles table to get the user's role using admin client (bypasses RLS)
      const { data, error } = await this.supabaseAdmin
        .from('user_roles')
        .select('roles(role_type)')
        .eq('user_id', userId);

      console.log('[getUserRole] Query result:', { data, error });

      if (error) {
        console.error('Error fetching user role:', error);
        return 'user'; // Default to user role if error
      }

      if (!data || data.length === 0) {
        console.log('[getUserRole] No roles found for user, defaulting to "user"');
        return 'user'; // Default to user if no role found
      }

      // Extract role types from the response
      const roles: string[] = data
        .map((item: any) => item.roles?.role_type)
        .filter((role: string) => role !== null && role !== undefined);

      console.log('[getUserRole] Extracted roles:', roles);

      // Map Cavya roles to Miloq roles
      if (roles.includes('superadmin')) {
        console.log('[getUserRole] Mapping superadmin → admin');
        return 'admin';
      }

      console.log('[getUserRole] Mapping to user role');
      // Both marketing and user map to user role in Miloq
      return 'user';
    } catch (error) {
      console.error('Error in getUserRole:', error);
      return 'user'; // Default to user role on error
    }
  }

  /**
   * Extract complete user information from token
   * Returns user data ready for Miloq database
   */
  async getUserFromToken(token: string): Promise<{
    id: string;
    email: string;
    name: string;
    role: 'admin' | 'user';
  }> {
    const supabaseUser = await this.verifyToken(token);
    const role = await this.getUserRole(supabaseUser.id);

    // Construct name from metadata
    const firstName = supabaseUser.user_metadata?.first_name || '';
    const lastName = supabaseUser.user_metadata?.last_name || '';
    const fullName = supabaseUser.user_metadata?.full_name || '';

    // Use full_name if available, otherwise construct from first and last name
    const name = fullName || `${firstName} ${lastName}`.trim() || supabaseUser.email.split('@')[0];

    return {
      id: supabaseUser.id,
      email: supabaseUser.email,
      name,
      role,
    };
  }
}
