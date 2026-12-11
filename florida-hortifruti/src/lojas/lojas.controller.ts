import { Body, Controller, Get, Param, Post, Put, Request, UseGuards } from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { LojasService } from './lojas.service';
import { CreateLojaDto, UpdateLojaDto } from './dto/loja.dto';

@Controller('lojas')
@UseGuards(JwtAuthGuard, RolesGuard)
export class LojasController {
  constructor(private lojasService: LojasService) {}

  // Qualquer perfil logado: as lojas que ele pode escolher
  @Get('minhas')
  @Roles(...Object.values(PapelUsuario))
  minhas(@Request() req: any) {
    return this.lojasService.minhas(req.user.id, req.user.papel);
  }

  @Get()
  @Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO)
  findAll() {
    return this.lojasService.findAll();
  }

  // Criar, renomear e desativar loja: admins do sistema (o supervisor passa como administrador)
  @Post()
  @Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO)
  create(@Body() dto: CreateLojaDto) {
    return this.lojasService.create(dto);
  }

  @Put(':id')
  @Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO)
  update(@Param('id') id: string, @Body() dto: UpdateLojaDto) {
    return this.lojasService.update(id, dto);
  }
}
