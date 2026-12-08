import { describe, expect, it, vi } from 'vitest';
import { criarPrismaMock } from '../test-utils/prisma-mock';
import { comContextoLoja, lojaAtual } from '../common/loja-contexto';
import { PorLojaService } from './por-loja.service';

function montar() {
  const prisma = criarPrismaMock();
  prisma.loja.findMany.mockResolvedValue([
    { id: 'l1', nome: 'Loja 1' },
    { id: 'l2', nome: 'Loja 2' },
  ]);
  const vistas: (string | null)[] = [];
  // Cada loja devolve números diferentes, lidos da loja que está no contexto
  const valor = () => (lojaAtual() === 'l1' ? 100 : 50.5);
  const contas = {
    resumo: vi.fn(async () => {
      vistas.push(lojaAtual());
      return {
        inicio: '2026-12-01',
        fim: '2026-12-08',
        aReceber: { valor: valor() },
        receberVencido: { valor: 10 },
        aPagar: { valor: 20 },
        entradas: valor(),
        saidas: 5,
        saldo: valor() - 5,
      };
    }),
  };
  const relatorios = {
    dashboard: vi.fn(async () => ({
      totalVendas: valor() * 2,
      totalPedidos: 3,
      caixasVendidas: 7,
    })),
  };
  const service = new PorLojaService(prisma as any, relatorios as any, contas as any);
  return { service, prisma, contas, relatorios, vistas };
}

describe('comparativo por loja', () => {
  it('roda cada loja com ela no contexto e soma o total', async () => {
    const { service, relatorios, vistas } = montar();
    const r = await comContextoLoja({ lojaIds: ['l1', 'l2'], lojaAtual: null }, () =>
      service.resumo({}),
    );
    expect(vistas).toEqual(['l1', 'l2']);
    // Dashboard usa o mesmo período que o resumo completou
    expect(relatorios.dashboard).toHaveBeenCalledWith({
      dataInicio: '2026-12-01',
      dataFim: '2026-12-08',
    });
    expect(r.lojas.map((l) => [l.nome, l.vendas, l.aReceber])).toEqual([
      ['Loja 1', 200, 100],
      ['Loja 2', 101, 50.5],
    ]);
    expect(r.total).toMatchObject({
      vendas: 301,
      pedidos: 6,
      caixas: 14,
      aReceber: 150.5,
      saldo: 140.5,
    });
  });

  it('só as lojas da requisição; sem loja, recusa', async () => {
    const { service, prisma } = montar();
    await comContextoLoja({ lojaIds: ['l2'], lojaAtual: 'l2' }, () => service.resumo({}));
    expect(prisma.loja.findMany.mock.calls[0][0].where).toEqual({ id: { in: ['l2'] } });
    await expect(service.resumo({})).rejects.toThrow('Sem loja');
  });
});
