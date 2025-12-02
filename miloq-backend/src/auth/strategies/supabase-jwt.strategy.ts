import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy, ExtractJwt } from 'passport-jwt';
import { PrismaService } from '../../database/prisma.service';
import { SupabaseAuthService } from '../supabase-auth.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class SupabaseJwtStrategy extends PassportStrategy(Strategy, 'supabase-jwt') {
  constructor(
    private prisma: PrismaService,
    private supabaseAuthService: SupabaseAuthService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKeyProvider: async (request, rawJwtToken, done) => {
        // We don't use a secret here because Supabase validates the token
        // This is just to satisfy Passport's requirements
        done(null, 'supabase');
      },
      passReqToCallback: true,
    });
  }

  async validate(req: any, payload: any) {
    try {
      // Extract the raw token from the Authorization header
      const authHeader = req.headers.authorization;
      if (!authHeader || !authHeader.startsWith('Bearer ')) {
        throw new UnauthorizedException('No token provided');
      }

      const token = authHeader.substring(7); // Remove 'Bearer ' prefix

      // Verify token with Supabase and get user data
      const supabaseUserData = await this.supabaseAuthService.getUserFromToken(token);

      // Check if user exists in Miloq database
      let user = await this.prisma.user.findUnique({
        where: { id: supabaseUserData.id },
      });

      // If user doesn't exist, create them (JIT provisioning)
      if (!user) {
        console.log(`JIT provisioning user: ${supabaseUserData.email} with role: ${supabaseUserData.role}`);

        // Create a dummy password hash (won't be used for Supabase auth)
        const dummyPassword = await bcrypt.hash(`supabase-user-${supabaseUserData.id}`, 10);

        user = await this.prisma.user.create({
          data: {
            id: supabaseUserData.id, // Use Supabase user ID
            name: supabaseUserData.name,
            email: supabaseUserData.email,
            password: dummyPassword,
            role: supabaseUserData.role,
          },
        });

        console.log(`User created successfully: ${user.id} (${user.email}) as ${user.role}`);
      } else {
        // User exists, but update role in case it changed in Cavya
        if (user.role !== supabaseUserData.role) {
          console.log(
            `Updating user role: ${user.email} from ${user.role} to ${supabaseUserData.role}`,
          );
          user = await this.prisma.user.update({
            where: { id: user.id },
            data: { role: supabaseUserData.role },
          });
        }
      }

      // Return user object to be attached to request
      return user;
    } catch (error) {
      console.error('SupabaseJwtStrategy validation error:', error);
      throw new UnauthorizedException('Invalid Supabase token');
    }
  }
}
