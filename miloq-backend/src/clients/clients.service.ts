import {
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';
import {
  decryptProject,
  encryptClient,
  decryptClient,
} from '../common/crypto/crypto-records';

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createClientDto: CreateClientDto, userId: string) {
    const created = await this.prisma.client.create({
      data: encryptClient({ ...createClientDto, userId }, userId),
    });
    return decryptClient(created, userId);
  }

  async findAll(userId: string, userRole: string) {
    // Admins can see all clients, regular users only see their own
    const whereClause = userRole === 'admin' ? {} : { userId };

    const clients = await this.prisma.client.findMany({
      where: whereClause,
    });
    // name is encrypted at rest with the owner's userId — decrypt with
    // each row's userId then sort by plaintext name in JS.
    return clients
      .map((c) => decryptClient(c, c.userId))
      .sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''));
  }

  async findAllWithStats(userId: string, userRole: string) {
    // Admins can see all clients, regular users only see their own
    const whereClause = userRole === 'admin' ? {} : { userId };

    const clientsRaw = await this.prisma.client.findMany({
      where: whereClause,
      orderBy: [{ createdAt: 'desc' }],
    });
    const clients = clientsRaw.map((c) => decryptClient(c, c.userId));

    // clientName on projects is AES-encrypted at rest with the owner's userId
    // as the passphrase. A SQL equality lookup won't match — so fetch the
    // candidate projects, decrypt clientName, and group by name in memory.
    const projects = await this.prisma.project.findMany({
      where: whereClause,
      select: { userId: true, clientName: true, createdAt: true },
    });
    const decryptedProjects = projects.map((p) =>
      decryptProject(p, p.userId),
    );

    return clients.map((client) => {
      const matches = decryptedProjects.filter(
        (p) => p.userId === client.userId && p.clientName === client.name,
      );
      const lastUsedAt = matches.reduce<Date | null>(
        (acc, p) => (!acc || p.createdAt > acc ? p.createdAt : acc),
        null,
      );
      return {
        id: client.id,
        name: client.name,
        createdAt: client.createdAt,
        updatedAt: client.updatedAt,
        projectCount: matches.length,
        lastUsedAt,
      };
    });
  }

  async findOne(id: string, userId: string, userRole: string) {
    // Admins can view any client, regular users only their own
    const whereClause = userRole === 'admin' ? { id } : { id, userId };

    const client = await this.prisma.client.findUnique({
      where: whereClause,
    });

    if (!client) {
      throw new NotFoundException('Client not found');
    }

    return decryptClient(client, client.userId);
  }

  async update(
    id: string,
    updateClientDto: UpdateClientDto,
    userId: string,
    userRole: string,
  ) {
    // Admins can update any client, regular users only their own
    const whereClause = userRole === 'admin' ? { id } : { id, userId };

    // First, verify the client exists and user has access
    const existingClient = await this.prisma.client.findUnique({
      where: whereClause,
    });

    if (!existingClient) {
      throw new NotFoundException('Client not found');
    }

    const updated = await this.prisma.client.update({
      where: { id },
      data: encryptClient({ ...updateClientDto }, existingClient.userId),
    });
    return decryptClient(updated, existingClient.userId);
  }

  async remove(id: string, userId: string, userRole: string) {
    // Admins can delete any client, regular users only their own
    const whereClause = userRole === 'admin' ? { id } : { id, userId };

    // First, verify the client exists and user has access
    const clientRaw = await this.prisma.client.findUnique({
      where: whereClause,
    });

    if (!clientRaw) {
      throw new NotFoundException('Client not found');
    }
    const client = decryptClient(clientRaw, clientRaw.userId);

    // Count projects using this client (clientName is encrypted at rest, so
    // we fetch the candidate set scoped to the owner and group in memory).
    const candidateProjects = await this.prisma.project.findMany({
      where: { userId: client.userId },
      select: { userId: true, clientName: true },
    });
    const projectCount = candidateProjects.filter(
      (p) => decryptProject(p, p.userId).clientName === client.name,
    ).length;

    // Delete the client (projects will keep the clientName as a string)
    await this.prisma.client.delete({
      where: { id },
    });

    return {
      message: 'Client deleted successfully',
      projectCount,
    };
  }
}
