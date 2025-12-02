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

  async create(createClientDto: CreateClientDto) {
    return this.prisma.client.create({
      data: createClientDto,
    });
  }

  async findAll() {
    return this.prisma.client.findMany({
      orderBy: [{ name: 'asc' }],
    });
  }

  async findAllWithStats() {
    const clients = await this.prisma.client.findMany({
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

  async findOne(id: string) {
    const client = await this.prisma.client.findUnique({
      where: { id },
    });

    if (!client) {
      throw new NotFoundException('Client not found');
    }

    return client;
  }

  async update(id: string, updateClientDto: UpdateClientDto) {
    // First, verify the client exists
    const existingClient = await this.prisma.client.findUnique({
      where: { id },
    });

    if (!existingClient) {
      throw new NotFoundException('Client not found');
    }

    return this.prisma.client.update({
      where: { id },
      data: updateClientDto,
    });
  }

  async remove(id: string) {
    // First, verify the client exists
    const client = await this.prisma.client.findUnique({
      where: { id },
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
