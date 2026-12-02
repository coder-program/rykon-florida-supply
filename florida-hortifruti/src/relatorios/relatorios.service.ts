import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { StatusPedido, StatusPagamento } from '@prisma/client';
import { STATUS_FORA_DAS_VENDAS, valorComDesconto } from '../common/vendas';

type RelatorioQuery = {
  dataInicio?: string;
  dataFim?: string;
  status?: string;
  statusPagamento?: string;
  vendedorId?: string;
  produtoId?: string;
  categoria?: string;
  tipoMovimento?: string;
};

@Injectable()
export class RelatoriosService {
  constructor(private prisma: PrismaService) {}

  private parseLocalDate(value: string, endOfDay = false) {
    const [y, m, d] = value.split('-').map(Number);
    if (!y || !m || !d) return new Date(value);
    return endOfDay ? new Date(y, m - 1, d, 23, 59, 59, 999) : new Date(y, m - 1, d, 0, 0, 0, 0);
  }

  private periodoWhere(dataInicio?: string, dataFim?: string) {
    const data: any = {};
    if (dataInicio) data.gte = this.parseLocalDate(dataInicio);
    if (dataFim) data.lte = this.parseLocalDate(dataFim, true);
    return Object.keys(data).length ? data : undefined;
  }

  private buildPedidoWhere(query: RelatorioQuery = {}) {
    const { dataInicio, dataFim, status, statusPagamento, vendedorId } = query;
    const data = this.periodoWhere(dataInicio, dataFim);
    const statusValue = status && status !== 'TODOS' ? status : undefined;
    const pagamentoValue =
      statusPagamento && statusPagamento !== 'TODOS' ? statusPagamento : undefined;

    return {
      ...(statusValue
        ? { status: statusValue as StatusPedido }
        : { status: { notIn: STATUS_FORA_DAS_VENDAS } }),
      // Pago parcialmente = em aberto com algum pagamento registrado
      ...(pagamentoValue === 'PAGO_PARCIAL'
        ? {
            statusPagamento: StatusPagamento.EM_ABERTO,
            pagamentos: { some: { valor: { gt: 0 } } },
          }
        : pagamentoValue
          ? { statusPagamento: pagamentoValue as StatusPagamento }
          : {}),
      ...(vendedorId ? { vendedorId } : {}),
      ...(data ? { data } : {}),
    };
  }

