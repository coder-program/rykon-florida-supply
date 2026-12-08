import { semLoja } from '../common/loja-contexto';
import { Controller, Get, Post, Param, UseGuards } from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { EtiquetasService } from './etiquetas.service';

// A etiqueta traz endereço e telefone do cliente: o revendedor não acessa
const SEM_REVENDEDOR = Object.values(PapelUsuario).filter(
  (papel) => papel !== PapelUsuario.REVENDEDOR,
);

@Controller()
export class EtiquetasController {
  constructor(private etiquetasService: EtiquetasService) {}

  @Post('etiquetas/pedido/:pedidoId')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(PapelUsuario.ADMINISTRATIVO, PapelUsuario.ADMINISTRADOR, PapelUsuario.SUPERVISOR)
  garantirParaPedido(@Param('pedidoId') pedidoId: string) {
    return this.etiquetasService.garantirParaPedido(pedidoId);
  }

  // Dados completos para impressão da etiqueta (autenticado)
  @Get('etiquetas/:id')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...SEM_REVENDEDOR)
  buscarCompleto(@Param('id') id: string) {
    return this.etiquetasService.buscarCompleto(id);
  }

  @Get('etiquetas/:id/qrcode')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...SEM_REVENDEDOR)
  gerarQRCode(@Param('id') id: string) {
    return this.etiquetasService.gerarQRCode(id);
  }

  @Post('etiquetas/:id/reimprimir')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(...SEM_REVENDEDOR)
  reimprimir(@Param('id') id: string) {
    return this.etiquetasService.marcarReimpressao(id);
  }

  // Rota PÚBLICA: rastreio do pedido pelo link enviado ao cliente no WhatsApp
  @Get('p/:token/rastreio')
  rastreio(@Param('token') token: string) {
    // Sem login: o token secreto identifica o pedido (de qualquer loja)
    return semLoja(() => this.etiquetasService.rastreio(token));
  }

  // Rota PÚBLICA — é para onde o QR Code aponta, sem necessidade de login (item 34.2)
  @Get('p/:token')
  paginaPublica(@Param('token') token: string) {
    return semLoja(() => this.etiquetasService.buscarPorToken(token));
  }
}
