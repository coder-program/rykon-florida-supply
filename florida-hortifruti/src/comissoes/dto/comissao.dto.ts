import { FormaPagamento } from '@prisma/client';
import {
  ArrayNotEmpty,
  IsArray,
  IsEnum,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';

export class DefinirComissaoDto {
  // null/vazio = pedido sem comissão (remove a que existia, se ainda não foi paga)
  @IsOptional()
  @IsString()
  representanteId?: string | null;

  @ValidateIf((o) => !!o.representanteId)
  @IsNumber({}, { message: 'Informe o percentual da comissão' })
  @Min(0.01, { message: 'O percentual deve ser maior que zero' })
  @Max(100, { message: 'O percentual não pode passar de 100%' })
  percentual?: number;
}

export class PagarComissoesDto {
  @IsString()
  @IsNotEmpty({ message: 'Selecione o representante' })
  representanteId: string;

  @IsArray()
  @ArrayNotEmpty({ message: 'Selecione ao menos uma comissão' })
  @IsString({ each: true })
  comissaoIds: string[];

  // YYYY-MM-DD; vazio = hoje
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Data do pagamento inválida' })
  data?: string;

  @IsEnum(FormaPagamento, { message: 'Forma de pagamento inválida' })
  formaPagamento: FormaPagamento;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacoes?: string;

  // Conta bancária do pagamento
  @IsOptional()
  @IsString()
  contaBancariaId?: string;
}

export class EstornarPagamentoDto {
  @IsString()
  @IsNotEmpty({ message: 'Informe o motivo do estorno' })
  @MaxLength(500)
  motivo: string;
}
