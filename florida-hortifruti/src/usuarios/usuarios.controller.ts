import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Request,
  UseGuards,
} from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { UsuariosService } from './usuarios.service';
import { CreateUsuarioDto, UpdateUsuarioDto } from './dto/usuario.dto';

// Seção 3.3: administrador e administrativo gerenciam usuários
@Controller('usuarios')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO)
export class UsuariosController {
  constructor(private usuariosService: UsuariosService) {}

  @Post()
  create(@Body() dto: CreateUsuarioDto, @Request() req: any) {
    return this.usuariosService.create(dto, req.user);
  }

  // Tela de pedidos (atribuir entregador): só id/nome, sem CPF e endereço
  @Get('motoristas')
  @Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO, PapelUsuario.SUPERVISOR)
  motoristas() {
    return this.usuariosService.motoristas();
  }

  // Edição de pedido (trocar o vendedor): só id/nome
  @Get('vendedores')
  @Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO, PapelUsuario.SUPERVISOR)
  vendedores() {
    return this.usuariosService.vendedores();
  }

  @Get()
  findAll() {
    return this.usuariosService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.usuariosService.findOne(id);
  }

  @Put(':id')
  update(@Param('id') id: string, @Body() dto: UpdateUsuarioDto, @Request() req: any) {
    return this.usuariosService.update(id, dto, req.user);
  }

  @Delete(':id')
  desativar(@Param('id') id: string) {
    return this.usuariosService.desativar(id);
  }

  @Post(':id/reativar')
  reativar(@Param('id') id: string) {
    return this.usuariosService.reativar(id);
  }
}
