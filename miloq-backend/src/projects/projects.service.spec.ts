import { Test, TestingModule } from '@nestjs/testing';
import { ProjectsService } from './projects.service';
import { PrismaService } from '../database/prisma.service';
import { SupabaseService } from '../supabase/supabase.service';

describe('ProjectsService.remove (archive)', () => {
  let service: ProjectsService;
  let prisma: any;
  let supabase: any;

  beforeEach(async () => {
    prisma = {
      project: {
        findFirst: jest.fn(),
        delete: jest.fn().mockResolvedValue({}),
      },
      job: { findFirst: jest.fn().mockResolvedValue(null) },
      qAAnalysis: {
        aggregate: jest.fn(),
        count: jest.fn(),
      },
      file: { findMany: jest.fn(), count: jest.fn() },
      user: { findUnique: jest.fn() },
      client: { findUnique: jest.fn() },
      projectArchive: { create: jest.fn().mockResolvedValue({}) },
      $transaction: jest.fn((cb: any) => cb(prisma)),
    };
    supabase = { deleteFile: jest.fn().mockResolvedValue(undefined) };

    const moduleRef: TestingModule = await Test.createTestingModule({
      providers: [
        ProjectsService,
        { provide: PrismaService, useValue: prisma },
        { provide: SupabaseService, useValue: supabase },
      ],
    }).compile();

    service = moduleRef.get(ProjectsService);
  });

  it('writes archive snapshot with summed cost, counts, and user/client snapshots, then deletes the project', async () => {
    prisma.project.findFirst.mockResolvedValue({
      id: 'p1',
      title: 'My Project',
      sourceLanguage: 'en-US',
      targetLanguage: 'ko-KR',
      userId: 'u1',
      clientName: 'Acme',
      createdAt: new Date('2026-01-01'),
    });
    prisma.user.findUnique.mockResolvedValue({
      id: 'u1', name: 'Alice', email: 'alice@example.com',
    });
    prisma.qAAnalysis.aggregate.mockResolvedValue({ _sum: { totalCostUSD: 12.5 } });
    prisma.qAAnalysis.count.mockResolvedValue(3);
    prisma.file.findMany.mockResolvedValue([
      { fileUrl: 'https://x/a' }, { fileUrl: 'https://x/b' },
    ]);
    prisma.file.count.mockResolvedValue(2);

    await service.remove('p1', 'u1', 'user');

    expect(prisma.projectArchive.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        id: 'p1',
        title: 'My Project',
        sourceLanguage: 'en-US',
        targetLanguage: 'ko-KR',
        clientName: 'Acme',
        userId: 'u1',
        userName: 'Alice',
        userEmail: 'alice@example.com',
        deletedBy: 'u1',
        totalCostUSD: 12.5,
        qaAnalysisCount: 3,
        fileCount: 2,
      }),
    });
    expect(prisma.project.delete).toHaveBeenCalledWith({ where: { id: 'p1' } });
    expect(supabase.deleteFile).toHaveBeenCalledTimes(2);
  });

  it('rejects with 409 when a job is still pending or processing for the project', async () => {
    prisma.project.findFirst.mockResolvedValue({ id: 'p1', userId: 'u1' });
    prisma.job.findFirst.mockResolvedValue({ id: 'j1', status: 'processing' });

    await expect(service.remove('p1', 'u1', 'user')).rejects.toThrow(/active analysis/i);
    expect(prisma.projectArchive.create).not.toHaveBeenCalled();
    expect(prisma.project.delete).not.toHaveBeenCalled();
  });

  it('proceeds with archive even when a Supabase storage delete fails', async () => {
    prisma.project.findFirst.mockResolvedValue({
      id: 'p1', title: 't', userId: 'u1', clientId: null, createdAt: new Date(),
    });
    prisma.user.findUnique.mockResolvedValue({ id: 'u1', name: 'A', email: 'a@b' });
    prisma.qAAnalysis.aggregate.mockResolvedValue({ _sum: { totalCostUSD: null } });
    prisma.qAAnalysis.count.mockResolvedValue(0);
    prisma.file.findMany.mockResolvedValue([{ fileUrl: 'https://x/a' }]);
    prisma.file.count.mockResolvedValue(1);
    supabase.deleteFile.mockRejectedValueOnce(new Error('storage 500'));

    await expect(service.remove('p1', 'u1', 'user')).resolves.toEqual(
      expect.objectContaining({ message: expect.any(String) }),
    );
    expect(prisma.projectArchive.create).toHaveBeenCalled();
    expect(prisma.project.delete).toHaveBeenCalled();
  });
});
