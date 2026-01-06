import {
  Injectable,
  NotFoundException,
  ConflictException,
  ForbiddenException,
} from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';

@Injectable()
export class ClientsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(createClientDto: CreateClientDto, userId: string) {
    return this.prisma.client.create({
      data: {
        ...createClientDto,
        userId,
      },
    });
  }

  async findAll(userId: string, userRole: string) {
    // Admins can see all clients, regular users only see their own
    const whereClause = userRole === 'admin' ? {} : { userId };

    return this.prisma.client.findMany({
      where: whereClause,
      orderBy: [{ name: 'asc' }],
    });
  }

  async findAllWithStats(userId: string, userRole: string) {
    // Admins can see all clients, regular users only see their own
    const whereClause = userRole === 'admin' ? {} : { userId };

    const clients = await this.prisma.client.findMany({
      where: whereClause,
      orderBy: [{ createdAt: 'desc' }],
    });

    // Get stats for each client
    const clientsWithStats = await Promise.all(
      clients.map(async (client) => {
        // Count projects using this client name
        const projectCount = await this.prisma.project.count({
          where: { clientName: client.name },
        });

        // Get the most recent project for this client
        const lastUsedProject = await this.prisma.project.findFirst({
          where: { clientName: client.name },
          orderBy: { createdAt: 'desc' },
          select: { createdAt: true },
        });

        return {
          id: client.id,
          name: client.name,
          createdAt: client.createdAt,
          updatedAt: client.updatedAt,
          projectCount,
          lastUsedAt: lastUsedProject?.createdAt || null,
        };
      }),
    );

    return clientsWithStats;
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

    return client;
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

    return this.prisma.client.update({
      where: { id },
      data: updateClientDto,
    });
  }

  async remove(id: string, userId: string, userRole: string) {
    // Admins can delete any client, regular users only their own
    const whereClause = userRole === 'admin' ? { id } : { id, userId };

    // First, verify the client exists and user has access
    const client = await this.prisma.client.findUnique({
      where: whereClause,
    });

    if (!client) {
      throw new NotFoundException('Client not found');
    }

    // Count projects using this client
    const projectCount = await this.prisma.project.count({
      where: { clientName: client.name },
    });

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
