import { Type } from 'class-transformer';
import { FormaPagamento } from '@prisma/client';
import {
  ArrayMaxSize,
  ArrayNotEmpty,
  IsArray,
  IsBoolean,
  IsEnum,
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

export class NomeCadastroDto {
  @IsString()
  @IsNotEmpty({ message: 'Informe o nome' })
  @MaxLength(80)
  nome: string;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}

export class ParcelaNovaDto {
  @IsNumber({}, { message: 'Informe o valor da parcela' })
  @Min(0.01, { message: 'O valor da parcela deve ser maior que zero' })
  valor: number;

  @Matches(DIA, { message: 'Vencimento inválido' })
  vencimento: string;
}

export class PagarParcelaDto {
  // YYYY-MM-DD; vazio = hoje
  @IsOptional()
  @Matches(DIA, { message: 'Data do pagamento inválida' })
  data?: string;

  @IsEnum(FormaPagamento, { message: 'Informe a forma de pagamento' })
  formaPagamento: FormaPagamento;

  // Foto do comprovante (data URL de imagem)
  @IsOptional()
  @IsString()
  comprovante?: string;

  // Conta bancária de onde saiu o dinheiro
  @IsOptional()
  @IsString()
  contaBancariaId?: string;
}

export class EstornarParcelaDto {
  @IsOptional()
  @IsString()
  @MaxLength(300)
  motivo?: string;
}

export class DadosDespesaDto {
  @IsString()
  @IsNotEmpty({ message: 'Informe a descrição' })
  @MaxLength(200)
  descricao: string;

  @IsString()
  @IsNotEmpty({ message: 'Selecione a categoria' })
  categoriaId: string;

  @IsOptional()
  @IsString()
  centroCustoId?: string | null;

  @IsOptional()
  @IsString()
  fornecedorId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  responsavel?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  observacao?: string | null;
}

export class CriarDespesaDto extends DadosDespesaDto {
  @IsArray()
  @ArrayNotEmpty({ message: 'Informe ao menos uma parcela' })
  @ArrayMaxSize(60)
  @ValidateNested({ each: true })
  @Type(() => ParcelaNovaDto)
  parcelas: ParcelaNovaDto[];

  // Gasto já pago: lança as parcelas quitadas nesta data e forma
  @IsOptional()
  @ValidateNested()
  @Type(() => PagarParcelaDto)
  pagamento?: PagarParcelaDto;
}

export class EditarParcelaDto {
  @IsNumber({}, { message: 'Informe o valor da parcela' })
  @Min(0.01, { message: 'O valor da parcela deve ser maior que zero' })
  valor: number;

  @Matches(DIA, { message: 'Vencimento inválido' })
  vencimento: string;
}
