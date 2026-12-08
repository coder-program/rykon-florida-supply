import { beforeEach, describe, expect, it, vi } from 'vitest';
import { lastValueFrom, of } from 'rxjs';
import { ForbiddenException } from '@nestjs/common';
import { LojaInterceptor, limparCacheLojas } from './loja.interceptor';
import { contextoLoja } from './loja-contexto';
import { criarPrismaMock } from '../test-utils/prisma-mock';

function contexto(req: any) {
  return { getType: () => 'http', switchToHttp: () => ({ getRequest: () => req }) } as any;
}

function montar() {
  const prisma = criarPrismaMock();
  prisma.loja.findMany.mockResolvedValue([{ id: 'l1' }, { id: 'l2' }]);
  prisma.usuarioLoja.findMany.mockResolvedValue([{ lojaId: 'l1' }]);
  prisma.cliente.findFirst.mockResolvedValue({ lojaId: 'l2' });
  return { prisma, interceptor: new LojaInterceptor(prisma as any) };
}

describe('LojaInterceptor', () => {
  beforeEach(() => limparCacheLojas());

  it('lojas por perfil: administrador todas, cliente a do cadastro, equipe as vinculadas', async () => {
    const { interceptor } = montar();
    expect(
      await interceptor.contexto({ user: { id: 'a', papel: 'ADMINISTRADOR' }, headers: {} }),
    ).toEqual({
      lojaIds: ['l1', 'l2'],
      lojaAtual: null,
    });
    expect(
      await interceptor.contexto({ user: { id: 'c', papel: 'CLIENTE' }, headers: {} }),
    ).toEqual({
      lojaIds: ['l2'],
      lojaAtual: 'l2',
    });
    expect(
      await interceptor.contexto({ user: { id: 'v', papel: 'VENDEDOR' }, headers: {} }),
    ).toEqual({
      lojaIds: ['l1'],
      lojaAtual: 'l1',
    });
  });

  it('cabeçalho escolhe uma loja permitida e recusa as outras', async () => {
    const { interceptor } = montar();
    const admin = { id: 'a', papel: 'ADMINISTRADOR' };
    expect(await interceptor.contexto({ user: admin, headers: { 'x-loja-id': 'l2' } })).toEqual({
      lojaIds: ['l2'],
      lojaAtual: 'l2',
    });
    expect(
      await interceptor.contexto({ user: admin, headers: { 'x-loja-id': 'todas' } }),
    ).toMatchObject({ lojaAtual: null });
    await expect(
      interceptor.contexto({
        user: { id: 'v', papel: 'VENDEDOR' },
        headers: { 'x-loja-id': 'l2' },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it('usuário sem loja não acessa', async () => {
    const { prisma, interceptor } = montar();
    prisma.usuarioLoja.findMany.mockResolvedValue([]);
    await expect(
      interceptor.contexto({ user: { id: 'x', papel: 'MOTORISTA' }, headers: {} }),
    ).rejects.toThrow('nenhuma loja');
  });

  it('guarda as lojas do usuário por um minuto', async () => {
    const { prisma, interceptor } = montar();
    await interceptor.lojasDoUsuario('v', 'VENDEDOR');
    await interceptor.lojasDoUsuario('v', 'VENDEDOR');
    expect(prisma.usuarioLoja.findMany).toHaveBeenCalledTimes(1);
  });

  it('o handler roda com a loja no contexto; rota sem login passa direto', async () => {
    const { interceptor } = montar();
    const handler = { handle: vi.fn(() => of(contextoLoja())) };
    const req = { user: { id: 'v', papel: 'VENDEDOR' }, headers: {} };
    expect(await lastValueFrom(interceptor.intercept(contexto(req), handler))).toEqual({
      lojaIds: ['l1'],
      lojaAtual: 'l1',
    });
    expect(
      await lastValueFrom(interceptor.intercept(contexto({ headers: {} }), handler)),
    ).toBeUndefined();
  });
});
