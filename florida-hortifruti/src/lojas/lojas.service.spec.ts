import { beforeEach, describe, expect, it } from 'vitest';
import { ConflictException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { criarPrismaMock, type PrismaMock } from '../test-utils/prisma-mock';
import { limparCacheLojas } from '../common/loja.interceptor';
import { LojasService } from './lojas.service';

const dup = () =>
  new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '5' });

describe('LojasService', () => {
  let prisma: PrismaMock;
  let service: LojasService;
  beforeEach(() => {
    limparCacheLojas();
    prisma = criarPrismaMock();
    service = new LojasService(prisma as any);
  });

  it('minhas: lojas do usuário na ordem de acesso, com nome', async () => {
    prisma.usuarioLoja.findMany.mockResolvedValue([{ lojaId: 'l2' }, { lojaId: 'l1' }]);
    prisma.loja.findMany.mockResolvedValue([
      { id: 'l1', nome: 'Loja 1' },
      { id: 'l2', nome: 'Loja 2' },
    ]);
    expect(await service.minhas('v', 'VENDEDOR')).toEqual([
      { id: 'l2', nome: 'Loja 2' },
      { id: 'l1', nome: 'Loja 1' },
    ]);
  });

  it('cria e renomeia; nome repetido vira mensagem clara', async () => {
    prisma.loja.create.mockResolvedValue({ id: 'n' });
    expect(await service.create({ nome: 'Loja 3' })).toEqual({ id: 'n' });
    prisma.loja.create.mockRejectedValue(dup());
    await expect(service.create({ nome: 'Loja 3' })).rejects.toBeInstanceOf(ConflictException);

    await expect(service.update('x', { nome: 'y' })).rejects.toThrow('Loja não encontrada');
    prisma.loja.findUnique.mockResolvedValue({ id: 'l1' });
    prisma.loja.update.mockRejectedValue(dup());
    await expect(service.update('l1', { nome: 'Loja 2' })).rejects.toThrow('Já existe uma loja');
    prisma.loja.update.mockRejectedValue(new Error('outro'));
    await expect(service.update('l1', { nome: 'z' })).rejects.toThrow('outro');
  });

  it('não desativa a última loja ativa', async () => {
    prisma.loja.findUnique.mockResolvedValue({ id: 'l1' });
    prisma.loja.count.mockResolvedValue(0);
    await expect(service.update('l1', { ativo: false })).rejects.toThrow('pelo menos uma loja');
    prisma.loja.count.mockResolvedValue(1);
    prisma.loja.update.mockResolvedValue({ id: 'l1', ativo: false });
    expect(await service.update('l1', { ativo: false })).toMatchObject({ ativo: false });
  });

  it('lista todas as lojas com quantos usuários têm acesso', async () => {
    await service.findAll();
    expect(prisma.loja.findMany.mock.calls[0][0]).toMatchObject({
      include: { _count: { select: { usuarios: true } } },
    });
  });
});