  // Texto para dentro de tag XML: "Frutas & Cia" quebraria o arquivo sem o escape
  private sanitizeString(value?: string | null) {
    if (!value) return undefined;
    return value
      .toString()
      .trim()
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  private csvEscape(value: unknown): string {
    const text = String(value ?? '').replace(/"/g, '""');
    return `"${text}"`;
  }

  // Relatório de Compras por Período: tudo sai das entradas de lote já lançadas
  // (CompraEstoque + itens); a data da compra é a data do lote. Uma linha por lote/produto,
  // com frete e comissão rateados como no custo da caixa.
  async compras(
    query: {
      dataInicio?: string;
      dataFim?: string;
      fornecedorId?: string;
      produtoId?: string;
      statusPagamento?: string; // PAGO | PENDENTE
    } = {},
  ) {
    const periodo = this.periodoWhere(query.dataInicio, query.dataFim);
    const status = query.statusPagamento;
    const itens = await this.prisma.itemCompraEstoque.findMany({
      where: {
        ...(query.produtoId ? { produtoId: query.produtoId } : {}),
        ...(periodo
          ? { movimentacao: { lotes: { some: { lote: { dataEntrada: periodo } } } } }
          : {}),
        compra: {
          ...(query.fornecedorId ? { fornecedorId: query.fornecedorId } : {}),
          ...(status === 'PAGO'
            ? { dataPagamento: { not: null } }
            : status === 'PENDENTE'
              ? { dataPagamento: null }
              : {}),
        },
      },
      include: {
        produto: { select: { id: true, nome: true } },
        compra: {
          select: {
            id: true,
            fornecedor: true,
            fornecedorId: true,
            data: true,
            dataPagamento: true,
          },
        },
        movimentacao: {
          select: {
            lotes: {
              take: 1,
              orderBy: { data: 'asc' },
              select: { lote: { select: { numero: true, dataEntrada: true } } },
            },
          },
        },
      },
    });

    const r2 = (n: number) => Math.round(n * 100) / 100;
    const linhas = itens
      .map((item) => {
        const lote = item.movimentacao?.lotes[0]?.lote;
        const quantidade = Number(item.quantidade);
        const mercadorias = Number(item.valorProdutoInformado);
        const comissao = Number(item.rateioComissao);
        const frete = Number(item.rateioFrete);
        return {
          id: item.id,
          compraId: item.compra.id,
          data: lote?.dataEntrada ?? item.compra.data,
          fornecedor: item.compra.fornecedor,
          lote: lote?.numero ?? null,
          produtoId: item.produto.id,
          produto: item.produto.nome,
          quantidade,
          valorUnitario: quantidade > 0 ? r2(mercadorias / quantidade) : 0,
          mercadorias: r2(mercadorias),
          comissao: r2(comissao),
          frete: r2(frete),
          custoTotal: r2(mercadorias + comissao + frete),
          pago: !!item.compra.dataPagamento,
          dataPagamento: item.compra.dataPagamento,
        };
      })
      .sort(
        (a, b) => +new Date(a.data) - +new Date(b.data) || a.fornecedor.localeCompare(b.fornecedor),
      );

    const somar = (
      lista: typeof linhas,
      campo: 'quantidade' | 'mercadorias' | 'comissao' | 'frete' | 'custoTotal',
    ) => r2(lista.reduce((acc, l) => acc + l[campo], 0));
    const totais = (lista: typeof linhas) => {
      const caixas = somar(lista, 'quantidade');
      const custoTotal = somar(lista, 'custoTotal');
      return {
        caixas,
        mercadorias: somar(lista, 'mercadorias'),
        comissoes: somar(lista, 'comissao'),
        fretes: somar(lista, 'frete'),
        custoTotal,
        custoMedioCaixa: caixas > 0 ? r2(custoTotal / caixas) : 0,
      };
    };

    const porProduto = new Map<string, typeof linhas>();
    for (const l of linhas) porProduto.set(l.produto, [...(porProduto.get(l.produto) ?? []), l]);

    return {
      resumo: {
        compras: new Set(linhas.map((l) => l.compraId)).size,
        ...totais(linhas),
        pago: r2(linhas.filter((l) => l.pago).reduce((a, l) => a + l.custoTotal, 0)),
        pendente: r2(linhas.filter((l) => !l.pago).reduce((a, l) => a + l.custoTotal, 0)),
      },
      itens: linhas,
      porTipo: [...porProduto.entries()]
        .map(([produto, lista]) => ({ produto, ...totais(lista) }))
        .sort((a, b) => b.custoTotal - a.custoTotal),
    };
  }

  async vendasPorPeriodo(query: RelatorioQuery = {}) {
    const { produtoId } = query;
    return this.prisma.pedido.findMany({
      where: {
        ...(produtoId ? { itens: { some: { produtoId } } } : {}),
        ...this.buildPedidoWhere(query),
      },
      include: {
        cliente: { select: { razaoSocialOuNome: true, nomeFantasia: true } },
        vendedor: { select: { nome: true } },
        itens: { include: { produto: { select: { nome: true, codigoInterno: true } } } },
      },
      orderBy: { data: 'desc' },
    });
  }

  async vendasPorVendedor(query: RelatorioQuery = {}) {
    const pedidos = await this.prisma.pedido.groupBy({
      by: ['vendedorId'],
      where: this.buildPedidoWhere(query),
      _sum: { totalFinal: true },
      _count: { id: true },
    });

    const vendedores = await this.prisma.usuario.findMany({
      where: { id: { in: pedidos.map((p) => p.vendedorId).filter((id): id is string => !!id) } },
      select: { id: true, nome: true },
    });

    return pedidos.map((p) => ({
      vendedor: vendedores.find((v) => v.id === p.vendedorId)?.nome ?? p.vendedorId,
      totalPedidos: p._count.id,
      totalVendido: p._sum.totalFinal ?? 0,
    }));
  }

  async vendasPorProduto(query: RelatorioQuery = {}) {
    const { produtoId } = query;
    const itens = await this.somarItensPorProduto({
      ...(produtoId ? { produtoId } : {}),
      pedido: this.buildPedidoWhere(query),
    });

    const produtos = await this.prisma.produto.findMany({
      where: { id: { in: itens.map((i) => i.produtoId) } },
      select: { id: true, nome: true, codigoInterno: true, custo: true },
    });

    return itens.map((i) => {
      const produto = produtos.find((p) => p.id === i.produtoId);
      return {
        produto: produto?.nome ?? i.produtoId,
        codigoInterno: produto?.codigoInterno,
        quantidadeVendida: i.quantidade,
        faturamento: i.faturamento,
        precoMedioVenda: i.quantidade > 0 ? i.faturamento / i.quantidade : 0,
        custoMedio: produto?.custo ?? null,
      };
    });
  }

  // Quantidade e faturamento por produto, com o desconto do pedido já rateado nos itens
  private async somarItensPorProduto(where: object) {
    const itens = await this.prisma.itemPedido.findMany({
      where,
      select: {
        produtoId: true,
        quantidade: true,
        valorTotal: true,
        pedido: { select: { subtotal: true, descontoValor: true } },
      },
    });
    const soma = new Map<string, { produtoId: string; quantidade: number; faturamento: number }>();
    for (const i of itens) {
      const s = soma.get(i.produtoId) ?? { produtoId: i.produtoId, quantidade: 0, faturamento: 0 };
      s.quantidade += Number(i.quantidade);
      s.faturamento += valorComDesconto(i.valorTotal, i.pedido);
      soma.set(i.produtoId, s);
    }
    return [...soma.values()].sort((a, b) => a.produtoId.localeCompare(b.produtoId));
  }

  async financeiro(query: RelatorioQuery = {}) {
    const base = this.buildPedidoWhere(query);

    const [pagos, emAberto, vencidos] = await Promise.all([
      this.prisma.pedido.aggregate({
        where: { ...base, statusPagamento: StatusPagamento.PAGO },
        _sum: { totalFinal: true },
        _count: { id: true },
      }),
      this.prisma.pedido.aggregate({
        where: { ...base, statusPagamento: StatusPagamento.EM_ABERTO },
        _sum: { totalFinal: true },
        _count: { id: true },
      }),
      this.prisma.pedido.aggregate({
        where: { ...base, statusPagamento: StatusPagamento.VENCIDO },
        _sum: { totalFinal: true },
        _count: { id: true },
      }),
    ]);

    return {
      pagos: { total: pagos._sum.totalFinal ?? 0, quantidade: pagos._count.id },
      emAberto: { total: emAberto._sum.totalFinal ?? 0, quantidade: emAberto._count.id },
      vencidos: { total: vencidos._sum.totalFinal ?? 0, quantidade: vencidos._count.id },
    };
  }

  async estoqueAtual(query: RelatorioQuery = {}) {
    const { categoria, produtoId, tipoMovimento } = query;
    const produtos = await this.prisma.produto.findMany({
      where: {
        ativo: true,
        ...(categoria ? { categoria: { nome: { contains: categoria, mode: 'insensitive' } } } : {}),
        ...(produtoId ? { id: produtoId } : {}),
      },
      include: { categoria: true },
      orderBy: { nome: 'asc' },
    });

    return Promise.all(
      produtos.map(async (p) => {
        const where: any = { produtoId: p.id };
        if (tipoMovimento) where.tipo = tipoMovimento;

        const resultado = await this.prisma.movimentacaoEstoque.aggregate({
          where,
          _sum: { quantidade: true },
        });

        const saldoAtual = Number(resultado._sum.quantidade ?? 0);
        const estoqueMinimo = p.estoqueMinimo ? Number(p.estoqueMinimo) : null;
        return {
          produtoId: p.id,
          codigoInterno: p.codigoInterno,
          nome: p.nome,
          categoria: p.categoria?.nome ?? null,
          saldoAtual,
          unidadeVenda: p.unidadeVenda,
          estoqueMinimo,
          abaixoMinimo: estoqueMinimo !== null && saldoAtual < estoqueMinimo,
        };
      }),
    );
  }

  async dashboard(query: RelatorioQuery = {}) {
    const base = this.buildPedidoWhere(query);
    const data = this.periodoWhere(query.dataInicio, query.dataFim);
    const devolucoesWhere: any = { acao: 'REGISTRAR_DEVOLUCAO' };
    if (data) devolucoesWhere.data = data;

    const [totalVendas, totalPedidos, pendentes, estoque, devolucoesLogs, porStatusRaw] =
      await Promise.all([
        this.prisma.pedido.aggregate({ where: base, _sum: { totalFinal: true } }),
        this.prisma.pedido.count({ where: base }),
        this.prisma.pedido.findMany({
          where: {
            ...base,
            statusPagamento: { in: [StatusPagamento.EM_ABERTO, StatusPagamento.VENCIDO] },
          },
          select: {
            totalFinal: true,
            dataVencimento: true,
            pagamentos: { select: { valor: true } },
          },
        }),
        this.estoqueAtual(query),
        this.prisma.logAuditoria.findMany({ where: devolucoesWhere, select: { detalhes: true } }),
        // Quantidade de pedidos em cada etapa do fluxo (aguardando aprovação, em separação, a caminho etc.)
        this.prisma.pedido.groupBy({
          by: ['status'],
          where: data ? { data } : undefined,
          _count: { id: true },
        }),
      ]);

    const porStatus = Object.fromEntries(
      Object.values(StatusPedido).map((status) => [status, 0]),
    ) as Record<StatusPedido, number>;
    for (const item of porStatusRaw) {
      porStatus[item.status] = item._count.id;
    }

    const devolucoes = {
      total: devolucoesLogs.length,
      pendentes: 0,
      aprovadas: 0,
      concluidas: 0,
      negadas: 0,
      totalCaixas: 0,
      valorTotal: 0,
    };

    for (const item of devolucoesLogs) {
      const detalhes = (
        item.detalhes && typeof item.detalhes === 'object'
          ? (item.detalhes as Record<string, unknown>)
          : {}
      ) as Record<string, unknown>;

      const status =
        detalhes.status === 'CONCLUIDA' ||
        detalhes.status === 'NEGADA' ||
        detalhes.status === 'APROVADA'
          ? String(detalhes.status)
          : 'PENDENTE';

      if (status === 'CONCLUIDA') devolucoes.concluidas += 1;
      else if (status === 'APROVADA') devolucoes.aprovadas += 1;
      else if (status === 'NEGADA') devolucoes.negadas += 1;
      else devolucoes.pendentes += 1;

      const quantidadeCaixas = Number(detalhes.quantidadeCaixas ?? 0);
      if (Number.isFinite(quantidadeCaixas) && quantidadeCaixas > 0) {
        devolucoes.totalCaixas += quantidadeCaixas;
      }

      const valorDevolucao = Number(detalhes.valorDevolucao ?? 0);
      if (Number.isFinite(valorDevolucao) && valorDevolucao > 0) {
        devolucoes.valorTotal += valorDevolucao;
      }
    }

    // Só o que falta receber (total menos pagamentos já registrados); vencido = data passou
    let valoresEmAberto = 0;
    let valoresVencidos = 0;
    const agora = new Date();
    for (const p of pendentes) {
      const pago = p.pagamentos.reduce((acc, pg) => acc + Number(pg.valor), 0);
      const saldo = Math.max(0, Number(p.totalFinal) - pago);
      if (p.dataVencimento && new Date(p.dataVencimento) < agora) valoresVencidos += saldo;
      else valoresEmAberto += saldo;
    }

    const caixasVendidas = await this.prisma.itemPedido.aggregate({
      where: { pedido: base },
      _sum: { quantidade: true },
    });

    return {
      totalVendas: totalVendas._sum.totalFinal ?? 0,
      totalPedidos,
      caixasVendidas: caixasVendidas._sum.quantidade ?? 0,
      valoresEmAberto: Math.round(valoresEmAberto * 100) / 100,
      valoresVencidos: Math.round(valoresVencidos * 100) / 100,
      estoque,
      devolucoes,
      porStatus,
    };
  }

  async lucroDiario(query: RelatorioQuery = {}) {
    const base = this.buildPedidoWhere(query);

    const itens = await this.somarItensPorProduto({ pedido: base });

    const produtos = await this.prisma.produto.findMany({
      where: { id: { in: itens.map((item) => item.produtoId) } },
      select: { id: true, nome: true, categoria: true, custo: true },
    });

    const porProduto = itens
      .map((item) => {
        const produto = produtos.find((p) => p.id === item.produtoId);
        const nome = produto?.nome ?? item.produtoId;
        const { quantidade, faturamento } = item;
        const custoUnitario = Number(produto?.custo ?? 0);
        const custoTotal = custoUnitario * quantidade;
        const lucro = faturamento - custoTotal;

        return {
          produtoId: item.produtoId,
          produto: nome,
          quantidade,
          faturamento,
          custoTotal,
          lucro,
          margemPercentual: faturamento > 0 ? (lucro / faturamento) * 100 : 0,
        };
      })
      .sort((a, b) => b.faturamento - a.faturamento);

    const porTipoMorango = porProduto.filter((item) => /morango/i.test(item.produto));

    const resumo = itens.reduce(
      (acc, item) => {
        const produto = produtos.find((p) => p.id === item.produtoId);
        const { quantidade, faturamento } = item;
        const custoUnitario = Number(produto?.custo ?? 0);
        const custoTotal = custoUnitario * quantidade;

        acc.totalVendido += faturamento;
        acc.custoTotal += custoTotal;
        acc.quantidadeTotal += quantidade;
        return acc;
      },
      { totalVendido: 0, custoTotal: 0, quantidadeTotal: 0 },
    );

    // Perdas das devoluções entram no resultado pela data do reembolso
    const periodo = this.periodoWhere(query.dataInicio, query.dataFim);
    const somaPerdas = await this.prisma.perdaDevolucao.aggregate({
      where: {
        ...(periodo ? { data: periodo } : {}),
        ...(query.vendedorId ? { pedido: { vendedorId: query.vendedorId } } : {}),
      },
      _sum: { valor: true },
    });
    const perdas = Number(somaPerdas._sum.valor ?? 0);
    const lucroTotal = resumo.totalVendido - resumo.custoTotal - perdas;

    return {
      periodo: {
        dataInicio: query.dataInicio,
        dataFim: query.dataFim,
      },
      geral: {
        totalVendido: resumo.totalVendido,
        custoTotal: resumo.custoTotal,
        perdas,
        lucroTotal,
        margemPercentual: resumo.totalVendido > 0 ? (lucroTotal / resumo.totalVendido) * 100 : 0,
        quantidadeTotal: resumo.quantidadeTotal,
      },
      porProduto,
      porTipoMorango,
    };
  }

  async lotesParaLucro() {
    const lotes = await this.prisma.loteProduto.findMany({
      select: {
        id: true,
        numero: true,
        dataEntrada: true,
        quantidadeInicial: true,
        quantidadeDisponivel: true,
        produtoId: true,
        valorUnitario: true,
        produto: { select: { nome: true } },
      },
      orderBy: [{ dataEntrada: 'desc' }, { criadoEm: 'desc' }],
    });
    return lotes.map((l) => ({
      id: l.id,
      numero: l.numero,
      dataEntrada: l.dataEntrada,
      produtoId: l.produtoId,
      custoUnitario: Number(l.valorUnitario),
      produto: l.produto.nome,
      quantidadeInicial: Number(l.quantidadeInicial),
      quantidadeDisponivel: Number(l.quantidadeDisponivel),
    }));
  }

  // Lucro das vendas de um lote: preço de venda de cada caixa menos o custo real do lote
  // (valor do produto + frete e comissão rateados na entrada). Desconto do pedido já sai do preço;
  // pedido cancelado, rejeitado ou aguardando aprovação não conta.
  async lucroPorLote(loteId: string) {
    const lote = await this.prisma.loteProduto.findUnique({
      where: { id: loteId },
      include: { produto: { select: { nome: true } } },
    });
    if (!lote) throw new NotFoundException('Lote não encontrado');

    const vendas = await this.prisma.itemPedidoLote.findMany({
      where: {
        loteId,
        quantidade: { gt: 0 },
        pedido: { status: { notIn: STATUS_FORA_DAS_VENDAS } },
      },
      include: {
        pedido: {
          select: {
            id: true,
            numero: true,
            data: true,
            subtotal: true,
            descontoValor: true,
            cliente: { select: { razaoSocialOuNome: true } },
          },
        },
      },
      orderBy: { pedido: { data: 'desc' } },
    });

    const custoUnitario = Number(lote.valorUnitario);
    const linhas = vendas.map((v) => {
      const quantidade = Number(v.quantidade);
      const faturamento = valorComDesconto(v.valorTotal, v.pedido);
      const custoTotal = custoUnitario * quantidade;
      return {
        pedidoId: v.pedido.id,
        numeroPedido: v.pedido.numero,
        data: v.pedido.data,
        cliente: v.pedido.cliente?.razaoSocialOuNome ?? null,
        quantidade,
        valorUnitario: Number(v.valorUnitario),
        faturamento,
        custoTotal,
        lucro: faturamento - custoTotal,
      };
    });

    const totalVendido = linhas.reduce((acc, l) => acc + l.faturamento, 0);
    const quantidadeTotal = linhas.reduce((acc, l) => acc + l.quantidade, 0);
    const custoTotal = custoUnitario * quantidadeTotal;
    const somaPerdas = await this.prisma.perdaDevolucao.aggregate({
      where: { loteId },
      _sum: { valor: true },
    });
    const perdas = Number(somaPerdas._sum.valor ?? 0);
    const lucroTotal = totalVendido - custoTotal - perdas;
    const quantidadeInicial = Number(lote.quantidadeInicial);

    return {
      lote: {
        id: lote.id,
        numero: lote.numero,
        dataEntrada: lote.dataEntrada,
        produto: lote.produto.nome,
        quantidadeInicial,
        quantidadeDisponivel: Number(lote.quantidadeDisponivel),
        custoUnitario,
        // Quanto custou o lote inteiro, para comparar com o que já voltou em vendas
        custoLote: custoUnitario * quantidadeInicial,
      },
      geral: {
        totalVendido,
        custoTotal,
        perdas,
        lucroTotal,
        margemPercentual: totalVendido > 0 ? (lucroTotal / totalVendido) * 100 : 0,
        quantidadeTotal,
        precoMedio: quantidadeTotal > 0 ? totalVendido / quantidadeTotal : 0,
      },
      vendas: linhas,
    };
  }

  async gerarCsvVendas(query: RelatorioQuery = {}): Promise<string> {
    const pedidos = await this.vendasPorPeriodo(query);
    const linhas: string[] = [
      'Número,Data,Cliente,Vendedor,Subtotal,Frete,Desconto,Total,Pagamento,StatusPagamento,NF',
    ];

    for (const p of pedidos) {
      linhas.push(
        [
          p.numero,
          new Date(p.data).toLocaleDateString('pt-BR'),
          this.csvEscape(p.cliente?.razaoSocialOuNome ?? ''),
          this.csvEscape(p.vendedor?.nome ?? ''),
          p.subtotal,
          p.valorFrete,
          p.descontoValor,
          p.totalFinal,
          p.formaPagamento,
          p.statusPagamento,
          p.necessitaNF ? 'Sim' : 'Não',
        ].join(','),
      );
    }

    return linhas.join('\n');
  }

  async gerarCsvEstoque(query: RelatorioQuery = {}): Promise<string> {
    const itens = await this.estoqueAtual(query);
    const linhas: string[] = ['Produto,Código,Categoria,Saldo Atual,Unidade'];

    for (const item of itens) {
      linhas.push(
        [
          this.csvEscape(item.nome),
          this.csvEscape(item.codigoInterno ?? ''),
          this.csvEscape(item.categoria ?? ''),
          item.saldoAtual,
          item.unidadeVenda ?? '',
        ].join(','),
      );
    }

    return linhas.join('\n');
  }

  async gerarJsonVendas(query: RelatorioQuery = {}) {
    const dados = await this.vendasPorPeriodo(query);
    return JSON.stringify(dados, null, 2);
  }

  async gerarJsonEstoque(query: RelatorioQuery = {}) {
    const dados = await this.estoqueAtual(query);
    return JSON.stringify(dados, null, 2);
  }

  async gerarXmlVendas(query: RelatorioQuery = {}) {
    const dados = await this.vendasPorPeriodo(query);
    const itens = dados
      .map(
        (p) => `
      <pedido>
        <numero>${this.sanitizeString(String(p.numero)) ?? ''}</numero>
        <data>${new Date(p.data).toISOString()}</data>
        <cliente>${this.sanitizeString(p.cliente?.razaoSocialOuNome) ?? ''}</cliente>
        <vendedor>${this.sanitizeString(p.vendedor?.nome) ?? ''}</vendedor>
        <total>${Number(p.totalFinal ?? 0)}</total>
        <statusPagamento>${this.sanitizeString(p.statusPagamento) ?? ''}</statusPagamento>
      </pedido>`,
      )
      .join('');

    return `<?xml version="1.0" encoding="UTF-8"?>
<relatorio>
  <tipo>vendas</tipo>
  <pedidos>${itens}</pedidos>
</relatorio>`;
  }

  async gerarXmlEstoque(query: RelatorioQuery = {}) {
    const dados = await this.estoqueAtual(query);
    const itens = dados
      .map(
        (item) => `
      <produto>
        <codigo>${this.sanitizeString(item.codigoInterno) ?? ''}</codigo>
        <nome>${this.sanitizeString(item.nome) ?? ''}</nome>
        <categoria>${this.sanitizeString(item.categoria) ?? ''}</categoria>
        <saldoAtual>${Number(item.saldoAtual ?? 0)}</saldoAtual>
      </produto>`,
      )
      .join('');

    return `<?xml version="1.0" encoding="UTF-8"?>
<relatorio>
  <tipo>estoque</tipo>
  <produtos>${itens}</produtos>
</relatorio>`;
  }
}
