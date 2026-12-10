import { beforeEach, describe, expect, it } from 'vitest';
import { criarPrismaMock, type PrismaMock } from '../test-utils/prisma-mock';
import { baseComissao, statusComissao, valorComissao } from './comissoes.calc';
import { ComissoesService } from './comissoes.service';

describe('regras da comissão', () => {
  it('valor sobre o total final e status independentes do pagamento do cliente', () => {
    expect(valorComissao(1234.56, 3)).toBe(37.04);
    expect(baseComissao({ totalFinal: 110.5, valorFrete: 10.2 })).toBe(100.3);
    expect(baseComissao({ totalFinal: 5, valorFrete: 8 })).toBe(0);
    expect(baseComissao({ totalFinal: 50 })).toBe(50);
    expect(statusComissao('AGUARDANDO_APROVACAO', false)).toBe('AGUARDANDO_APROVACAO');
    expect(statusComissao('APROVADO', false)).toBe('PENDENTE');
    expect(statusComissao('ENTREGUE', false)).toBe('PENDENTE');
    expect(statusComissao('CANCELADO', false)).toBe('CANCELADA');
    expect(statusComissao('REJEITADO', false)).toBe('CANCELADA');
    expect(statusComissao('ENTREGUE', true, 30, 30)).toBe('PAGA');
    // Paga e depois cancelado ou com valor alterado: sinaliza ajuste, sem apagar nada
    expect(statusComissao('CANCELADO', true, 30, 30)).toBe('AJUSTE_NECESSARIO');
    expect(statusComissao('ENTREGUE', true, 30, 25)).toBe('AJUSTE_NECESSARIO');
  });
});

const ADM = { id: 'adm', papel: 'ADMINISTRADOR' } as any;
const FINANCEIRO = { id: 'fin', papel: 'ADMINISTRATIVO' } as any;

