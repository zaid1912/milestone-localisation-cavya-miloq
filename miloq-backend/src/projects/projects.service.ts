import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  ConflictException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { SupabaseService } from '../supabase/supabase.service';
import { CreateProjectDto } from './dto/create-project.dto';
import { UpdateProjectDto } from './dto/update-project.dto';
import { ProjectStatus } from '@prisma/client';
import {
  assertProjectOwnership,
  maskClientName,
} from '../common/access/project-access.util';
import {
  encryptProject,
  decryptProject,
} from '../common/crypto/crypto-records';

@Injectable()
export class ProjectsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly supabaseService: SupabaseService,
  ) {}

  async create(createProjectDto: CreateProjectDto, userId: string) {
    const created = await this.prisma.project.create({
      data: encryptProject(
        {
          userId,
          title: createProjectDto.title,
          description: createProjectDto.description,
          sourceLanguage: createProjectDto.sourceLanguage || '',
          targetLanguage: createProjectDto.targetLanguage || '',
          clientName: createProjectDto.clientName,
          status: createProjectDto.status || ProjectStatus.draft,
          progress: createProjectDto.progress || 0,
          creator: createProjectDto.creator,
        },
        userId,
      ),
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });
    return decryptProject(created, userId);
  }

  async findAll(userId: string, userRole: string, page?: number, limit?: number) {
    // Admins can see all projects, regular users only see their own
    const whereClause = userRole === 'admin' ? {} : { userId };

    // If no pagination parameters, return all projects (backward compatibility)
    if (!page || !limit) {
      const rows = await this.prisma.project.findMany({
        where: whereClause,
        include: {
          files: {
            select: {
              id: true,
              type: true,
              fileName: true,
              fileSize: true,
              mimeType: true,
              fileUrl: true,
              createdAt: true,
            },
          },
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: 'desc' },
      });
      const decrypted = rows.map((p) => decryptProject(p, p.userId));
      return userRole === 'admin'
        ? maskClientName(decrypted, userId)
        : decrypted;
    }

    // Pagination logic
    const skip = (page - 1) * limit;

    // Get total count
    const total = await this.prisma.project.count({
      where: whereClause,
    });

    // Get paginated data
    const data = await this.prisma.project.findMany({
      where: whereClause,
      include: {
        files: {
          select: {
            id: true,
            type: true,
            fileName: true,
            fileSize: true,
            mimeType: true,
            fileUrl: true,
            createdAt: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      skip,
      take: limit,
    });

    const totalPages = Math.ceil(total / limit);

    const decryptedData = data.map((p) => decryptProject(p, p.userId));

    return {
      data:
        userRole === 'admin'
          ? maskClientName(decryptedData, userId)
          : decryptedData,
      meta: {
        total,
        page,
        limit,
        totalPages,
      },
    };
  }

  async findOne(id: string, userId: string, userRole: string) {
    const project = await this.prisma.project.findFirst({
      where: { id },
      include: {
        files: {
          select: {
            id: true,
            type: true,
            fileName: true,
            fileSize: true,
            mimeType: true,
            fileUrl: true,
            createdAt: true,
          },
        },
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    });

    if (!project) {
      throw new NotFoundException('Project not found');
    }

    if (project.userId !== userId) {
      if (userRole === 'admin') {
        throw new ForbiddenException('Project is private to its creator.');
      }
      throw new NotFoundException('Project not found');
    }

    return decryptProject(project, project.userId);
  }

  async update(id: string, updateProjectDto: UpdateProjectDto, userId: string, userRole?: string) {
    // Admins can edit any project, regular users only their own
    const whereClause = userRole === 'admin' ? { id } : { id, userId };

    const project = await this.prisma.project.findFirst({
      where: whereClause,
    });

    if (!project) {
      throw new NotFoundException('Project not found or access denied');
    }

    // Check if title is being updated and if it conflicts with any existing project
    if (updateProjectDto.title && updateProjectDto.title !== project.title) {
      const existingProject = await this.prisma.project.findFirst({
        where: {
          title: updateProjectDto.title,
          id: { not: id }, // Exclude the current project being updated
        },
      });

      if (existingProject) {
        throw new ConflictException(
          'A project with this title already exists',
        );
      }
    }

    const updated = await this.prisma.project.update({
      where: { id },
      data: encryptProject({ ...updateProjectDto }, project.userId),
    });
    return decryptProject(updated, project.userId);
  }

  async remove(id: string, userId: string, userRole: string) {
    const isAdmin = userRole === 'admin';
    const whereClause = isAdmin ? { id } : { id, userId };

    const project = await this.prisma.project.findFirst({ where: whereClause });
    if (!project) {
      throw new NotFoundException('Project not found');
    }

    const activeJob = await this.prisma.job.findFirst({
      where: {
        projectId: id,
        status: { in: ['pending', 'processing'] },
      },
    });
    if (activeJob) {
      throw new ConflictException(
        'Cannot delete project with an active analysis. Wait for it to finish or cancel it first.',
      );
    }

    const [creator, costAgg, qaCount, files, fileCount] = await Promise.all([
      this.prisma.user.findUnique({ where: { id: project.userId } }),
      this.prisma.qAAnalysis.aggregate({
        where: { projectId: id },
        _sum: { totalCostUSD: true },
      }),
      this.prisma.qAAnalysis.count({ where: { projectId: id } }),
      this.prisma.file.findMany({ where: { projectId: id }, select: { fileUrl: true } }),
      this.prisma.file.count({ where: { projectId: id } }),
    ]);

    // Snapshot plaintext clientName into the archive (archive is admin-only
    // billing breadcrumb and is already protected by per-row masking).
    const decryptedProject = decryptProject(project, project.userId);

    await this.prisma.$transaction(async (tx) => {
      await tx.projectArchive.create({
        data: {
          id: decryptedProject.id,
          title: decryptedProject.title,
          sourceLanguage: decryptedProject.sourceLanguage ?? null,
          targetLanguage: decryptedProject.targetLanguage ?? null,
          clientName: decryptedProject.clientName ?? null,
          userId: decryptedProject.userId,
          userName: creator?.name ?? 'Unknown',
          userEmail: creator?.email ?? '',
          createdAt: decryptedProject.createdAt,
          deletedBy: userId,
          totalCostUSD: costAgg._sum.totalCostUSD ?? 0,
          qaAnalysisCount: qaCount,
          fileCount,
        },
      });
      await tx.project.delete({ where: { id } });
    });

    for (const f of files) {
      try {
        await this.supabaseService.deleteFile(f.fileUrl);
      } catch (e) {
        console.warn(
          `[remove] storage delete failed for ${f.fileUrl}: ${(e as Error).message}`,
        );
      }
    }

    return { message: 'Project deleted successfully' };
  }

  // Get usage overview for all projects (admin only)
  async getAdminUsageOverview(callerId: string) {
    // Get all projects with basic info and file counts
    const projects = await this.prisma.project.findMany({
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
        files: {
          select: {
            id: true,
            type: true,
          },
        },
        _count: {
          select: {
            qaAnalyses: true,
          },
        },
      },
      orderBy: {
        updatedAt: 'desc',
      },
    });

    // Get aggregated stats for ALL QA analyses in one query, grouped by project
    const allQAStats = await this.prisma.qAAnalysis.groupBy({
      by: ['projectId'],
      _sum: {
        claudeInputTokens: true,
        claudeOutputTokens: true,
        geminiInputTokens: true,
        geminiOutputTokens: true,
        totalCostUSD: true,
      },
    });

    // Analyses whose model had no pricing row report totalCostUSD = null, and
    // SUM skips nulls — so without this the total silently understates instead
    // of showing that some cost is unknown.
    const unpricedStats = await this.prisma.qAAnalysis.groupBy({
      by: ['projectId'],
      where: { pricingSource: 'missing' },
      _count: { _all: true },
    });
    const unpricedMap = new Map(
      unpricedStats.map((u) => [u.projectId, u._count._all]),
    );

    // Aggregate style-guide auto-fill costs per project
    const allStyleGuideStats = await this.prisma.style_guide_analyses.groupBy({
      by: ['projectId'],
      where: { projectId: { not: null } },
      _sum: { costUSD: true },
      _count: { _all: true },
    });
    const styleGuideMap = new Map(
      allStyleGuideStats.map((s) => [
        s.projectId as string,
        {
          costUSD: Number(s._sum.costUSD) || 0,
          calls: s._count._all,
        },
      ]),
    );

    // Create a map for quick lookup
    const statsMap = new Map(
      allQAStats.map((stat) => [
        stat.projectId,
        {
          claudeInputTokens: stat._sum.claudeInputTokens || 0,
          claudeOutputTokens: stat._sum.claudeOutputTokens || 0,
          geminiInputTokens: stat._sum.geminiInputTokens || 0,
          geminiOutputTokens: stat._sum.geminiOutputTokens || 0,
          totalCostUSD: stat._sum.totalCostUSD || 0,
        },
      ]),
    );

    // Decrypt each project with its own owner's userId before downstream
    // shaping; the per-row maskClientName below still applies for admins
    // viewing projects they didn't create.
    const decryptedProjects = projects.map((p) => decryptProject(p, p.userId));

    // Map projects to include metrics
    const projectsWithMetrics = decryptedProjects.map((project) => {
      const qaStats = statsMap.get(project.id) || {
        claudeInputTokens: 0,
        claudeOutputTokens: 0,
        geminiInputTokens: 0,
        geminiOutputTokens: 0,
        totalCostUSD: 0,
      };

      // Calculate total tokens
      const totalClaudeTokens =
        qaStats.claudeInputTokens + qaStats.claudeOutputTokens;
      const totalGeminiTokens =
        qaStats.geminiInputTokens + qaStats.geminiOutputTokens;
      const totalTokens = totalClaudeTokens + totalGeminiTokens;

      // Count files by type
      const filesByType = {
        xliff: project.files.filter((f) => f.type === 'xliff' || f.type === 'csv').length,
        termList: project.files.filter((f) => f.type === 'termList').length,
        styleGuide: project.files.filter((f) => f.type === 'styleGuide')
          .length,
        result: project.files.filter((f) => f.type === 'result').length,
        total: project.files.length,
      };

      return {
        id: project.id,
        userId: project.userId,
        title: project.title,
        clientName: project.clientName,
        status: project.status,
        creator: project.creator,
        user: project.user,
        createdAt: project.createdAt,
        updatedAt: project.updatedAt,
        metrics: {
          totalCostUSD: Number(qaStats.totalCostUSD) || 0,
          totalTokens,
          claudeTokens: totalClaudeTokens,
          geminiTokens: totalGeminiTokens,
          qaAnalysesCount: project._count.qaAnalyses,
          files: filesByType,
          styleGuideCostUSD: styleGuideMap.get(project.id)?.costUSD || 0,
          styleGuideAutofills: styleGuideMap.get(project.id)?.calls || 0,
          /** Analyses with no pricing row — their cost is excluded from totalCostUSD. */
          unpricedAnalyses: unpricedMap.get(project.id) ?? 0,
        },
        deleted: false,
      };
    });

    const archived = await this.prisma.projectArchive.findMany({
      orderBy: { deletedAt: 'desc' },
    });

    const archivedItems = archived.map((a) => ({
      id: a.id,
      userId: a.userId,
      title: a.title,
      clientName: a.clientName,
      status: 'deleted',
      creator: a.userName,
      user: { id: a.userId, name: a.userName, email: a.userEmail },
      createdAt: a.createdAt,
      updatedAt: a.deletedAt,
      deletedAt: a.deletedAt,
      metrics: {
        totalCostUSD: Number(a.totalCostUSD) || 0,
        totalTokens: 0,
        claudeTokens: 0,
        geminiTokens: 0,
        qaAnalysesCount: a.qaAnalysisCount,
        files: { xliff: 0, termList: 0, styleGuide: 0, result: 0, total: a.fileCount },
        styleGuideCostUSD: 0,
        styleGuideAutofills: 0,
      },
      deleted: true,
    }));

    const merged = [...projectsWithMetrics, ...archivedItems];
    return maskClientName(merged, callerId);
  }

  async findArchived(callerId: string) {
    const rows = await this.prisma.projectArchive.findMany({
      orderBy: { deletedAt: 'desc' },
    });
    return maskClientName(rows, callerId);
  }
}
