import {
  Controller,
  Get,
  Post,
  Body,
  Patch,
  Param,
  Delete,
  UseGuards,
  Request,
  Query,
  ForbiddenException,
} from '@nestjs/common';
import { GetUser } from '../auth/decorators/get-user.decorator';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiQuery,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ProjectsService } from './projects.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';

@ApiTags('Projects')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('projects')
export class ProjectsController {
  constructor(private readonly projectsService: ProjectsService) {}

  @Post()
  @ApiOperation({
    summary: 'Create a new project',
    description:
      'Create a new translation project for the authenticated user. Project titles must be unique within your own projects.',
  })
  @ApiResponse({
    status: 201,
    description: 'Project created successfully',
  })
  @ApiResponse({
    status: 400,
    description: 'Invalid input data',
  })
  @ApiResponse({
    status: 409,
    description: 'Project title already exists for this user',
    schema: {
      example: {
        statusCode: 409,
        message: 'You already have a project with this title',
        error: 'Conflict',
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  create(@Body() createProjectDto: CreateProjectDto, @Request() req) {
    return this.projectsService.create(createProjectDto, req.user.id);
  }

  @Get()
  @ApiOperation({
    summary: 'Get all projects',
    description: 'Retrieve projects with optional pagination. Admins can see all projects, regular users can only see their own projects.',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number (1-based)',
    example: 1,
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Number of items per page',
    example: 10,
  })
  @ApiResponse({
    status: 200,
    description: 'Projects retrieved successfully',
    schema: {
      type: 'object',
      properties: {
        data: {
          type: 'array',
          description: 'Array of projects',
        },
        meta: {
          type: 'object',
          properties: {
            total: { type: 'number', description: 'Total number of projects' },
            page: { type: 'number', description: 'Current page number' },
            limit: { type: 'number', description: 'Number of items per page' },
            totalPages: { type: 'number', description: 'Total number of pages' },
          },
        },
      },
    },
  })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  findAll(
    @Request() req,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    const pageNum = page ? parseInt(page, 10) : undefined;
    const limitNum = limit ? parseInt(limit, 10) : undefined;
    return this.projectsService.findAll(req.user.id, req.user.role, pageNum, limitNum);
  }

  @Get('archived')
  @ApiOperation({
    summary: 'List archived (deleted) projects — admin only',
    description:
      'Returns the slim breadcrumb retained after a project is deleted (title, creator snapshot, dates, total cost). Admin role required.',
  })
  @ApiResponse({ status: 200, description: 'Archived projects retrieved successfully' })
  @ApiResponse({ status: 403, description: 'Forbidden — admin role required' })
  async findArchived(@GetUser('id') userId: string, @GetUser('role') role: string) {
    if (role !== 'admin') {
      throw new ForbiddenException('Admin role required');
    }
    return this.projectsService.findArchived(userId);
  }

  @Get(':id')
  @ApiOperation({
    summary: 'Get project by ID',
    description: 'Retrieve a specific project by its ID. Admins can view any project, regular users can only view their own projects.',
  })
  @ApiResponse({
    status: 200,
    description: 'Project retrieved successfully',
  })
  @ApiResponse({ status: 404, description: 'Project not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  findOne(@Param('id') id: string, @Request() req) {
    return this.projectsService.findOne(id, req.user.id, req.user.role);
  }

  @Patch(':id')
  @ApiOperation({
    summary: 'Update project',
    description:
      'Update an existing project. Admins can update any project, regular users can only update their own projects. Project title must be unique within your own projects.',
  })
  @ApiResponse({
    status: 200,
    description: 'Project updated successfully',
  })
  @ApiResponse({ status: 404, description: 'Project not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  update(
    @Param('id') id: string,
    @Body() updateProjectDto: UpdateProjectDto,
    @Request() req,
  ) {
    return this.projectsService.update(id, updateProjectDto, req.user.id, req.user.role);
  }

  @Delete(':id')
  @ApiOperation({
    summary: 'Delete project',
    description: 'Delete a project and all associated files. Admins can delete any project.',
  })
  @ApiResponse({
    status: 200,
    description: 'Project deleted successfully',
    schema: {
      type: 'object',
      properties: {
        message: {
          type: 'string',
          example: 'Project deleted successfully',
        },
      },
    },
  })
  @ApiResponse({ status: 404, description: 'Project not found' })
  @ApiResponse({ status: 401, description: 'Unauthorized' })
  remove(@Param('id') id: string, @Request() req) {
    return this.projectsService.remove(id, req.user.id, req.user.role);
  }

  @Get('admin/usage-overview')
  @ApiOperation({
    summary: 'Get usage overview for all projects (Admin only)',
    description: 'Returns all projects with aggregated metrics including cost, tokens, file counts, and QA analysis counts. Admin access required.',
  })
  @ApiResponse({
    status: 200,
    description: 'Projects with usage metrics retrieved successfully',
  })
  @ApiResponse({
    status: 403,
    description: 'Forbidden: Admin access required',
  })
  async getAdminUsageOverview(@GetUser('id') userId: string, @GetUser('role') role: string) {
    // Check if user is admin
    if (!role || role !== 'admin') {
      return {
        status: 403,
        message: 'Forbidden: Admin access required',
        timestamp: new Date().toISOString(),
      };
    }

    return this.projectsService.getAdminUsageOverview(userId);
  }
}