describe('ComissoesService', () => {
  let prisma: PrismaMock;
  let service: ComissoesService;

  const comissao = (extra: object = {}) => ({
    id: 'k1',
    pedidoId: 'p1',
    representanteId: 'r1',
    percentual: 5,
    pagamentoId: null,
    representante: { id: 'r1', nome: 'Hugo' },
    pedido: {
      id: 'p1',
      numero: 10,
      data: new Date('2026-12-01T15:00:00Z'),
      status: 'APROVADO',
      // R$ 210 com R$ 10 de entrega: a comissão é sobre os R$ 200 dos produtos
      totalFinal: 210,
      valorFrete: 10,
      statusPagamento: 'PAGO',
      cliente: { razaoSocialOuNome: 'Mercado', nomeFantasia: null },
    },
    pagamento: null,
    ...extra,
  });

  beforeEach(() => {
    prisma = criarPrismaMock();
    service = new ComissoesService(prisma as any);
    prisma.pedido.findUnique.mockResolvedValue({ id: 'p1' });
    prisma.logAuditoria.findMany.mockResolvedValue([]);
  });

  it('lista com status, valor e totais (aguardando fora do total a pagar)', async () => {
    prisma.comissaoPedido.findMany.mockResolvedValue([
      comissao(),
      comissao({ id: 'k2', pedido: { ...comissao().pedido, status: 'AGUARDANDO_APROVACAO' } }),
      comissao({
        id: 'k3',
        pagamentoId: 'pg',
        pagamento: {
          id: 'pg',
          data: new Date(),
          formaPagamento: 'PIX',
          itens: [{ comissaoId: 'k3', valor: 10 }],
        },
      }),
    ]);
    const r = await service.listar({ inicio: '2026-12-01', fim: '2026-12-31', status: 'PAGA' });
    expect(r.itens.map((i) => i.id)).toEqual(['k3']);
    // Pedido pago pelo cliente e comissão pendente: status separados
    expect(r.resumo).toEqual({
      geradas: { valor: 20, quantidade: 2 },
      pagas: { valor: 10, quantidade: 1 },
      pendentes: { valor: 10, quantidade: 1 },
      aguardandoAprovacao: { valor: 10, quantidade: 1 },
      ajustes: { valor: 0, quantidade: 0 },
    });
    const where = prisma.comissaoPedido.findMany.mock.calls[0][0].where;
    expect(where.pedido.data.gte.toISOString()).toBe('2026-12-01T03:00:00.000Z');
  });

  it('vincula, altera com histórico e não mexe em comissão paga', async () => {
    prisma.comissaoPedido.findUnique.mockResolvedValue(null);
    prisma.usuario.findFirst.mockResolvedValue({ nome: 'Hugo' });
    await service.definir('p1', { representanteId: 'r1', percentual: 4 }, ADM);
    expect(prisma.logAuditoria.create.mock.calls[0][0].data).toMatchObject({
      acao: 'VINCULAR_COMISSAO',
      entidadeId: 'p1',
      detalhes: { antes: null, depois: { representante: 'Hugo', percentual: 4 } },
    });

    prisma.comissaoPedido.findUnique.mockResolvedValue({
      ...comissao(),
      percentual: 4,
      representante: { nome: 'Hugo' },
    });
    await service.definir('p1', { representanteId: 'r1', percentual: 5 }, ADM);
    // O financeiro também edita depois do lançamento
    await service.definir('p1', { representanteId: 'r1', percentual: 6 }, FINANCEIRO);
    expect(prisma.logAuditoria.create.mock.calls[1][0].data).toMatchObject({
      acao: 'ALTERAR_COMISSAO',
      detalhes: { antes: { percentual: 4 }, depois: { percentual: 5 } },
    });
    expect(prisma.logAuditoria.create.mock.calls[2][0].data.usuarioId).toBe('fin');
    await service.definir('p1', { representanteId: null }, ADM);
    expect(prisma.comissaoPedido.delete).toHaveBeenCalled();

    // Fora do cadastro de representantes (ou revendedor comum): não vincula
    prisma.usuario.findFirst.mockResolvedValue(null);
    await expect(
      service.definir('p1', { representanteId: 'adm', percentual: 3 }, ADM),
    ).rejects.toThrow('Representante inválido');

    prisma.comissaoPedido.findUnique.mockResolvedValue({ ...comissao(), pagamentoId: 'pg' });
    await expect(
      service.definir('p1', { representanteId: 'r1', percentual: 3 }, ADM),
    ).rejects.toThrow('Estorne o pagamento');
  });

  it('comissão em valor fixo: vale o valor em reais, não o percentual', async () => {
    prisma.comissaoPedido.findUnique.mockResolvedValue(null);
    prisma.usuario.findFirst.mockResolvedValue({ nome: 'Hugo' });
    await service.definir('p1', { representanteId: 'r1', valorFixo: 25 }, ADM);
    expect(prisma.comissaoPedido.upsert.mock.calls[0][0].create).toMatchObject({
      percentual: 0,
      valorFixo: 25,
    });
    expect(prisma.logAuditoria.create.mock.calls[0][0].data.detalhes.depois).toEqual({
      representante: 'Hugo',
      percentual: 0,
      valorFixo: 25,
    });

    prisma.comissaoPedido.findMany.mockResolvedValue([comissao({ percentual: 0, valorFixo: 25 })]);
    const { itens } = await service.listar();
    expect(itens[0]).toMatchObject({ valor: 25, valorAtual: 25, valorFixo: 25 });
  });

  it('paga várias comissões de uma vez e bloqueia pagamento duplicado', async () => {
    prisma.comissaoPedido.findMany.mockResolvedValue([comissao()]);
    prisma.comissaoPagamento.create.mockResolvedValue({ id: 'pg' });
    prisma.comissaoPedido.updateMany.mockResolvedValue({ count: 1 });
    const dto = { representanteId: 'r1', comissaoIds: ['k1'], formaPagamento: 'PIX' } as any;
    await service.pagar(dto, 'adm');
    expect(prisma.comissaoPagamento.create.mock.calls[0][0].data).toMatchObject({
      valorTotal: 10,
      itens: { create: [{ comissaoId: 'k1', pedidoNumero: 10, valor: 10 }] },
    });
    expect(prisma.comissaoPedido.updateMany.mock.calls[0][0].where).toEqual({
      id: { in: ['k1'] },
      pagamentoId: null,
    });

    // Outro clique pagou antes: nada é gravado
    prisma.comissaoPedido.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.pagar(dto, 'adm')).rejects.toThrow('acabou de ser paga');

    prisma.comissaoPedido.findMany.mockResolvedValue([comissao({ pagamentoId: 'pg' })]);
    await expect(service.pagar(dto, 'adm')).rejects.toThrow('já foi paga');
    prisma.comissaoPedido.findMany.mockResolvedValue([comissao({ representanteId: 'r2' })]);
    await expect(service.pagar(dto, 'adm')).rejects.toThrow('mesmo representante');
    prisma.comissaoPedido.findMany.mockResolvedValue([
      comissao({ pedido: { ...comissao().pedido, status: 'AGUARDANDO_APROVACAO' } }),
    ]);
    await expect(service.pagar(dto, 'adm')).rejects.toThrow('aguarda aprovação');
    prisma.comissaoPedido.findMany.mockResolvedValue([
      comissao({ pedido: { ...comissao().pedido, status: 'CANCELADO' } }),
    ]);
    await expect(service.pagar(dto, 'adm')).rejects.toThrow('cancelado ou rejeitado');
    prisma.comissaoPedido.findMany.mockResolvedValue([]);
    await expect(service.pagar(dto, 'adm')).rejects.toThrow('não encontrada');
  });

  it('estorno devolve as comissões para pendente e mantém o pagamento', async () => {
    prisma.comissaoPagamento.findUnique.mockResolvedValue({
      id: 'pg',
      estornadoEm: null,
      comissoes: [{ pedidoId: 'p1' }],
    });
    await service.estornar('pg', ' lançado errado ', 'adm');
    expect(prisma.comissaoPagamento.update.mock.calls[0][0].data).toMatchObject({
      estornadoPorId: 'adm',
      motivoEstorno: 'lançado errado',
    });
    expect(prisma.comissaoPedido.updateMany).toHaveBeenCalledWith({
      where: { pagamentoId: 'pg' },
      data: { pagamentoId: null },
    });
    prisma.comissaoPagamento.findUnique.mockResolvedValue({ id: 'pg', estornadoEm: new Date() });
    await expect(service.estornar('pg', 'x', 'adm')).rejects.toThrow('já foi estornado');
    prisma.comissaoPagamento.findUnique.mockResolvedValue(null);
    await expect(service.estornar('pg', 'x', 'adm')).rejects.toThrow('não encontrado');
  });

  it('cancelada fica fora; detalhe do pedido e histórico recente', async () => {
    prisma.comissaoPedido.findMany.mockResolvedValue([
      comissao({ pedido: { ...comissao().pedido, status: 'CANCELADO' } }),
    ]);
    expect((await service.listar()).itens).toEqual([]);
    prisma.comissaoPedido.findUnique.mockResolvedValue(comissao());
    const d = await service.doPedido('p1');
    expect(d.comissao).toMatchObject({ status: 'PENDENTE', valor: 10, pedidoNumero: 10 });
    prisma.logAuditoria.findMany.mockResolvedValue([
      { id: 'l', acao: 'ALTERAR_COMISSAO', data: new Date(), entidadeId: 'p1', usuario: null },
    ]);
    prisma.pedido.findMany.mockResolvedValue([{ id: 'p1', numero: 10 }]);
    const [h] = await service.historicoRecente();
    expect(h).toMatchObject({ pedidoNumero: 10, usuario: null });
  });

  it('pagamentos com nomes de quem registrou e estornou; representantes', async () => {
    prisma.comissaoPagamento.findMany.mockResolvedValue([
      {
        id: 'pg',
        valorTotal: 10,
        registradoPorId: 'adm',
        estornadoPorId: null,
        itens: [{ valorVenda: 200, percentual: 5, valor: 10 }],
      },
    ]);
    prisma.usuario.findMany.mockResolvedValue([{ id: 'adm', nome: 'Ana' }]);
    const [p] = await service.pagamentos('r1');
    expect(p).toMatchObject({ registradoPor: 'Ana', estornadoPor: null, valorTotal: 10 });
    await service.representantes();
    const where = prisma.usuario.findMany.mock.calls[1][0].where;
    expect(where.representante).toBe(true);
    expect(where.OR).toContainEqual({ papel: 'REVENDEDOR', tambemMotorista: true });
  });
});
