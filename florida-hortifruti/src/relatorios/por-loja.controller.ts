import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { PorLojaService } from './por-loja.service';

// Comparativo entre lojas: quem vê o financeiro (administrador e administrativo)
@Controller('relatorios/por-loja')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO)
export class PorLojaController {
  constructor(private porLoja: PorLojaService) {}

  @Get()
  resumo(@Query('inicio') inicio?: string, @Query('fim') fim?: string) {
    return this.porLoja.resumo({ inicio, fim });
  }
}
