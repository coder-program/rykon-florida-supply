import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

const DIA = /^\d{4}-\d{2}-\d{2}$/;

export class ContaBancariaDto {
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome da conta' })
  @MaxLength(80)
  nome: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  banco?: string | null;

  // Saldo na data de referência (pode ser negativo: conta no cheque especial)
  @IsNumber({}, { message: 'Informe o saldo de abertura' })
  saldoInicial: number;

  @Matches(DIA, { message: 'Data de referência do saldo inválida' })
  dataSaldoInicial: string;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}

export class TransferenciaDto {
  @IsString()
  @IsNotEmpty({ message: 'Selecione a conta de origem' })
  origemId: string;

  @IsString()
  @IsNotEmpty({ message: 'Selecione a conta de destino' })
  destinoId: string;

  @IsNumber({}, { message: 'Informe o valor' })
  @Min(0.01, { message: 'O valor deve ser maior que zero' })
  valor: number;

  // YYYY-MM-DD; vazio = hoje
  @IsOptional()
  @Matches(DIA, { message: 'Data inválida' })
  data?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  descricao?: string;
}

// Estorno: o motivo é obrigatório e fica no histórico com quem estornou, dia e hora
export class MotivoEstornoDto {
  @IsString()
  @IsNotEmpty({ message: 'Informe o motivo do estorno' })
  @MaxLength(300)
  motivo: string;
}

export const FONTES_MOVIMENTO = [
  'PAGAMENTO_PEDIDO',
  'APORTE',
  'PARCELA',
  'COMISSAO',
  'COMPRA_ESTOQUE',
  'DEVOLUCAO_APORTE',
  'REEMBOLSO',
  'TRANSFERENCIA',
] as const;
export type FonteMovimento = (typeof FONTES_MOVIMENTO)[number];

// Lançamentos antigos sem conta que dá para vincular (reembolso fica no histórico da devolução
// e transferência já nasce com as duas contas)
export const FONTES_ATRIBUIVEIS = [
  'PAGAMENTO_PEDIDO',
  'APORTE',
  'PARCELA',
  'COMISSAO',
  'COMPRA_ESTOQUE',
  'DEVOLUCAO_APORTE',
] as const;
export type FonteAtribuivel = (typeof FONTES_ATRIBUIVEIS)[number];

export class LancamentoDto {
  @IsIn(FONTES_ATRIBUIVEIS)
  fonte: FonteAtribuivel;

  @IsString()
  @IsNotEmpty()
  id: string;
}

export class AtribuirContaDto {
  @IsString()
  @IsNotEmpty({ message: 'Selecione a conta bancária' })
  contaBancariaId: string;

  @IsArray()
  @ArrayNotEmpty({ message: 'Selecione os lançamentos' })
  @ArrayMaxSize(5000)
  @ValidateNested({ each: true })
  @Type(() => LancamentoDto)
  lancamentos: LancamentoDto[];
}

export class ConciliarDto {
  @IsIn(FONTES_MOVIMENTO)
  fonte: FonteMovimento;

  @IsString()
  @IsNotEmpty()
  registroId: string;

  @IsBoolean()
  conciliado: boolean;
}
