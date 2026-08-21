import {
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  UseGuards,
  Req,
} from '@nestjs/common';
import {
  ApiTags,
  ApiOperation,
  ApiResponse,
  ApiBearerAuth,
  ApiParam,
  ApiQuery,
  ApiBody,
} from '@nestjs/swagger';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { FileBasedChecksService } from './file-based-checks.service';
import {
  CreateFileBasedCheckRunDto,
  UpdateFileBasedCheckConfirmationDto,
  BulkUpdateFileBasedCheckConfirmationDto,
  CreateFileBasedCheckCommentDto,
  UpdateFileBasedCheckStatusDto,
} from './dto/file-based-check.dto';

@ApiTags('File-Based QA Checks')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard)
@Controller('file-based-checks')
export class FileBasedChecksController {
  constructor(
    private readonly fileBasedChecksService: FileBasedChecksService,
  ) {}

  @Post('projects/:projectId/runs')
  @ApiOperation({
    summary: 'Create a new file-based check run',
    description:
      'Start a new QA check run on uploaded XLIFF files without running AI analysis',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiBody({ type: CreateFileBasedCheckRunDto })
  @ApiResponse({
    status: 201,
    description: 'Check run created and started successfully',
  })
  async createCheckRun(
    @Param('projectId') projectId: string,
    @Body() dto: CreateFileBasedCheckRunDto,
    @Req() req: any,
  ) {
    return this.fileBasedChecksService.createCheckRun(
      projectId,
      req.user.id,
      dto,
    );
  }

  @Get('projects/:projectId/runs')
  @ApiOperation({
    summary: 'Get all check runs for a project',
    description: 'Retrieve all file-based check runs for a specific project',
  })
  @ApiParam({
    name: 'projectId',
    description: 'Project ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Check runs retrieved successfully',
  })
  async getCheckRunsByProject(
    @Param('projectId') projectId: string,
    @Req() req: any,
  ) {
    return this.fileBasedChecksService.getCheckRunsByProject(
      projectId,
      req.user.id,
    );
  }

  @Get('runs/:checkRunId')
  @ApiOperation({
    summary: 'Get check run by ID',
    description: 'Retrieve a specific check run with details',
  })
  @ApiParam({
    name: 'checkRunId',
    description: 'Check run ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Check run retrieved successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Check run not found',
  })
  async getCheckRunById(
    @Param('checkRunId') checkRunId: string,
    @Req() req: any,
  ) {
    return this.fileBasedChecksService.getCheckRunById(checkRunId, req.user.id);
  }

  @Get('runs/:checkRunId/checks')
  @ApiOperation({
    summary: 'Get all checks for a check run',
    description:
      'Retrieve all quality checks for a specific check run with optional filters',
  })
  @ApiParam({
    name: 'checkRunId',
    description: 'Check run ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiQuery({
    name: 'category',
    required: false,
    description: 'Filter by check category',
  })
  @ApiQuery({
    name: 'checkType',
    required: false,
    description: 'Filter by specific check type (e.g., source_equals_target)',
  })
  @ApiQuery({
    name: 'severity',
    required: false,
    enum: ['error', 'warning', 'info'],
    description: 'Filter by severity',
  })
  @ApiQuery({
    name: 'status',
    required: false,
    enum: ['pending', 'reviewed', 'ignored', 'false_positive'],
    description: 'Filter by status',
  })
  @ApiQuery({
    name: 'fileId',
    required: false,
    description: 'Filter by file ID',
  })
  @ApiQuery({
    name: 'search',
    required: false,
    description: 'Search in description, source text, and target text',
  })
  @ApiQuery({
    name: 'isConfirmed',
    required: false,
    enum: ['true', 'false'],
    description: 'Filter by confirmation status',
  })
  @ApiQuery({
    name: 'hasComments',
    required: false,
    enum: ['true', 'false'],
    description:
      'Filter by whether the check has reviewer comments (true = commented only)',
  })
  @ApiQuery({
    name: 'grouped',
    required: false,
    enum: ['true', 'false'],
    description:
      'Order results so members of the same recurring error are contiguous within a page, allowing the client to group them',
  })
  @ApiQuery({
    name: 'page',
    required: false,
    description: 'Page number (default: 1)',
  })
  @ApiQuery({
    name: 'limit',
    required: false,
    description: 'Items per page (default: 100, max: 5000)',
  })
  @ApiResponse({
    status: 200,
    description: 'Checks retrieved successfully',
  })
  async getChecksByRunId(
    @Param('checkRunId') checkRunId: string,
    @Req() req: any,
    @Query('category') category?: string,
    @Query('checkType') checkType?: string,
    @Query('severity') severity?: string,
    @Query('status') status?: string,
    @Query('fileId') fileId?: string,
    @Query('search') search?: string,
    @Query('isConfirmed') isConfirmedStr?: string,
    @Query('hasComments') hasCommentsRaw?: string,
    @Query('grouped') groupedRaw?: string,
    @Query('page') pageStr?: string,
    @Query('limit') limitStr?: string,
  ) {
    const isConfirmed =
      isConfirmedStr === 'true'
        ? true
        : isConfirmedStr === 'false'
          ? false
          : undefined;
    const hasComments =
      hasCommentsRaw === 'true'
        ? true
        : hasCommentsRaw === 'false'
          ? false
          : undefined;
    const grouped =
      groupedRaw === 'true' ? true : groupedRaw === 'false' ? false : undefined;
    const page = pageStr ? parseInt(pageStr, 10) : undefined;
    const limit = limitStr ? parseInt(limitStr, 10) : undefined;

    return this.fileBasedChecksService.getChecksByRunId(
      checkRunId,
      req.user.id,
      {
        category,
        checkType,
        severity,
        status,
        fileId,
        search,
        isConfirmed,
        hasComments,
        grouped,
        page,
        limit,
      },
    );
  }

  @Get('runs/:checkRunId/stats')
  @ApiOperation({
    summary: 'Get check statistics for a run',
    description:
      'Retrieve statistics for checks in a run (counts by category, severity, status, file)',
  })
  @ApiParam({
    name: 'checkRunId',
    description: 'Check run ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Statistics retrieved successfully',
  })
  async getCheckStats(
    @Param('checkRunId') checkRunId: string,
    @Req() req: any,
  ) {
    return this.fileBasedChecksService.getCheckStats(checkRunId, req.user.id);
  }

  @Get('checks/:checkId')
  @ApiOperation({
    summary: 'Get check by ID',
    description: 'Retrieve a single check with all details including comments',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Check retrieved successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async getCheckById(@Param('checkId') checkId: string, @Req() req: any) {
    return this.fileBasedChecksService.getCheckById(checkId, req.user.id);
  }

  @Patch('checks/bulk/confirm')
  @ApiOperation({
    summary: 'Bulk confirm or unconfirm checks',
    description:
      'Update the confirmation status of multiple file-based QA checks',
  })
  @ApiBody({ type: BulkUpdateFileBasedCheckConfirmationDto })
  @ApiResponse({
    status: 200,
    description: 'Checks confirmation updated successfully',
    schema: {
      type: 'object',
      properties: {
        count: { type: 'number', example: 5 },
      },
    },
  })
  async bulkUpdateCheckConfirmation(
    @Body() updateDto: BulkUpdateFileBasedCheckConfirmationDto,
    @Req() req: any,
  ) {
    const result =
      await this.fileBasedChecksService.bulkUpdateCheckConfirmation(
        updateDto.checkIds,
        updateDto.isConfirmed,
        req.user.id,
      );
    return { count: result.count };
  }

  @Patch('checks/:checkId/confirm')
  @ApiOperation({
    summary: 'Confirm or unconfirm a check',
    description: 'Update the confirmation status of a file-based QA check',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Check confirmation updated successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async updateCheckConfirmation(
    @Param('checkId') checkId: string,
    @Body() updateDto: UpdateFileBasedCheckConfirmationDto,
    @Req() req: any,
  ) {
    return this.fileBasedChecksService.updateCheckConfirmation(
      checkId,
      updateDto.isConfirmed,
      req.user.id,
    );
  }

  @Patch('checks/:checkId/status')
  @ApiOperation({
    summary: 'Update check status',
    description:
      'Update the status of a file-based QA check (reviewed, ignored, false_positive)',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Check status updated successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async updateCheckStatus(
    @Param('checkId') checkId: string,
    @Body() updateDto: UpdateFileBasedCheckStatusDto,
    @Req() req: any,
  ) {
    return this.fileBasedChecksService.updateCheckStatus(
      checkId,
      updateDto.status,
      req.user.id,
    );
  }

  @Get('checks/:checkId/comments')
  @ApiOperation({
    summary: 'Get check comments',
    description: 'Retrieve all comments for a specific check',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Comments retrieved successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async getCheckComments(@Param('checkId') checkId: string, @Req() req: any) {
    return this.fileBasedChecksService.getCheckComments(checkId, req.user.id);
  }

  @Post('checks/:checkId/comments')
  @ApiOperation({
    summary: 'Add a comment to a check',
    description: 'Create a new comment for a specific file-based check',
  })
  @ApiParam({
    name: 'checkId',
    description: 'Check ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 201,
    description: 'Comment created successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Check not found',
  })
  async addCheckComment(
    @Param('checkId') checkId: string,
    @Body() createDto: CreateFileBasedCheckCommentDto,
    @Req() req: any,
  ) {
    return this.fileBasedChecksService.addCheckComment(
      checkId,
      req.user.id,
      createDto.content,
    );
  }

  @Delete('comments/:commentId')
  @ApiOperation({
    summary: 'Delete a check comment',
    description: 'Delete a comment (only by the comment author)',
  })
  @ApiParam({
    name: 'commentId',
    description: 'Comment ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Comment deleted successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Comment not found',
  })
  @ApiResponse({
    status: 403,
    description: 'Unauthorized to delete this comment',
  })
  async deleteCheckComment(
    @Param('commentId') commentId: string,
    @Req() req: any,
  ) {
    return this.fileBasedChecksService.deleteCheckComment(
      commentId,
      req.user.id,
    );
  }

  @Delete('runs/:checkRunId')
  @ApiOperation({
    summary: 'Delete a check run',
    description:
      'Delete a check run and all its associated checks (only by the creator)',
  })
  @ApiParam({
    name: 'checkRunId',
    description: 'Check run ID',
    example: '123e4567-e89b-12d3-a456-426614174000',
  })
  @ApiResponse({
    status: 200,
    description: 'Check run deleted successfully',
  })
  @ApiResponse({
    status: 404,
    description: 'Check run not found',
  })
  @ApiResponse({
    status: 403,
    description: 'Unauthorized to delete this check run',
  })
  async deleteCheckRun(
    @Param('checkRunId') checkRunId: string,
    @Req() req: any,
  ) {
    return this.fileBasedChecksService.deleteCheckRun(checkRunId, req.user.id);
  }
}
