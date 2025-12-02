import { Controller, Post, Body, HttpCode, HttpStatus, UseGuards, Get, Param, Req, Put, Delete } from '@nestjs/common';
import { ApiTags, ApiOperation, ApiResponse, ApiBearerAuth } from '@nestjs/swagger';
import type { Request } from 'express';
import { AuthService } from './auth.service';
import { SignupDto } from './dto/signup.dto';
import { LoginDto } from './dto/login.dto';
import { InviteUserDto } from './dto/invite-user.dto';
import { SignupWithInvitationDto } from './dto/signup-with-invitation.dto';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';

@ApiTags('Authentication')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Post('signup')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'User registration' })
  @ApiResponse({
    status: 201,
    description: 'User successfully registered',
  })
  @ApiResponse({ status: 409, description: 'User already exists' })
  async signup(@Body() signupDto: SignupDto) {
    const result = await this.authService.signup(signupDto);
    return {
      status: 201,
      message: 'User registered successfully',
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'User login' })
  @ApiResponse({
    status: 200,
    description: 'User successfully logged in',
  })
  @ApiResponse({ status: 401, description: 'Invalid credentials' })
  async login(@Body() loginDto: LoginDto) {
    const result = await this.authService.login(loginDto);
    return {
      status: 200,
      message: 'User logged in successfully',
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Post('invite')
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Invite user (Admin only)' })
  @ApiResponse({ status: 200, description: 'Invitation sent successfully' })
  @ApiResponse({ status: 409, description: 'User already exists or invitation already sent' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async inviteUser(@Body() inviteUserDto: InviteUserDto, @Req() req: Request) {
    const user = (req as any).user;

    // Check if user is admin
    if (!user || user.role !== 'admin') {
      return {
        status: 403,
        message: 'Forbidden: Admin access required',
        timestamp: new Date().toISOString(),
      };
    }

    const result = await this.authService.inviteUser(inviteUserDto, user.id);
    return {
      status: 200,
      message: result.message,
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Post('signup-with-invitation')
  @HttpCode(HttpStatus.CREATED)
  @ApiOperation({ summary: 'Sign up with invitation token' })
  @ApiResponse({ status: 201, description: 'User successfully registered' })
  @ApiResponse({ status: 400, description: 'Invalid or expired invitation' })
  @ApiResponse({ status: 409, description: 'User already exists' })
  async signupWithInvitation(@Body() signupWithInvitationDto: SignupWithInvitationDto) {
    const result = await this.authService.signupWithInvitation(signupWithInvitationDto);
    return {
      status: 201,
      message: 'User registered successfully',
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('invitations')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all invitations (Admin only)' })
  @ApiResponse({ status: 200, description: 'Invitations retrieved successfully' })
  async getInvitations(@Req() req: Request) {
    const user = (req as any).user;

    // Check if user is admin
    if (!user || user.role !== 'admin') {
      return {
        status: 403,
        message: 'Forbidden: Admin access required',
        timestamp: new Date().toISOString(),
      };
    }

    const result = await this.authService.getInvitations();
    return {
      status: 200,
      message: 'Invitations retrieved successfully',
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('invitation/:token')
  @ApiOperation({ summary: 'Get invitation by token' })
  @ApiResponse({ status: 200, description: 'Invitation found' })
  @ApiResponse({ status: 404, description: 'Invitation not found or expired' })
  async getInvitationByToken(@Param('token') token: string) {
    const invitation = await this.authService.getInvitationByToken(token);
    if (!invitation) {
      return {
        status: 404,
        message: 'Invitation not found or expired',
        timestamp: new Date().toISOString(),
      };
    }

    return {
      status: 200,
      message: 'Invitation found',
      data: { email: invitation.email },
      timestamp: new Date().toISOString(),
    };
  }

  @Get('user/ai-preference')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get user AI preference' })
  @ApiResponse({ status: 200, description: 'User AI preference retrieved' })
  async getUserAIPreference(@Req() req: Request) {
    const user = (req as any).user;
    const result = await this.authService.getUserAIPreference(user.id);
    return {
      status: 200,
      message: 'User AI preference retrieved successfully',
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Put('user/ai-preference')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update user AI preference' })
  @ApiResponse({ status: 200, description: 'User AI preference updated' })
  async updateUserAIPreference(@Body('aiMode') aiMode: string | null, @Req() req: Request) {
    const user = (req as any).user;
    const result = await this.authService.updateUserAIPreference(user.id, aiMode);
    return {
      status: 200,
      message: aiMode
        ? 'User AI preference updated successfully'
        : 'User AI preference cleared, using global default',
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('users')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get all users (Admin only)' })
  @ApiResponse({ status: 200, description: 'Users retrieved successfully' })
  async getAllUsers(@Req() req: Request) {
    const user = (req as any).user;

    // Check if user is admin
    if (!user || user.role !== 'admin') {
      return {
        status: 403,
        message: 'Forbidden: Admin access required',
        timestamp: new Date().toISOString(),
      };
    }

    const result = await this.authService.getAllUsers();
    return {
      status: 200,
      message: 'Users retrieved successfully',
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Put('users/:userId/ai-preference')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update user AI preference by admin (Admin only)' })
  @ApiResponse({ status: 200, description: 'User AI preference updated' })
  async updateUserAIPreferenceByAdmin(
    @Param('userId') userId: string,
    @Body('aiMode') aiMode: string | null,
    @Req() req: Request,
  ) {
    const user = (req as any).user;

    // Check if user is admin
    if (!user || user.role !== 'admin') {
      return {
        status: 403,
        message: 'Forbidden: Admin access required',
        timestamp: new Date().toISOString(),
      };
    }

    const result = await this.authService.updateUserAIPreferenceByAdmin(userId, aiMode);
    return {
      status: 200,
      message: aiMode
        ? 'User AI preference updated successfully'
        : 'User AI preference cleared, using global default',
      data: result,
      timestamp: new Date().toISOString(),
    };
  }

  @Get('test-supabase-auth')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Test Supabase authentication (returns authenticated user info)' })
  @ApiResponse({ status: 200, description: 'Supabase authentication successful' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  async testSupabaseAuth(@Req() req: Request) {
    const user = (req as any).user;
    return {
      status: 200,
      message: 'Supabase authentication successful',
      data: {
        user: {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          createdAt: user.createdAt,
        },
        authMethod: 'Authenticated successfully with Supabase JWT',
      },
      timestamp: new Date().toISOString(),
    };
  }
}
