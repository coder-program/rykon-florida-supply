import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Request,
  UseGuards,
} from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles, SemSupervisor } from '../common/decorators/roles.decorator';
import { ContasPagarService } from './contas-pagar.service';
import {
  CriarDespesaDto,
  DadosDespesaDto,
  EditarParcelaDto,
  EstornarParcelaDto,
  ExcluirParcelaDto,
  NomeCadastroDto,
  PagarParcelaDto,
  PossiveisDuplicadasDto,
} from './dto/despesa.dto';
import {
  AtribuirContaDto,
  ConciliarDto,
  ContaBancariaDto,
  MotivoEstornoDto,
  TransferenciaDto,
} from './dto/conta-bancaria.dto';

// Contas a pagar, gastos, fluxo de caixa e resumo do Financeiro: só administrador e
// administrativo/financeiro (o supervisor continua só com Contas a Receber)
@Controller('financeiro')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(PapelUsuario.ADMINISTRADOR, PapelUsuario.ADMINISTRATIVO)
@SemSupervisor()
export class ContasPagarController {
  constructor(private service: ContasPagarService) {}

  @Get('categorias-despesa')
  categorias() {
    return this.service.listarCadastro('categoriaDespesa');
  }

  @Post('categorias-despesa')
  criarCategoria(@Body() dto: NomeCadastroDto) {
    return this.service.salvarCadastro('categoriaDespesa', dto);
  }

  @Put('categorias-despesa/:id')
  editarCategoria(@Param('id') id: string, @Body() dto: NomeCadastroDto) {
    return this.service.salvarCadastro('categoriaDespesa', dto, id);
  }

  @Get('centros-custo')
  centros() {
    return this.service.listarCadastro('centroCusto');
  }

  @Post('centros-custo')
  criarCentro(@Body() dto: NomeCadastroDto) {
    return this.service.salvarCadastro('centroCusto', dto);
  }

  @Put('centros-custo/:id')
  editarCentro(@Param('id') id: string, @Body() dto: NomeCadastroDto) {
    return this.service.salvarCadastro('centroCusto', dto, id);
  }

  @Get('contas-a-pagar')
  contasAPagar(
    @Query('situacao') situacao?: string,
    @Query('categoriaId') categoriaId?: string,
    @Query('fornecedorId') fornecedorId?: string,
    @Query('inicio') inicio?: string,
    @Query('fim') fim?: string,
  ) {
    return this.service.contasAPagar({ situacao, categoriaId, fornecedorId, inicio, fim });
  }

  @Get('lembretes-vencimento')
  lembretesVencimento() {
    return this.service.lembretesVencimento();
  }

  @Get('despesas/:id')
  despesa(@Param('id') id: string) {
    return this.service.despesa(id);
  }

  // Antes de lançar: contas/gastos com mesmo fornecedor, valor e dia (só aviso)
  @Post('despesas/possiveis-duplicadas')
  possiveisDuplicadas(@Body() dto: PossiveisDuplicadasDto) {
    return this.service.possiveisDuplicadas(dto);
  }

  @Post('despesas')
  criarDespesa(@Body() dto: CriarDespesaDto, @Request() req: any) {
    return this.service.criarDespesa(dto, req.user.id);
  }

  @Put('despesas/:id')
  editarDespesa(@Param('id') id: string, @Body() dto: DadosDespesaDto, @Request() req: any) {
    return this.service.editarDespesa(id, dto, req.user.id);
  }

  @Delete('despesas/:id')
  excluirDespesa(@Param('id') id: string, @Request() req: any) {
    return this.service.excluirDespesa(id, req.user.id);
  }

  @Patch('parcelas/:id')
  editarParcela(@Param('id') id: string, @Body() dto: EditarParcelaDto, @Request() req: any) {
    return this.service.editarParcela(id, dto, req.user.id);
  }

  @Delete('parcelas/:id')
  excluirParcela(@Param('id') id: string, @Query() dto: ExcluirParcelaDto, @Request() req: any) {
    return this.service.excluirParcela(id, dto.escopo, req.user.id);
  }

  @Post('parcelas/:id/pagar')
  pagarParcela(@Param('id') id: string, @Body() dto: PagarParcelaDto, @Request() req: any) {
    return this.service.pagarParcela(id, dto, req.user.id);
  }

  @Post('parcelas/:id/estornar')
  estornarParcela(@Param('id') id: string, @Body() dto: EstornarParcelaDto, @Request() req: any) {
    return this.service.estornarParcela(id, dto.motivo, req.user.id);
  }

  @Get('gastos')
  gastos(
    @Query('inicio') inicio?: string,
    @Query('fim') fim?: string,
    @Query('categoriaId') categoriaId?: string,
    @Query('centroCustoId') centroCustoId?: string,
    @Query('formaPagamento') formaPagamento?: string,
  ) {
    return this.service.gastos({ inicio, fim, categoriaId, centroCustoId, formaPagamento });
  }

  @Get('fluxo-caixa')
  fluxoCaixa(
    @Query('inicio') inicio?: string,
    @Query('fim') fim?: string,
    @Query('contaBancariaId') contaBancariaId?: string,
  ) {
    return this.service.fluxoCaixa({ inicio, fim, contaBancariaId });
  }

  @Get('resumo-financeiro')
  resumo(@Query('inicio') inicio?: string, @Query('fim') fim?: string) {
    return this.service.resumo({ inicio, fim });
  }

  // ---------- Contas bancárias ----------

  @Get('contas-bancarias')
  saldosContas() {
    return this.service.saldosContas();
  }

  // Só a lista para escolher a conta: supervisor, vendedor (quitação no app) e motorista
  // comercial (recebimento na entrega) também recebem
  @Get('contas-bancarias/ativas')
  @Roles(
    PapelUsuario.ADMINISTRADOR,
    PapelUsuario.ADMINISTRATIVO,
    PapelUsuario.SUPERVISOR,
    PapelUsuario.VENDEDOR,
    PapelUsuario.MOTORISTA,
  )
  contasAtivas() {
    return this.service.contasAtivas();
  }

  @Post('contas-bancarias')
  criarConta(@Body() dto: ContaBancariaDto, @Request() req: any) {
    return this.service.salvarConta(dto, req.user.id);
  }

  @Put('contas-bancarias/:id')
  editarConta(@Param('id') id: string, @Body() dto: ContaBancariaDto, @Request() req: any) {
    return this.service.salvarConta(dto, req.user.id, id);
  }

  @Get('transferencias')
  transferencias() {
    return this.service.transferencias();
  }

  @Post('transferencias')
  transferir(@Body() dto: TransferenciaDto, @Request() req: any) {
    return this.service.transferir(dto, req.user.id);
  }

  @Post('transferencias/:id/estornar')
  estornarTransferencia(
    @Param('id') id: string,
    @Body() dto: MotivoEstornoDto,
    @Request() req: any,
  ) {
    return this.service.estornarTransferencia(id, dto.motivo, req.user.id);
  }

  @Get('lancamentos-sem-conta')
  lancamentosSemConta() {
    return this.service.lancamentosSemConta();
  }

  @Post('lancamentos-sem-conta/atribuir')
  atribuirConta(@Body() dto: AtribuirContaDto, @Request() req: any) {
    return this.service.atribuirConta(dto.contaBancariaId, dto.lancamentos, req.user.id);
  }

  @Post('conciliacao')
  conciliar(@Body() dto: ConciliarDto, @Request() req: any) {
    return this.service.conciliar(dto.fonte, dto.registroId, dto.conciliado, req.user.id);
  }
}
