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
  create(@Body() createClientDto: CreateClientDto, @Request() req: any) {
    const userId = req.user.id;
    return this.clientsService.create(createClientDto, userId);
  }

  @Get()
  findAll(@Request() req: any) {
    const userId = req.user.id;
    const userRole = req.user.role;
    return this.clientsService.findAll(userId, userRole);
  }

  @Get('with-stats')
  async findAllWithStats(@Request() req: any) {
    const userId = req.user.id;
    const userRole = req.user.role;

    return this.clientsService.findAllWithStats(userId, userRole);
  }

  @Get(':id')
  findOne(@Param('id') id: string, @Request() req: any) {
    const userId = req.user.id;
    const userRole = req.user.role;
    return this.clientsService.findOne(id, userId, userRole);
  }

  @Patch(':id')
  update(
    @Param('id') id: string,
    @Body() updateClientDto: UpdateClientDto,
    @Request() req: any,
  ) {
    const userId = req.user.id;
    const userRole = req.user.role;
    return this.clientsService.update(id, updateClientDto, userId, userRole);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Request() req: any) {
    const userId = req.user.id;
    const userRole = req.user.role;

    return this.clientsService.remove(id, userId, userRole);
  }
}
