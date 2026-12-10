import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsInt,
  Max,
  Min,
  ValidateIf,
  IsString,
  IsOptional,
  IsBoolean,
  IsEmail,
  IsIn,
  IsPhoneNumber,
  Length,
  Matches,
  Validate,
  ValidateNested,
  ValidatorConstraint,
  ValidatorConstraintInterface,
  ValidationArguments,
} from 'class-validator';

function onlyDigits(value: string) {
  return value.replace(/\D/g, '');
}

function isValidCpf(digits: string) {
  if (!/^\d{11}$/.test(digits) || /^([0-9])\1{10}$/.test(digits)) return false;

  const calc = (limit: number) => {
    let sum = 0;
    for (let i = 0; i < limit; i += 1) sum += Number(digits[i]) * (limit + 1 - i);
    const mod = (sum * 10) % 11;
    return mod === 10 ? 0 : mod;
  };

  return calc(9) === Number(digits[9]) && calc(10) === Number(digits[10]);
}

function isValidCnpj(digits: string) {
  if (!/^\d{14}$/.test(digits) || /^([0-9])\1{13}$/.test(digits)) return false;

  const calc = (base: number[], weights: number[]) => {
    const sum = base.reduce((acc, digit, index) => acc + digit * weights[index], 0);
    const mod = sum % 11;
    return mod < 2 ? 0 : 11 - mod;
  };

  const numbers = digits.split('').map(Number);
  const first = calc(numbers.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  const second = calc(numbers.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]);
  return first === numbers[12] && second === numbers[13];
}

@ValidatorConstraint({ name: 'isCpfCnpjValido', async: false })
class CpfCnpjValidoConstraint implements ValidatorConstraintInterface {
  validate(value: unknown) {
    if (value === undefined || value === null || value === '') return true;
    if (typeof value !== 'string') return false;

    const digits = onlyDigits(value);
    return digits.length === 11
      ? isValidCpf(digits)
      : digits.length === 14
        ? isValidCnpj(digits)
        : false;
  }

  defaultMessage(args: ValidationArguments) {
    return `${args.property} inválido`;
  }
}

function Trimmed() {
  return Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));
}

// E-mail sempre minúsculo (o login compara exato). Opcional: campo vazio vira null (o @IsOptional só ignora null/undefined, não "").
function EmailOpcional() {
  return Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed.toLowerCase();
  });
}

export class CreateEnderecoClienteDto {
  @IsString()
  cep: string;

  @IsString()
  logradouro: string;

  @IsString()
  numero: string;

  @IsOptional()
  @IsString()
  complemento?: string;

  @IsString()
  bairro: string;

  @IsString()
  cidadeId: string;

  @IsOptional()
  @IsString()
  pontoReferencia?: string;

  @IsOptional()
  @IsBoolean()
  principal?: boolean;
}

export class AtivarAcessoDto {
  @EmailOpcional()
  @IsOptional()
  @IsEmail({}, { message: 'E-mail inválido' })
  email?: string;
}

const HORA = /^([01]\d|2[0-3]):[0-5]\d$/;

// Um período de funcionamento: dia da semana (0 = domingo) e horário de abrir e fechar.
// Dia sem período = fechado; dois períodos no mesmo dia = pausa para o almoço.
export class HorarioFuncionamentoDto {
  @IsInt()
  @Min(0)
  @Max(6)
  dia: number;

  @Matches(HORA, { message: 'Horário de abertura inválido (use HH:MM)' })
  abre: string;

  @Matches(HORA, { message: 'Horário de fechamento inválido (use HH:MM)' })
  fecha: string;
}

// Lista vazia = sem horário cadastrado (o Prisma não aceita null num campo Json)
const HorarioFuncionamento = () =>
  applyDecorators(
    ValidateIf((o) => o.horarioFuncionamento !== undefined),
    IsArray({ message: 'Horário de funcionamento inválido' }),
    ValidateNested({ each: true }),
    Type(() => HorarioFuncionamentoDto),
  );

export class CreateClienteDto {
  @Trimmed()
  @IsString()
  @Length(3, 120)
  @Matches(/^[\p{L}\p{N} .,'&()\/-]+$/u, {
    message: 'Nome ou razão social pode conter apenas letras, números e sinais básicos',
  })
  razaoSocialOuNome: string;

  @IsOptional()
  @IsString()
  nomeFantasia?: string;

  @Trimmed()
  @Validate(CpfCnpjValidoConstraint)
  cnpjCpf?: string;

  @Trimmed()
  @IsPhoneNumber('BR', { message: 'Telefone inválido' })
  telefone: string;

  @IsOptional()
  @IsString()
  whatsapp?: string;

  @EmailOpcional()
  @IsOptional()
  @IsEmail({}, { message: 'E-mail inválido' })
  email?: string;

  @ValidateNested()
  @Type(() => CreateEnderecoClienteDto)
  endereco: CreateEnderecoClienteDto;

  @IsOptional()
  @IsString()
  responsavelContato?: string;

  @IsOptional()
  @IsString()
  condicaoPagamento?: string;

  @IsOptional()
  @IsString()
  formaPagamentoUsual?: string;

  @IsOptional()
  @IsBoolean()
  necessitaNF?: boolean;

  @IsOptional()
  @IsString()
  observacoes?: string;

  @HorarioFuncionamento()
  horarioFuncionamento?: HorarioFuncionamentoDto[];
}

export class UpdateClienteDto {
  @IsOptional()
  @Trimmed()
  @IsString()
  @Length(3, 120)
  @Matches(/^[\p{L}\p{N} .,'&()\/-]+$/u, {
    message: 'Nome ou razão social pode conter apenas letras, números e sinais básicos',
  })
  razaoSocialOuNome?: string;

  @IsOptional()
  @IsString()
  nomeFantasia?: string;

  @IsOptional()
  @Trimmed()
  @Validate(CpfCnpjValidoConstraint)
  cnpjCpf?: string;

  @IsOptional()
  @Trimmed()
  @IsPhoneNumber('BR', { message: 'Telefone inválido' })
  telefone?: string;

  @IsOptional()
  @IsString()
  whatsapp?: string;

  @EmailOpcional()
  @IsOptional()
  @IsEmail({}, { message: 'E-mail inválido' })
  email?: string;

  @ValidateNested()
  @Type(() => CreateEnderecoClienteDto)
  endereco: CreateEnderecoClienteDto;

  @IsOptional()
  @IsString()
  responsavelContato?: string;

  @IsOptional()
  @IsString()
  condicaoPagamento?: string;

  @IsOptional()
  @IsString()
  formaPagamentoUsual?: string;

  @IsOptional()
  @IsBoolean()
  necessitaNF?: boolean;

  @IsOptional()
  @IsString()
  observacoes?: string;

  @HorarioFuncionamento()
  horarioFuncionamento?: HorarioFuncionamentoDto[];
}

export const TIPOS_CONTATO = ['LIGACAO', 'WHATSAPP', 'VISITA', 'OUTRO'];

export class CreateContatoClienteDto {
  @IsIn(TIPOS_CONTATO, { message: 'Tipo de contato inválido' })
  tipo: string;

  // Opcional: no calendário de contatos só se marca o dia e o tipo
  @IsOptional()
  @IsString()
  resumo?: string;

  // Dia do contato (YYYY-MM-DD); vazio = agora
  @IsOptional()
  @IsString()
  data?: string;

  // Quando voltar a falar com o cliente (YYYY-MM-DD)
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'Próximo contato inválido' })
  proximoContato?: string;
}
