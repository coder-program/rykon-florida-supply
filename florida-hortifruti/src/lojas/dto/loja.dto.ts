import { Transform } from 'class-transformer';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

const aparado = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export class CreateLojaDto {
  @aparado()
  @IsString()
  @MinLength(2, { message: 'Nome da loja muito curto' })
  @MaxLength(60)
  nome: string;
}

export class UpdateLojaDto {
  @IsOptional()
  @aparado()
  @IsString()
  @MinLength(2, { message: 'Nome da loja muito curto' })
  @MaxLength(60)
  nome?: string;

  @IsOptional()
  @IsBoolean()
  ativo?: boolean;
}
