import { describe, expect, it, vi } from 'vitest';
import { ForbiddenException } from '@nestjs/common';
import {
  aplicarLoja,
  comContextoLoja,
  emCadaLoja,
  lojaAtual,
  lojaDaGravacao,
  semLoja,
  type ContextoLoja,
} from './loja-contexto';

const L1: ContextoLoja = { lojaIds: ['l1'], lojaAtual: 'l1' };
const TODAS: ContextoLoja = { lojaIds: ['l1', 'l2'], lojaAtual: null };

function rodar(model: string, action: string, args: any, ctx: ContextoLoja | undefined = L1) {
  const params = { model, action, args };
  aplicarLoja(params, ctx);
  return params.args;
}

// Fora de requisição (sem loja nenhuma no contexto)
function semContexto(model: string, p: { action: string; args: any }) {
  const params = { model, ...p };
  aplicarLoja(params);
  return params.args;
}

describe('isolamento entre lojas', () => {
  it('leituras, alterações e exclusões só alcançam a loja da requisição', () => {
    for (const action of [
      'findMany',
      'findUnique',
      'count',
      'aggregate',
      'groupBy',
      'update',
      'updateMany',
      'delete',
      'deleteMany',
    ]) {
      expect(rodar('Pedido', action, { where: { id: 'p' } }).where).toEqual({
        id: 'p',
        AND: [{ lojaId: 'l1' }],
      });
    }
    // Filtro que já tinha AND continua valendo junto com o da loja
    expect(rodar('Cliente', 'findMany', { where: { AND: { ativo: true } } }).where.AND).toEqual([
      { ativo: true },
      { lojaId: 'l1' },
    ]);
    expect(rodar('Produto', 'findMany', undefined).where).toEqual({ AND: [{ lojaId: 'l1' }] });
  });

  it('"Todas" lê das lojas do usuário, mas não grava', () => {
    expect(rodar('Pedido', 'findMany', {}, TODAS).where.AND).toEqual([
      { lojaId: { in: ['l1', 'l2'] } },
    ]);
    expect(() => rodar('Pedido', 'create', { data: {} }, TODAS)).toThrow('Selecione uma loja');
  });

  it('create grava na loja da requisição e recusa outra loja', () => {
    expect(rodar('Cliente', 'create', { data: { nome: 'x' } }).data.lojaId).toBe('l1');
    expect(rodar('Cliente', 'createMany', { data: [{}, {}] }).data).toEqual([
      { lojaId: 'l1' },
      { lojaId: 'l1' },
    ]);
    expect(() => rodar('Cliente', 'create', { data: { lojaId: 'l2' } })).toThrow(
      ForbiddenException,
    );
  });

  it('creates aninhados (pedido com itens) também recebem a loja', () => {
    const args = rodar('Pedido', 'create', {
      data: {
        itens: { create: [{ produtoId: 'a' }, { produtoId: 'b' }] },
        pagamentos: { createMany: { data: [{ valor: 1 }] } },
        historicoStatus: { create: { status: 'X' } }, // tabela sem loja: fica como está
      },
    });
    expect(args.data.itens.create).toEqual([
      { produtoId: 'a', lojaId: 'l1' },
      { produtoId: 'b', lojaId: 'l1' },
    ]);
    expect(args.data.pagamentos.createMany.data[0].lojaId).toBe('l1');
    expect(args.data.historicoStatus.create.lojaId).toBeUndefined();

    // Update que cria filhos e create a partir de tabela compartilhada
    const up = rodar('Pedido', 'update', {
      where: { id: 'p' },
      data: { itens: { create: { produtoId: 'c' } } },
    });
    expect(up.data.itens.create.lojaId).toBe('l1');
    const usuario = rodar('Usuario', 'create', { data: { contatosCliente: { create: [{}] } } });
    expect(usuario.data.contatosCliente.create[0].lojaId).toBe('l1');
  });

  it('não move registro para outra loja', () => {
    expect(() => rodar('Pedido', 'update', { where: { id: 'p' }, data: { lojaId: 'l2' } })).toThrow(
      'outra loja',
    );
    expect(() =>
      rodar('Pedido', 'update', {
        where: { id: 'p' },
        data: { itens: { create: { lojaId: 'l2' } } },
      }),
    ).toThrow(ForbiddenException);
  });

  it('upsert filtra a busca e preenche a criação', () => {
    const args = rodar('MetaAbatimento', 'upsert', { where: { id: 'm' }, create: {}, update: {} });
    expect(args.where.AND).toEqual([{ lojaId: 'l1' }]);
    expect(args.create.lojaId).toBe('l1');
  });

  it('sem loja definida, tabela de loja falha em vez de devolver tudo', () => {
    expect(() => semContexto('Pedido', { action: 'findMany', args: {} })).toThrow(
      'sem loja definida',
    );
    // Tabelas compartilhadas e chamadas sem modelo seguem normais
    expect(
      semContexto('Usuario', { action: 'findMany', args: { where: { id: 'u' } } }).where,
    ).toEqual({
      id: 'u',
    });
    expect(() => aplicarLoja({ action: 'findMany' }, undefined)).not.toThrow();
  });

  it('rotina do sistema enxerga tudo sem filtro', () => {
    expect(rodar('Pedido', 'findMany', { where: { id: 'p' } }, { sistema: true }).where).toEqual({
      id: 'p',
    });
  });

  it('log de auditoria (devoluções, históricos) é da loja', () => {
    expect(rodar('LogAuditoria', 'create', { data: { acao: 'x' } }).data.lojaId).toBe('l1');
    expect(rodar('LogAuditoria', 'findMany', { where: {} }).where).toEqual({
      AND: [{ lojaId: 'l1' }],
    });
    // Devolução de outra loja não é encontrada nem alterada pelo id
    expect(rodar('LogAuditoria', 'update', { where: { id: 'd' }, data: {} }).where.AND).toEqual([
      { lojaId: 'l1' },
    ]);
    expect(rodar('LogAuditoria', 'findMany', {}, TODAS).where.AND).toEqual([
      { lojaId: { in: ['l1', 'l2'] } },
    ]);
  });

  it('contexto acompanha o código assíncrono da requisição', async () => {
    expect(lojaAtual()).toBeNull();
    await comContextoLoja(L1, async () => {
      await Promise.resolve();
      expect(lojaAtual()).toBe('l1');
      expect(lojaDaGravacao()).toBe('l1');
    });
    await semLoja(async () => expect(lojaAtual()).toBeNull());
    expect(() => lojaDaGravacao()).toThrow('sem loja');
    comContextoLoja(TODAS, () => expect(() => lojaDaGravacao()).toThrow('Selecione'));
  });

  it('rotina agendada roda uma vez em cada loja', async () => {
    const vistas: (string | null)[] = [];
    const prisma = { loja: { findMany: vi.fn().mockResolvedValue([{ id: 'l1' }, { id: 'l2' }]) } };
    await emCadaLoja(prisma, async () => {
      vistas.push(lojaAtual());
    });
    expect(vistas).toEqual(['l1', 'l2']);
    expect(prisma.loja.findMany.mock.calls[0][0]).toMatchObject({ where: { ativo: true } });
  });
});
