import { beforeEach, describe, expect, it } from 'vitest';
import { criarPrismaMock, type PrismaMock } from '../test-utils/prisma-mock';
import { ContasPagarService, situacaoParcela, valorCompra } from './contas-pagar.service';

describe('regras de contas a pagar', () => {
  it('situação da parcela pelo dia de Brasília e valor da compra de estoque', () => {
    const venc = new Date('2026-12-01T15:00:00Z');
    expect(situacaoParcela({ pagoEm: null, vencimento: venc }, '2026-12-02')).toBe('VENCIDA');
    expect(situacaoParcela({ pagoEm: null, vencimento: venc }, '2026-12-01')).toBe('A_VENCER');
    expect(situacaoParcela({ pagoEm: venc, vencimento: venc }, '2026-12-09')).toBe('PAGA');
    expect(
      valorCompra({
        valorFrete: 10,
        valorComissao: 5.5,
        itens: [{ valorProdutoInformado: 100 }, { valorProdutoInformado: 50.25 }],
      }),
    ).toBe(165.75);
  });
});

describe('ContasPagarService', () => {
  let prisma: PrismaMock;
  let service: ContasPagarService;
  const storage = { salvarDataUrl: async () => '/uploads/comprovantes/x.jpg' };

  beforeEach(() => {
    prisma = criarPrismaMock();
    service = new ContasPagarService(prisma as any, storage as any);
  });

  it('gasto já pago cria as parcelas quitadas e registra no histórico', async () => {
    prisma.categoriaDespesa.findUnique.mockResolvedValue({ id: 'cat' });
    prisma.despesa.create.mockResolvedValue({ id: 'd1', descricao: 'Diesel' });
    await service.criarDespesa(
      {
        descricao: ' Diesel ',
        categoriaId: 'cat',
        parcelas: [{ valor: 300, vencimento: '2026-12-01' }],
        pagamento: {
          data: '2026-12-01',
          formaPagamento: 'PIX',
          comprovante: 'data:image/png;base64,AA',
        },
      } as any,
      'u1',
    );
    const data = prisma.despesa.create.mock.calls[0][0].data;
    expect(data.descricao).toBe('Diesel');
    expect(data.parcelas.create[0]).toMatchObject({
      numero: 1,
      valor: 300,
      formaPagamento: 'PIX',
      comprovanteUrl: '/uploads/comprovantes/x.jpg',
      pagoPorId: 'u1',
    });
    expect(data.parcelas.create[0].pagoEm).toBeInstanceOf(Date);
    expect(prisma.logAuditoria.create.mock.calls[0][0].data.acao).toBe('LANCAR_GASTO');
  });

  it('não paga a mesma parcela duas vezes', async () => {
    prisma.parcelaDespesa.findUnique.mockResolvedValue({ id: 'p', pagoEm: null, valor: 10 });
    prisma.parcelaDespesa.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.pagarParcela('p', { formaPagamento: 'PIX' } as any, 'u1')).rejects.toThrow(
      'já foi paga',
    );
    expect(prisma.logAuditoria.create).not.toHaveBeenCalled();
  });

  it('não exclui conta com parcela paga', async () => {
    prisma.despesa.findUnique.mockResolvedValue({
      id: 'd',
      parcelas: [{ pagoEm: new Date(), valor: 10 }],
    });
    await expect(service.excluirDespesa('d', 'u1')).rejects.toThrow('Estorne');
    expect(prisma.despesa.delete).not.toHaveBeenCalled();
  });

  it('fluxo de caixa junta cada fonte uma vez, sem comissão estornada, com saldo inicial', async () => {
    const dia = new Date('2026-12-01T15:00:00Z');
    // 1ª chamada de cada consulta = antes do período (saldo inicial); 2ª = o período
    const antesEDepois = (mock: any, antes: unknown[], periodo: unknown[]) =>
      mock.mockResolvedValueOnce(antes).mockResolvedValueOnce(periodo);
    antesEDepois(
      prisma.pagamentoPedido.findMany,
      [
        {
          id: 'r0',
          data: new Date('2026-11-20T15:00:00Z'),
          valor: 100,
          formaPagamento: 'PIX',
          pedido: { numero: 6, cliente: { razaoSocialOuNome: 'Mercado', nomeFantasia: null } },
        },
      ],
      [
        {
          id: 'r1',
          data: dia,
          valor: 1000,
          formaPagamento: 'PIX',
          pedido: { numero: 7, cliente: { razaoSocialOuNome: 'Mercado', nomeFantasia: null } },
        },
      ],
    );
    antesEDepois(prisma.investimento.findMany, [], []);
    antesEDepois(
      prisma.parcelaDespesa.findMany,
      [],
      [
        {
          id: 'p1',
          numero: 1,
          valor: 200,
          pagoEm: dia,
          formaPagamento: 'DINHEIRO',
          despesa: {
            descricao: 'Aluguel',
            categoria: { nome: 'Aluguel' },
            _count: { parcelas: 1 },
          },
        },
      ],
    );
    antesEDepois(
      prisma.comissaoPagamento.findMany,
      [],
      [
        {
          id: 'c1',
          data: dia,
          valorTotal: 50,
          formaPagamento: 'PIX',
          representante: { nome: 'Hugo' },
        },
      ],
    );
    antesEDepois(
      prisma.compraEstoque.findMany,
      [],
      [
        {
          id: 'e1',
          dataPagamento: dia,
          fornecedor: 'Ceasa',
          valorFrete: 0,
          valorComissao: 0,
          itens: [{ valorProdutoInformado: 300 }],
        },
      ],
    );
    antesEDepois(prisma.devolucaoInvestimento.findMany, [], []);
    const logs = [
      {
        id: 'l1',
        detalhes: {
          pedidoNumero: 7,
          reembolso: { tipo: 'DINHEIRO', valor: 20, data: dia.toISOString() },
        },
      },
      { id: 'l2', detalhes: { reembolso: { tipo: 'CAIXAS', data: dia.toISOString() } } },
    ];
    // O reembolso é filtrado pela data dele: o de 01/12 não entra no saldo inicial
    antesEDepois(prisma.logAuditoria.findMany, logs, logs);
    antesEDepois(prisma.transferenciaBancaria.findMany, [], []);
    prisma.contaBancaria.findMany.mockResolvedValue([]);
    prisma.conciliacao.findMany.mockResolvedValue([
      { fonte: 'PAGAMENTO_PEDIDO', registroId: 'r1' },
    ]);

    const r = await service.fluxoCaixa({ inicio: '2026-12-01', fim: '2026-12-02' });

    expect(prisma.comissaoPagamento.findMany.mock.calls[1][0].where.estornadoEm).toBeNull();
    expect(r.saldoInicial).toBe(100);
    expect(r.entradas).toBe(1000);
    expect(r.saidas).toBe(570);
    expect(r.saldo).toBe(430);
    expect(r.saldoFinal).toBe(530);
    expect(r.movimentos).toHaveLength(5);
    // Mais recente primeiro; o saldo de cada linha parte do saldo inicial
    expect(r.movimentos.at(-1)).toMatchObject({
      tipo: 'ENTRADA',
      valor: 1000,
      saldo: 1100,
      conciliado: true,
      foraDoSaldo: false,
    });
    expect(r.movimentos[0].conciliado).toBe(false);
    // Reembolso não é operacional; compra de estoque é
    expect(r.movimentos.find((m) => m.fonte === 'REEMBOLSO')!.operacional).toBe(false);
    expect(r.movimentos.find((m) => m.fonte === 'COMPRA_ESTOQUE')!.operacional).toBe(true);
    expect(r.movimentos[0].saldo).toBe(530);
    expect(r.porDia).toEqual([{ dia: '2026-12-01', entradas: 1000, saidas: 570 }]);
  });

  describe('contas bancárias', () => {
    const dia = (d: string) => new Date(`${d}T15:00:00Z`);
    const CORA = {
      id: 'cora',
      nome: 'Cora',
      banco: 'Cora',
      ativo: true,
      saldoInicial: 1000,
      dataSaldoInicial: new Date('2026-12-01T03:00:00Z'),
    };
    const SICOOB = { ...CORA, id: 'sicoob', nome: 'Sicoob', saldoInicial: 0 };
    const recebimento = (
      id: string,
      data: Date,
      valor: number,
      contaBancariaId: string | null,
    ) => ({
      id,
      data,
      valor,
      formaPagamento: 'PIX',
      contaBancariaId,
      pedido: { numero: 1, cliente: { razaoSocialOuNome: 'M', nomeFantasia: null } },
    });
    const transferencia = {
      id: 't1',
      data: dia('2026-12-03'),
      valor: 300,
      origemId: 'cora',
      destinoId: 'sicoob',
      origem: { nome: 'Cora' },
      destino: { nome: 'Sicoob' },
    };

    beforeEach(() => {
      prisma.contaBancaria.findMany.mockResolvedValue([CORA, SICOOB]);
      prisma.conciliacao.findMany.mockResolvedValue([]);
      for (const m of [
        'investimento',
        'parcelaDespesa',
        'comissaoPagamento',
        'compraEstoque',
        'devolucaoInvestimento',
        'logAuditoria',
      ]) {
        prisma[m].findMany.mockResolvedValue([]);
      }
    });

    it('saldo por conta parte da abertura; o de antes da referência não soma de novo', async () => {
      prisma.pagamentoPedido.findMany.mockResolvedValue([
        // Antes da data de referência: já está no saldo de abertura
        recebimento('r0', dia('2026-11-28'), 500, 'cora'),
        recebimento('r1', dia('2026-12-02'), 200, 'cora'),
        // Sem conta e antes da referência mais antiga: fora; depois: entra no consolidado
        recebimento('r2', dia('2026-11-20'), 70, null),
        recebimento('r3', dia('2026-12-02'), 30, null),
      ]);
      prisma.transferenciaBancaria.findMany.mockResolvedValue([transferencia]);
      const r = await service.saldosContas();
      expect(r.contas.map((c) => [c.nome, c.saldo])).toEqual([
        ['Cora', 900],
        ['Sicoob', 300],
      ]);
      expect(r.semConta).toBe(30);
      // A transferência só troca de conta: o consolidado não muda
      expect(r.consolidado).toBe(1230);
    });

    it('fluxo de uma conta: abertura, transferência e movimento de antes da referência visível', async () => {
      prisma.pagamentoPedido.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([
          recebimento('r0', dia('2026-11-28'), 500, 'cora'),
          recebimento('r1', dia('2026-12-02'), 200, 'cora'),
          recebimento('r9', dia('2026-12-02'), 999, 'sicoob'),
        ]);
      prisma.transferenciaBancaria.findMany
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([transferencia]);
      const r = await service.fluxoCaixa({
        inicio: '2026-11-25',
        fim: '2026-12-05',
        contaBancariaId: 'cora',
      });
      expect(r.conta).toEqual({ id: 'cora', nome: 'Cora' });
      expect(r.saldoInicial).toBe(1000);
      expect(r.entradas).toBe(200);
      expect(r.saidas).toBe(300);
      expect(r.saldoFinal).toBe(900);
      expect(r.movimentos.map((m) => [m.id, m.foraDoSaldo, m.saldo])).toEqual([
        ['t1:saida', false, 900],
        ['r1', false, 1200],
        ['r0', true, 1000],
      ]);
      await expect(service.fluxoCaixa({ contaBancariaId: 'x' })).rejects.toThrow(
        'Conta bancária não encontrada',
      );
    });

    it('transferência entre contas próprias, estorno com motivo e conciliação', async () => {
      await expect(
        service.transferir({ origemId: 'cora', destinoId: 'cora', valor: 10 } as any, 'u1'),
      ).rejects.toThrow('contas diferentes');
      prisma.contaBancaria.count.mockResolvedValue(1);
      await expect(
        service.transferir({ origemId: 'cora', destinoId: 'x', valor: 10 } as any, 'u1'),
      ).rejects.toThrow('não encontrada');
      prisma.contaBancaria.count.mockResolvedValue(2);
      prisma.transferenciaBancaria.create.mockResolvedValue({ id: 't1' });
      await service.transferir(
        { origemId: 'cora', destinoId: 'sicoob', valor: 300, descricao: ' ' } as any,
        'u1',
      );
      expect(prisma.transferenciaBancaria.create.mock.calls[0][0].data).toMatchObject({
        valor: 300,
        descricao: null,
        registradoPorId: 'u1',
      });

      prisma.transferenciaBancaria.updateMany.mockResolvedValueOnce({ count: 1 });
      await service.estornarTransferencia('t1', ' errada ', 'u1');
      expect(prisma.transferenciaBancaria.updateMany.mock.calls[0][0]).toMatchObject({
        where: { id: 't1', estornadoEm: null },
        data: { estornadoPorId: 'u1', motivoEstorno: 'errada' },
      });
      prisma.transferenciaBancaria.updateMany.mockResolvedValueOnce({ count: 0 });
      await expect(service.estornarTransferencia('t1', 'x', 'u1')).rejects.toThrow('já estornada');

      await service.conciliar('PARCELA', 'p1', true, 'u1');
      expect(prisma.conciliacao.upsert).toHaveBeenCalled();
      await service.conciliar('PARCELA', 'p1', false, 'u1');
      expect(prisma.conciliacao.deleteMany.mock.calls[0][0].where).toEqual({
        fonte: 'PARCELA',
        registroId: 'p1',
      });
    });

    it('cadastro de conta: nome repetido e data de referência no início do dia', async () => {
      prisma.contaBancaria.findFirst.mockResolvedValueOnce({ id: 'outra' });
      const dto = { nome: ' Cora ', saldoInicial: 50, dataSaldoInicial: '2026-12-01' };
      await expect(service.salvarConta(dto as any, 'u1')).rejects.toThrow('Já existe');
      prisma.contaBancaria.findFirst.mockResolvedValue(null);
      prisma.contaBancaria.create.mockResolvedValue({ id: 'c1' });
      await service.salvarConta(dto as any, 'u1');
      expect(prisma.contaBancaria.create.mock.calls[0][0].data).toMatchObject({
        nome: 'Cora',
        banco: null,
        dataSaldoInicial: new Date('2026-12-01T03:00:00Z'),
      });
      prisma.contaBancaria.update.mockResolvedValue({ id: 'c1' });
      await service.salvarConta({ ...dto, ativo: false } as any, 'u1', 'c1');
      expect(prisma.contaBancaria.update.mock.calls[0][0].data.ativo).toBe(false);
      expect(prisma.logAuditoria.create.mock.calls[1][0].data.acao).toBe('EDITAR_CONTA_BANCARIA');
    });
  });
});
