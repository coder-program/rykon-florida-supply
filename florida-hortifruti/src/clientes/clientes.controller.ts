import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  Body,
  Query,
  UseGuards,
  Request,
} from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { ClientesService } from './clientes.service';
import { ProdutosService } from '../produtos/produtos.service';
import {
  AtivarAcessoDto,
  CreateClienteDto,
  CreateContatoClienteDto,
  UpdateClienteDto,
} from './dto/cliente.dto';
import { UpsertPrecoClienteDto } from '../produtos/dto/produto.dto';

@Controller('clientes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(
  PapelUsuario.VENDEDOR,
  PapelUsuario.SUPERVISOR,
  PapelUsuario.ADMINISTRATIVO,
  PapelUsuario.ADMINISTRADOR,
  PapelUsuario.REVENDEDOR,
)
export class ClientesController {
  constructor(
    private clientesService: ClientesService,
    private produtosService: ProdutosService,
  ) {}

  @Post()
  create(@Body() dto: CreateClienteDto, @Request() req: any) {
    return this.clientesService.create(dto, req.user);
  }

  @Get()
  findAll(
    @Request() req: any,
    @Query('busca') busca?: string,
    @Query('incluirInativos') incluirInativos?: string,
  ) {
    if (busca) return this.clientesService.search(busca, req.user);
    return this.clientesService.findAll(incluirInativos === 'true', req.user);
  }

  // Gestão de contato (supervisor e escritório)
  @Get('contatos/ultimos')
  @Roles(PapelUsuario.SUPERVISOR, PapelUsuario.ADMINISTRATIVO, PapelUsuario.ADMINISTRADOR)
  ultimosContatos() {
    return this.clientesService.ultimosContatos();
  }

  // Calendário do mês: vendedor registra e vê os dele; escritório e supervisor veem todos
  @Get('contatos/mes')
  @Roles(
    PapelUsuario.VENDEDOR,
    PapelUsuario.SUPERVISOR,
    PapelUsuario.ADMINISTRATIVO,
    PapelUsuario.ADMINISTRADOR,
  )
  contatosDoMes(@Query('mes') mes: string | undefined, @Request() req: any) {
    return this.clientesService.contatosDoMes(mes, req.user);
  }

  @Delete('contatos/:contatoId')
  @Roles(
    PapelUsuario.VENDEDOR,
    PapelUsuario.SUPERVISOR,
    PapelUsuario.ADMINISTRATIVO,
    PapelUsuario.ADMINISTRADOR,
  )
  removerContato(@Param('contatoId') contatoId: string, @Request() req: any) {
    return this.clientesService.removerContato(contatoId, req.user);
  }

  @Get(':id/contatos')
  @Roles(PapelUsuario.SUPERVISOR, PapelUsuario.ADMINISTRATIVO, PapelUsuario.ADMINISTRADOR)
  async contatos(@Param('id') id: string, @Request() req: any) {
    await this.clientesService.garantirAcesso(id, req.user, { leitura: true });
    return this.clientesService.listarContatos(id);
  }

  @Post(':id/contatos')
  @Roles(
    PapelUsuario.VENDEDOR,
    PapelUsuario.SUPERVISOR,
    PapelUsuario.ADMINISTRATIVO,
    PapelUsuario.ADMINISTRADOR,
  )
  async registrarContato(
    @Param('id') id: string,
    @Body() dto: CreateContatoClienteDto,
    @Request() req: any,
  ) {
    await this.clientesService.garantirAcesso(id, req.user, { leitura: true });
    return this.clientesService.registrarContato(id, dto, req.user.id);
  }

  @Get(':id')
  async findOne(@Param('id') id: string, @Request() req: any) {
    await this.clientesService.garantirAcesso(id, req.user, { leitura: true });
    return this.clientesService.visivelPara(await this.clientesService.findOne(id), req.user);
  }

  @Put(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateClienteDto, @Request() req: any) {
    await this.clientesService.garantirAcesso(id, req.user);
    return this.clientesService.update(id, dto);
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Request() req: any) {
    await this.clientesService.garantirAcesso(id, req.user);
    return this.clientesService.remove(id);
  }

  @Post(':id/reativar')
  async reativar(@Param('id') id: string, @Request() req: any) {
    await this.clientesService.garantirAcesso(id, req.user);
    return this.clientesService.reativar(id);
  }

  @Post(':id/ativar-acesso')
  @Roles(PapelUsuario.ADMINISTRATIVO, PapelUsuario.ADMINISTRADOR)
  ativarAcesso(@Param('id') id: string, @Body() dto: AtivarAcessoDto) {
    return this.clientesService.ativarAcesso(id, dto.email);
  }

  @Get(':id/precos')
  @Roles(PapelUsuario.ADMINISTRATIVO, PapelUsuario.ADMINISTRADOR)
  listarPrecos(@Param('id') id: string) {
    return this.produtosService.listarPrecosCliente(id);
  }

  @Put(':id/precos')
  @Roles(PapelUsuario.ADMINISTRATIVO, PapelUsuario.ADMINISTRADOR)
  definirPreco(@Param('id') id: string, @Body() dto: UpsertPrecoClienteDto, @Request() req: any) {
    return this.produtosService.definirPrecoCliente(
      id,
      dto.produtoId,
      dto.precoUnitario,
      req.user.id,
    );
  }
}
