import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  BadRequestException,
  ForbiddenException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import * as crypto from 'crypto';
import { PrismaService } from '../database/prisma.service';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { InviteUserDto } from './dto/invite-user.dto';
import { SignupWithInvitationDto } from './dto/signup-with-invitation.dto';
import { JwtPayload } from '../common/interfaces/jwt-payload.interface';
import { EmailService } from '../common/services/email.service';
import { AIProvidersService } from '../ai-providers/ai-providers.service';

@Injectable()
export class AuthService {
  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private emailService: EmailService,
    private aiProvidersService: AIProvidersService,
  ) {}

  async signup(signupDto: SignupDto) {
    const { name, email, password } = signupDto;

    // Check if user already exists
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user
    const user = await this.prisma.user.create({
      data: {
        name,
        email,
        password: hashedPassword,
      },
    });

    // Generate JWT token
    const payload: JwtPayload = { sub: user.id, email: user.email };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }

  async login(loginDto: LoginDto) {
    const { email, password } = loginDto;

    // Find user
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);

    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Generate JWT token
    const payload: JwtPayload = { sub: user.id, email: user.email };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    };
  }

  async validateUser(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
    });
  }

  async inviteUser(inviteUserDto: InviteUserDto, inviterId: string) {
    const { email } = inviteUserDto;

    // Check if user already exists
    const existingUser = await this.prisma.user.findUnique({
      where: { email },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Check if there's already a pending invitation
    const existingInvitation = await this.prisma.invitation.findFirst({
      where: {
        email,
        status: 'pending',
        expiresAt: { gt: new Date() },
      },
    });

    if (existingInvitation) {
      throw new ConflictException('Invitation already sent to this email');
    }

    // Generate secure token
    const token = crypto.randomBytes(32).toString('hex');

    // Create invitation (expires in 7 days)
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const invitation = await this.prisma.invitation.create({
      data: {
        email,
        token,
        invitedBy: inviterId,
        expiresAt,
      },
      include: {
        inviter: true,
      },
    });

    // Send invitation email
    await this.emailService.sendInvitationEmail(
      email,
      token,
      invitation.inviter.name
    );

    return {
      message: 'Invitation sent successfully',
      invitationId: invitation.id,
    };
  }

  async signupWithInvitation(signupWithInvitationDto: SignupWithInvitationDto) {
    const { name, password, token } = signupWithInvitationDto;

    // Find valid invitation
    const invitation = await this.prisma.invitation.findFirst({
      where: {
        token,
        status: 'pending',
        expiresAt: { gt: new Date() },
      },
    });

    if (!invitation) {
      throw new BadRequestException('Invalid or expired invitation');
    }

    // Check if user already exists
    const existingUser = await this.prisma.user.findUnique({
      where: { email: invitation.email },
    });

    if (existingUser) {
      throw new ConflictException('User with this email already exists');
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 10);

    // Create user and update invitation in a transaction
    const result = await this.prisma.$transaction(async (prisma) => {
      const user = await prisma.user.create({
        data: {
          name,
          email: invitation.email,
          password: hashedPassword,
        },
      });

      await prisma.invitation.update({
        where: { id: invitation.id },
        data: {
          status: 'accepted',
          usedAt: new Date(),
        },
      });

      return user;
    });

    // Generate JWT token
    const payload: JwtPayload = { sub: result.id, email: result.email };
    const accessToken = this.jwtService.sign(payload);

    return {
      accessToken,
      user: {
        id: result.id,
        name: result.name,
        email: result.email,
        role: result.role,
      },
    };
  }

  async getInvitationByToken(token: string) {
    return this.prisma.invitation.findFirst({
      where: {
        token,
        status: 'pending',
        expiresAt: { gt: new Date() },
      },
    });
  }

  async getInvitations() {
    return this.prisma.invitation.findMany({
      include: {
        inviter: {
          select: {
            name: true,
            email: true,
          },
        },
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // Get user's AI preference with fallback to global setting
  async getUserAIPreference(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { preferredAiMode: true },
    });

    const globalSettings = await this.aiProvidersService.getAppSettings();

    return {
      preferredAiMode: user?.preferredAiMode || null,
      globalAiMode: globalSettings.aiMode,
      effectiveAiMode: user?.preferredAiMode || globalSettings.aiMode,
      isUsingGlobal: !user?.preferredAiMode,
    };
  }

  // Update user's AI preference
  async updateUserAIPreference(userId: string, aiMode: string | null) {
    const user = await this.prisma.user.update({
      where: { id: userId },
      data: {
        preferredAiMode: aiMode,
        updatedAt: new Date(),
      },
      select: { preferredAiMode: true },
    });

    return this.getUserAIPreference(userId);
  }

  // Get the effective AI mode for a user (preference or global)
  async getEffectiveAIMode(userId: string): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { preferredAiMode: true },
    });

    if (user?.preferredAiMode) {
      return user.preferredAiMode;
    }

    const globalSettings = await this.aiProvidersService.getAppSettings();
    return globalSettings.aiMode;
  }

  // Get all users (Admin only)
  async getAllUsers() {
    return this.prisma.user.findMany({
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        preferredAiMode: true,
        createdAt: true,
        updatedAt: true,
      },
      orderBy: {
        createdAt: 'desc',
      },
    });
  }

  // Update any user's AI preference (Admin only)
  async updateUserAIPreferenceByAdmin(userId: string, aiMode: string | null) {
    await this.prisma.user.update({
      where: { id: userId },
      data: {
        preferredAiMode: aiMode,
        updatedAt: new Date(),
      },
    });

    return this.getUserAIPreference(userId);
  }
}
