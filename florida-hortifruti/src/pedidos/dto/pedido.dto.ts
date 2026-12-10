import {
  IsString,
  IsArray,
  IsNumber,
  IsBoolean,
  IsOptional,
  IsEnum,
  IsIn,
  ValidateNested,
  Min,
  Max,
  IsInt,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { FormaPagamento, StatusPedido, StatusSolicitacaoAlteracao } from '@prisma/client';
import { FORMAS_PAGAMENTO_ATIVAS, MENSAGEM_FORMA_INVALIDA } from '../../common/formas-pagamento';

class ItemPedidoDto {
  @IsString()
  produtoId: string;

  @IsNumber()
  quantidade: number;

  @IsNumber()
  valorUnitario: number;

  // Lote escolhido pelo vendedor (opcional: sem lote, a baixa sai do mais antigo)
  @IsOptional()
  @IsString()
  loteId?: string;
}

export class CreatePedidoDto {
  @IsString()
  clienteId: string;

  // Dia em que a venda foi fechada (YYYY-MM-DD); vazio = hoje. Às vezes o pedido é
  // cadastrado no dia seguinte e precisa contar no dia da venda (relatórios, metas)
  @IsOptional()
  @IsString()
  data?: string;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemPedidoDto)
  itens: ItemPedidoDto[];

  @IsOptional()
  @IsNumber()
  valorFrete?: number;

  @IsOptional()
  @IsBoolean()
  freteInclusoNoPreco?: boolean;

  @IsOptional()
  @IsNumber()
  descontoValor?: number;

  @IsOptional()
  @IsNumber()
  descontoPercentual?: number;

  @IsIn(FORMAS_PAGAMENTO_ATIVAS, { message: MENSAGEM_FORMA_INVALIDA })
  formaPagamento: FormaPagamento;

  @IsOptional()
  @IsString()
  dataVencimento?: string;

  @IsOptional()
  @IsString()
  condicaoNegociada?: string;

  @IsOptional()
  @IsBoolean()
  necessitaNF?: boolean;

  @IsOptional()
  @IsBoolean()
  necessitaRecibo?: boolean;

  @IsOptional()
  @IsString()
  observacoes?: string;
}

class PrecoItemPedidoDto {
  @IsString()
  itemId: string;

  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  valorUnitario: number;
}

// Seção 3.2: administrativo pode editar pedido antes de aprovar
export class UpdatePedidoDto {
  @IsOptional()
  @IsString()
  clienteId?: string;

  @IsOptional()
  @IsString()
  vendedorId?: string;

  // Dia da venda (YYYY-MM-DD), para corrigir pedido cadastrado com a data errada
  @IsOptional()
  @IsString()
  data?: string;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemPedidoDto)
  itens?: ItemPedidoDto[];

  // Só o preço das linhas do pedido (vale também para pedido entregue)
  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PrecoItemPedidoDto)
  precos?: PrecoItemPedidoDto[];

  @IsOptional()
  @IsNumber()
  valorFrete?: number;

  @IsOptional()
  @IsBoolean()
  freteInclusoNoPreco?: boolean;

  @IsOptional()
  @IsNumber()
  descontoValor?: number;

  @IsOptional()
  @IsNumber()
  descontoPercentual?: number;

  @IsOptional()
  @IsEnum(FormaPagamento)
  formaPagamento?: FormaPagamento;

  @IsOptional()
  @IsString()
  dataVencimento?: string;

  @IsOptional()
  @IsString()
  condicaoNegociada?: string;

  @IsOptional()
  @IsBoolean()
  necessitaNF?: boolean;

  @IsOptional()
  @IsBoolean()
  necessitaRecibo?: boolean;

  @IsOptional()
  @IsString()
  observacoes?: string;
}

// Seção 19: filtros para listagem de pedidos
export class FiltrosPedidoDto {
  @IsOptional()
  @IsString()
  clienteId?: string;

  @IsOptional()
  @IsString()
  vendedorId?: string;

