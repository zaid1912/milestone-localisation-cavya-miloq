import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';
import { JwtService } from '@nestjs/jwt';
import { SupabaseAuthService } from '../../auth/supabase-auth.service';

@Injectable()
export class JwtAuthGuard extends AuthGuard(['supabase-jwt', 'jwt']) {
  constructor(
    private readonly jwtService: JwtService,
    private readonly supabaseAuthService: SupabaseAuthService,
  ) {
    super();
  }

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = context.switchToHttp().getRequest();

    // Handle SSE endpoints with token query parameter
    if (request.headers.accept === 'text/event-stream' && request.query.token) {
      const token = request.query.token;

      // Try Supabase token first
      try {
        const userData = await this.supabaseAuthService.getUserFromToken(token);
        request.user = { ...userData, sub: userData.id };
        return true;
      } catch (supabaseError) {
        // If Supabase fails, try legacy JWT
        try {
          const decoded = this.jwtService.verify(token);
          request.user = { id: decoded.sub, sub: decoded.sub, ...decoded };
          return true;
        } catch (jwtError) {
          return false;
        }
      }
    }

    // For regular requests, use Passport strategies
    // AuthGuard will automatically try strategies in order: supabase-jwt, then jwt
    try {
      const result = await super.canActivate(context);
      return result as boolean;
    } catch (error) {
      // If both strategies fail, throw unauthorized
      throw new UnauthorizedException('Invalid authentication token');
    }
  }

  handleRequest(err: any, user: any) {
    // If user is found by any strategy, return it
    if (user) {
      return user;
    }

    // If no user and there's an error, throw it
    if (err || !user) {
      throw err || new UnauthorizedException('Authentication failed');
    }

    return user;
  }
}
