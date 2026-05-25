import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../database/prisma.service';

export async function assertProjectOwnership(
  prisma: PrismaService,
  projectId: string,
  callerId: string,
): Promise<{ userId: string }> {
  const project = await prisma.project.findFirst({
    where: { id: projectId },
    select: { userId: true },
  });
  if (!project) {
    throw new NotFoundException('Project not found');
  }
  if (project.userId !== callerId) {
    throw new ForbiddenException('Project is private to its creator.');
  }
  return project;
}

/**
 * Row-level masker: for each row, null out `clientName` unless the caller
 * created that row. Used by Project list / Usage / Archived endpoints.
 */
export function maskClientName<
  T extends { userId: string; clientName?: string | null },
>(rows: T[], callerId: string): T[] {
  return rows.map((r) =>
    r.userId === callerId ? r : { ...r, clientName: null },
  );
}