  @IsOptional()
  @IsEnum(StatusPedido)
  status?: StatusPedido;

  @IsOptional()
  @IsEnum(FormaPagamento)
  formaPagamento?: FormaPagamento;

  @IsOptional()
  @IsString()
  dataInicio?: string;

  @IsOptional()
  @IsString()
  dataFim?: string;

  @IsOptional()
  @Transform(({ value }) => value === 'true' || value === true)
  @IsBoolean()
  necessitaNF?: boolean;

  // Nº do pedido, cliente ou vendedor
  @IsOptional()
  @IsString()
  busca?: string;

  // Com página, a resposta vira { itens, total, pagina, porPagina }; sem, a lista inteira
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  pagina?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  porPagina?: number;
}

class ItemSolicitacaoAlteracaoDto {
  @IsString()
  produtoId: string;

  // Linha do pedido a alterar quando o produto foi dividido entre lotes
  @IsOptional()
  @IsString()
  loteId?: string;

  @IsNumber()
  @Min(1)
  quantidade: number;
}

export class CriarSolicitacaoAlteracaoDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemSolicitacaoAlteracaoDto)
  itens: ItemSolicitacaoAlteracaoDto[];

  @IsOptional()
  @IsString()
  observacao?: string;
}

export class NegarSolicitacaoDto {
  @IsOptional()
  @IsString()
  resposta?: string;
}

export class FiltrosSolicitacaoDto {
  @IsOptional()
  @IsEnum(StatusSolicitacaoAlteracao)
  status?: StatusSolicitacaoAlteracao;
}

export class MarcarEntregueDto {
  @IsOptional()
  @IsString()
  recebidoPor?: string;

  @IsOptional()
  @IsString()
  observacaoEntrega?: string;

  @IsOptional()
  @IsString()
  fotoEntrega?: string;
}

export class RejeitarPedidoDto {
  @IsString()
  motivo: string;
}

export class AtribuirPedidoDto {
  @IsOptional()
  @IsString()
  vendedorId?: string;

  @IsOptional()
  @IsString()
  entregadorId?: string;
}

export class AtualizarItensPedidoDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemPedidoDto)
  itens: ItemPedidoDto[];
}

// Pagamento recebido pelo motorista comercial na entrega (multipart, com a foto em "foto")
export class PagamentoEntregaDto {
  @IsNumber({}, { message: 'Informe o valor recebido' })
  @Min(0.01, { message: 'Informe o valor recebido' })
  valor: number;

  @IsIn(FORMAS_PAGAMENTO_ATIVAS, { message: MENSAGEM_FORMA_INVALIDA })
  formaPagamento: FormaPagamento;

  @IsOptional()
  @IsString()
  contaBancariaId?: string;
}

export class ConfirmarEntregaMotoristaDto {
  @IsString()
  nomeRecebedor: string;

  @IsOptional()
  @IsString()
  observacao?: string;

  @IsOptional()
  @IsNumber()
  latitude?: number;

  @IsOptional()
  @IsNumber()
  longitude?: number;

  @IsOptional()
  @IsString()
  fotoEntrega?: string;
}

export class ScanEtiquetaDto {
  @IsString()
  token: string;
}

export class CriarPedidoPortalDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ItemPedidoPortalDto)
  itens: ItemPedidoPortalDto[];

  @IsOptional()
  @IsString()
  observacoes?: string;

  @IsOptional()
  @IsIn(FORMAS_PAGAMENTO_ATIVAS, { message: MENSAGEM_FORMA_INVALIDA })
  formaPagamento?: FormaPagamento;
}

class ItemPedidoPortalDto {
  @IsString()
  produtoId: string;

  @Type(() => Number)
  @IsNumber()
  @Min(1)
  quantidade: number;
}

export class PrecoRevendaItemDto {
  @IsString()
  produtoId: string;

  @IsNumber()
  @Min(0)
  valor: number;
}

export class PrecosRevendaDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => PrecoRevendaItemDto)
  precos: PrecoRevendaItemDto[];
}
