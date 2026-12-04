import { Body, Controller, Get, Param, Post, Put, Query, Request, UseGuards } from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles, SemSupervisor } from '../common/decorators/roles.decorator';
import { ComissoesService } from './comissoes.service';
import { DefinirComissaoDto, EstornarPagamentoDto, PagarComissoesDto } from './dto/comissao.dto';

// Comissões: só administrador e administrativo/financeiro (nem o supervisor)
@Controller('comissoes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO)
@SemSupervisor()
export class ComissoesController {
  constructor(private service: ComissoesService) {}

  @Get()
  listar(
    @Query('inicio') inicio?: string,
    @Query('fim') fim?: string,
    @Query('representanteId') representanteId?: string,
    @Query('status') status?: string,
  ) {
    return this.service.listar({ inicio, fim, representanteId, status });
  }

  @Get('representantes')
  representantes() {
    return this.service.representantes();
  }

  @Get('pagamentos')
  pagamentos(@Query('representanteId') representanteId?: string) {
    return this.service.pagamentos(representanteId);
  }

  @Post('pagamentos')
  pagar(@Body() dto: PagarComissoesDto, @Request() req: any) {
    return this.service.pagar(dto, req.user.id);
  }

  // Estorno/ajuste de pagamento: administrador e financeiro (fica no histórico)
  @Post('pagamentos/:id/estornar')
  estornar(@Param('id') id: string, @Body() dto: EstornarPagamentoDto, @Request() req: any) {
    return this.service.estornar(id, dto.motivo, req.user.id);
  }

  @Get('historico')
  historico() {
    return this.service.historicoRecente();
  }

  @Get('pedido/:pedidoId')
  doPedido(@Param('pedidoId') pedidoId: string) {
    return this.service.doPedido(pedidoId);
  }

  @Put('pedido/:pedidoId')
  definir(
    @Param('pedidoId') pedidoId: string,
    @Body() dto: DefinirComissaoDto,
    @Request() req: any,
  ) {
    // Vincular, editar e remover: administrador e financeiro (tudo vai para o histórico)
    return this.service.definir(pedidoId, dto, req.user);
  }
}
