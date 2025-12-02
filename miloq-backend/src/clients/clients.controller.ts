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
} from '@nestjs/common';
import { JwtAuthGuard } from '../common/guards/jwt-auth.guard';
import { ClientsService } from './clients.service';
import { CreateClientDto } from './dto/create-client.dto';
import { UpdateClientDto } from './dto/update-client.dto';

@Controller('clients')
@UseGuards(JwtAuthGuard)
export class ClientsController {
  constructor(private readonly clientsService: ClientsService) {}

  @Post()
  create(@Body() createClientDto: CreateClientDto) {
    return this.clientsService.create(createClientDto);
  }

  @Get()
  findAll() {
    return this.clientsService.findAll();
  }

  @Get('with-stats')
  async findAllWithStats(@Request() req: any) {
    const user = req.user;

    // Check if user is admin
    if (!user || user.role !== 'admin') {
      return {
        status: 403,
        message: 'Forbidden: Admin access required',
        timestamp: new Date().toISOString(),
      };
    }

    return this.clientsService.findAllWithStats();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.clientsService.findOne(id);
  }

  @Patch(':id')
  update(@Param('id') id: string, @Body() updateClientDto: UpdateClientDto) {
    return this.clientsService.update(id, updateClientDto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Request() req: any) {
    const user = req.user;

    // Check if user is admin
    if (!user || user.role !== 'admin') {
      return {
        status: 403,
        message: 'Forbidden: Admin access required',
        timestamp: new Date().toISOString(),
      };
    }

    return this.clientsService.remove(id);
  }
}
