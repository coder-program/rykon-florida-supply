import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { limparCacheLojas, lojasDoUsuario } from '../common/loja.interceptor';
import { CreateLojaDto, UpdateLojaDto } from './dto/loja.dto';

@Injectable()
export class LojasService {
  constructor(private prisma: PrismaService) {}

  /** Lojas que o usuário pode escolher (seletor do painel e dos apps) */
  async minhas(usuarioId: string, papel: string) {
    const ids = await lojasDoUsuario(this.prisma, usuarioId, papel);
    const lojas = await this.prisma.loja.findMany({
      where: { id: { in: ids } },
      select: { id: true, nome: true },
    });
    return ids.map((id) => lojas.find((l) => l.id === id)).filter(Boolean);
  }

  findAll() {
    return this.prisma.loja.findMany({
      orderBy: { criadoEm: 'asc' },
      include: { _count: { select: { usuarios: true } } },
    });
  }

  async create(dto: CreateLojaDto) {
    try {
      const loja = await this.prisma.loja.create({ data: { nome: dto.nome } });
      limparCacheLojas();
      return loja;
    } catch (erro) {
      throw this.nomeRepetido(erro);
    }
  }

  async update(id: string, dto: UpdateLojaDto) {
    const loja = await this.prisma.loja.findUnique({ where: { id } });
    if (!loja) throw new NotFoundException('Loja não encontrada');
    if (dto.ativo === false) {
      const outras = await this.prisma.loja.count({ where: { ativo: true, id: { not: id } } });
      if (outras === 0) throw new ConflictException('Precisa ficar pelo menos uma loja ativa');
    }
    try {
      const atualizada = await this.prisma.loja.update({ where: { id }, data: dto });
      limparCacheLojas();
      return atualizada;
    } catch (erro) {
      throw this.nomeRepetido(erro);
    }
  }

  private nomeRepetido(erro: unknown) {
    return erro instanceof Prisma.PrismaClientKnownRequestError && erro.code === 'P2002'
      ? new ConflictException('Já existe uma loja com este nome')
      : erro;
  }
}
