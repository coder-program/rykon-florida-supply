import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { FormaPagamento, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { StorageService } from '../common/storage.service';
import { dataEfetiva, hojeEmBrasilia } from '../common/data-efetiva';
import { STATUS_FORA_DAS_VENDAS } from '../common/vendas';
import { ComissoesService } from '../comissoes/comissoes.service';
import {
  ContaBancariaDto,
  FONTES_ATRIBUIVEIS,
  FonteAtribuivel,
  FonteMovimento,
  TransferenciaDto,
} from './dto/conta-bancaria.dto';
import {
  CriarDespesaDto,
  DadosDespesaDto,
  EditarParcelaDto,
  EscopoExclusao,
  NomeCadastroDto,
  PagarParcelaDto,
  PossiveisDuplicadasDto,
} from './dto/despesa.dto';

type Periodo = { inicio?: string; fim?: string };
export type Cadastro = 'categoriaDespesa' | 'centroCusto';

const n = (v: Prisma.Decimal | number | null | undefined) => Number(v ?? 0);
const centavos = (v: number) => Math.round(v * 100) / 100;
const DIA = /^\d{4}-\d{2}-\d{2}$/;
// Vencimento ao meio-dia de Brasília: o dia não muda em nenhum fuso
const diaMeioDia = (dia: string) => new Date(`${dia}T12:00:00-03:00`);
const inicioDoDia = (dia: string) => new Date(`${dia}T00:00:00-03:00`);
const fimDoDia = (dia: string) => new Date(`${dia}T23:59:59.999-03:00`);

/** Dia (YYYY-MM-DD) de uma data no fuso de Brasília */
export function diaBR(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(d);
}

/** Período em dias de Brasília; sem datas = do dia 1º do mês até hoje */
export function intervalo(p: Periodo) {
  const hoje = hojeEmBrasilia();
  const inicio = p.inicio || `${hoje.slice(0, 7)}-01`;
  const fim = p.fim || hoje;
  if (!DIA.test(inicio) || !DIA.test(fim) || inicio > fim) {
    throw new BadRequestException('Período inválido');
  }
  return { inicio, fim, gte: inicioDoDia(inicio), lte: fimDoDia(fim) };
}

export type SituacaoParcela = 'PAGA' | 'VENCIDA' | 'A_VENCER';
export function situacaoParcela(
  p: { pagoEm: Date | null; vencimento: Date },
  hoje = hojeEmBrasilia(),
): SituacaoParcela {
  if (p.pagoEm) return 'PAGA';
  return diaBR(p.vencimento) < hoje ? 'VENCIDA' : 'A_VENCER';
}

const INCLUDE_PARCELA = {
  despesa: {
    include: {
      categoria: true,
      itens: { select: { valor: true, categoria: { select: { nome: true } } } },
      centroCusto: true,
      fornecedor: { select: { id: true, nome: true } },
      _count: { select: { parcelas: true } },
    },
  },
  pagoPor: { select: { nome: true } },
} satisfies Prisma.ParcelaDespesaInclude;

type ParcelaCompleta = Prisma.ParcelaDespesaGetPayload<{ include: typeof INCLUDE_PARCELA }>;

/**
 * Valor pago dividido entre as categorias dos itens da conta, na proporção de cada item
 * (o centavo que sobra vai no último). Sem itens, tudo na categoria da conta.
 */
export function ratearPorCategoria(
  valor: number,
  categoria: string,
  itens: { valor: Prisma.Decimal | number; categoria: { nome: string } }[],
) {
  const totalItens = itens.reduce((s, i) => s + n(i.valor), 0);
  if (!itens.length || totalItens <= 0) return [{ nome: categoria, valor: centavos(valor) }];
  let restante = centavos(valor);
  return itens.map((i, idx) => {
    const parte = idx === itens.length - 1 ? restante : centavos((valor * n(i.valor)) / totalItens);
    restante = centavos(restante - parte);
    return { nome: i.categoria.nome, valor: parte };
  });
}

const categoriasDaParcela = (p: ParcelaCompleta) =>
  ratearPorCategoria(n(p.valor), p.despesa.categoria.nome, p.despesa.itens);

function linhaParcela(p: ParcelaCompleta, hoje: string) {
  const d = p.despesa;
  return {
    id: p.id,
    despesaId: d.id,
    descricao: d.descricao,
    numero: p.numero,
    totalParcelas: d._count.parcelas,
    valor: n(p.valor),
    vencimento: p.vencimento,
    pagoEm: p.pagoEm,
    formaPagamento: p.formaPagamento,
    comprovanteUrl: p.comprovanteUrl,
    pagoPor: p.pagoPor?.nome ?? null,
    situacao: situacaoParcela(p, hoje),
    categoria: { id: d.categoria.id, nome: d.categoria.nome },
    centroCusto: d.centroCusto ? { id: d.centroCusto.id, nome: d.centroCusto.nome } : null,
    fornecedor: d.fornecedor,
    responsavel: d.responsavel,
    observacao: d.observacao,
  };
}

/** Valor da compra de estoque: mercadorias + frete + comissão */
export function valorCompra(c: {
  valorFrete: Prisma.Decimal | number;
  valorComissao: Prisma.Decimal | number;
  itens: { valorProdutoInformado: Prisma.Decimal | number }[];
}) {
  return centavos(
    c.itens.reduce((s, i) => s + n(i.valorProdutoInformado), 0) +
      n(c.valorFrete) +
      n(c.valorComissao),
  );
}

export type Movimento = {
  id: string;
  // De qual tabela veio (chave da conciliação junto com o id)
  fonte: FonteMovimento;
  data: Date;
  tipo: 'ENTRADA' | 'SAIDA';
  origem: string;
  categoria: string;
  descricao: string;
  valor: number;
  formaPagamento: string | null;
  contaBancariaId: string | null;
  // Aportes, devoluções de aporte, reembolsos e transferências não são receita de vendas
  // nem entram no resultado operacional
  operacional: boolean;
  // Conta detalhada por categoria (fatura do cartão): o valor dividido entre elas
  categorias?: { nome: string; valor: number }[];
};

const sinal = (m: Movimento) => (m.tipo === 'ENTRADA' ? m.valor : -m.valor);

const pedidoNumero = (numero: number) => `#${String(numero).padStart(6, '0')}`;

// Contas a pagar, gastos operacionais, fluxo de caixa e resumo. O fluxo junta as fontes que já
// existem (recebimentos de pedidos, compras de estoque pagas, comissões pagas, aportes e
// reembolsos) com as parcelas pagas: cada movimento é lido de um só lugar, nada é lançado duas vezes.
@Injectable()
export class ContasPagarService {
  constructor(
    private prisma: PrismaService,
    private storage: StorageService,
  ) {}

  // ---------- Categorias e centros de custo ----------

  private repo(tipo: Cadastro) {
    // As duas tabelas têm a mesma forma (nome, ativo)
    return this.prisma[tipo] as unknown as Prisma.CategoriaDespesaDelegate;
  }

  listarCadastro(tipo: Cadastro) {
    return this.repo(tipo).findMany({ orderBy: [{ ativo: 'desc' }, { nome: 'asc' }] });
  }

  async salvarCadastro(tipo: Cadastro, dto: NomeCadastroDto, id?: string) {
    const nome = dto.nome.trim();
    const repo = this.repo(tipo);
    const igual = await repo.findFirst({ where: { nome: { equals: nome, mode: 'insensitive' } } });
    if (igual && igual.id !== id) throw new ConflictException(`Já existe "${igual.nome}"`);
    if (!id) return repo.create({ data: { nome } });
    const atual = await repo.findUnique({ where: { id } });
    if (!atual) throw new NotFoundException('Cadastro não encontrado');
    return repo.update({ where: { id }, data: { nome, ativo: dto.ativo ?? atual.ativo } });
  }

  // ---------- Contas a pagar ----------

  async contasAPagar(f: {
    situacao?: string;
    categoriaId?: string;
    fornecedorId?: string;
    inicio?: string;
    fim?: string;
  }) {
    const hoje = hojeEmBrasilia();
    const despesa: Prisma.DespesaWhereInput = {
      ...(f.categoriaId ? { categoriaId: f.categoriaId } : {}),
      ...(f.fornecedorId ? { fornecedorId: f.fornecedorId } : {}),
    };
    const periodo = f.inicio || f.fim ? intervalo(f) : null;
    const em7dias = fimDoDia(diaBR(new Date(Date.now() + 7 * 864e5)));

    const [doPeriodo, vencidas, proximas, compras] = await Promise.all([
      this.prisma.parcelaDespesa.findMany({
        where: {
          despesa,
          ...(periodo ? { vencimento: { gte: periodo.gte, lte: periodo.lte } } : {}),
        },
        include: INCLUDE_PARCELA,
        orderBy: [{ vencimento: 'asc' }, { numero: 'asc' }],
      }),
      // Vencidas de qualquer data: conta atrasada de outro mês não some do card
      this.prisma.parcelaDespesa.findMany({
        where: { despesa, pagoEm: null, vencimento: { lt: inicioDoDia(hoje) } },
        select: { valor: true },
      }),
      this.prisma.parcelaDespesa.findMany({
        where: { despesa, pagoEm: null, vencimento: { gte: inicioDoDia(hoje), lte: em7dias } },
        select: { valor: true },
      }),
      // Compras de estoque ainda não pagas ao fornecedor: o pagamento continua na tela de
      // Estoque, mas o financeiro as vê junto das demais contas
      this.prisma.compraEstoque.findMany({
        where: {
          dataPagamento: null,
          ...(f.fornecedorId ? { fornecedorId: f.fornecedorId } : {}),
        },
        include: { itens: { select: { valorProdutoInformado: true } } },
        orderBy: { data: 'asc' },
      }),
    ]);
    const linhas = doPeriodo.map((p) => linhaParcela(p, hoje));
    const total = (lista: { valor: Prisma.Decimal | number }[]) => ({
      valor: centavos(lista.reduce((s, p) => s + n(p.valor), 0)),
      quantidade: lista.length,
    });
    const comprasAbertas = compras.map((c) => ({
      id: c.id,
      fornecedor: c.fornecedor,
      data: c.data,
      valor: valorCompra(c),
    }));
    return {
      parcelas: f.situacao ? linhas.filter((l) => l.situacao === f.situacao) : linhas,
      // Filtro de categoria ou "pagas" não se aplica às compras de estoque
      comprasEstoque: f.categoriaId || f.situacao === 'PAGA' ? [] : comprasAbertas,
      resumo: {
        total: total(linhas),
        pago: total(linhas.filter((l) => l.situacao === 'PAGA')),
        pendente: total(linhas.filter((l) => l.situacao === 'A_VENCER')),
        vencido: total(vencidas),
        proximos7dias: total(proximas),
        comprasEstoque: total(comprasAbertas),
      },
    };
  }

  /** Contas em aberto que vencem hoje ou amanhã: lembrete no topo do sistema do financeiro */
  async lembretesVencimento() {
    const hoje = hojeEmBrasilia();
    const amanha = diaBR(new Date(diaMeioDia(hoje).getTime() + 864e5));
    const parcelas = await this.prisma.parcelaDespesa.findMany({
      where: { pagoEm: null, vencimento: { gte: inicioDoDia(hoje), lte: fimDoDia(amanha) } },
      include: INCLUDE_PARCELA,
      orderBy: [{ vencimento: 'asc' }, { numero: 'asc' }],
    });
    return parcelas.map((p) => ({
      ...linhaParcela(p, hoje),
      venceHoje: diaBR(p.vencimento) === hoje,
    }));
  }

  async despesa(id: string) {
    const d = await this.prisma.despesa.findUnique({
      where: { id },
      include: {
        categoria: true,
        centroCusto: true,
        fornecedor: { select: { id: true, nome: true } },
        registradoPor: { select: { nome: true } },
        parcelas: { orderBy: { numero: 'asc' }, include: { pagoPor: { select: { nome: true } } } },
        itens: { include: { categoria: { select: { nome: true } } } },
      },
    });
    if (!d) throw new NotFoundException('Conta não encontrada');
    const hoje = hojeEmBrasilia();
    const historico = await this.prisma.logAuditoria.findMany({
      where: { entidade: 'Despesa', entidadeId: id },
      include: { usuario: { select: { nome: true } } },
      orderBy: { data: 'desc' },
    });
    return {
      ...d,
      registradoPor: d.registradoPor.nome,
      itens: d.itens.map((i) => ({
        id: i.id,
        categoriaId: i.categoriaId,
        categoria: i.categoria.nome,
        descricao: i.descricao,
        valor: n(i.valor),
      })),
      parcelas: d.parcelas.map((p) => ({
        ...p,
        valor: n(p.valor),
        pagoPor: p.pagoPor?.nome ?? null,
        situacao: situacaoParcela(p, hoje),
      })),
      historico: historico.map((h) => ({
        id: h.id,
        acao: h.acao,
        data: h.data,
        usuario: h.usuario?.nome ?? null,
        detalhes: h.detalhes,
      })),
    };
  }

  private async validarReferencias(dto: DadosDespesaDto) {
    const [categoria, centro, fornecedor] = await Promise.all([
      this.prisma.categoriaDespesa.findUnique({ where: { id: dto.categoriaId } }),
      dto.centroCustoId
        ? this.prisma.centroCusto.findUnique({ where: { id: dto.centroCustoId } })
        : null,
      dto.fornecedorId
        ? this.prisma.fornecedor.findUnique({ where: { id: dto.fornecedorId } })
        : null,
    ]);
    if (!categoria) throw new BadRequestException('Categoria não encontrada');
    const idsItens = [...new Set((dto.itens ?? []).map((i) => i.categoriaId))];
    if (idsItens.length) {
      const achadas = await this.prisma.categoriaDespesa.count({ where: { id: { in: idsItens } } });
      if (achadas !== idsItens.length) {
        throw new BadRequestException('Categoria de item não encontrada');
      }
    }
    if (dto.centroCustoId && !centro)
      throw new BadRequestException('Centro de custo não encontrado');
    if (dto.fornecedorId && !fornecedor) throw new BadRequestException('Fornecedor não encontrado');
  }

  private dadosDespesa(dto: DadosDespesaDto) {
    return {
      descricao: dto.descricao.trim(),
      categoriaId: dto.categoriaId,
      centroCustoId: dto.centroCustoId || null,
      fornecedorId: dto.fornecedorId || null,
      responsavel: dto.responsavel?.trim() || null,
      observacao: dto.observacao?.trim() || null,
    };
  }

  /** Itens por categoria somando exatamente o total da conta (undefined = não informados) */
  private itensConferidos(itens: DadosDespesaDto['itens'], total: number) {
    if (!itens) return undefined;
    if (!itens.length) return [];
    const soma = centavos(itens.reduce((s, i) => s + i.valor, 0));
    if (Math.abs(soma - total) > 0.001) {
      throw new BadRequestException(
        `A soma dos itens (R$ ${soma.toFixed(2)}) deve ser igual ao total da conta (R$ ${total.toFixed(2)})`,
      );
    }
    return itens.map((i) => ({
      categoriaId: i.categoriaId,
      descricao: i.descricao?.trim() || null,
      valor: centavos(i.valor),
    }));
  }

  private async dadosPagamento(dto: PagarParcelaDto, usuarioId: string) {
    const pagoEm = dataEfetiva(dto.data, 'Data do pagamento');
    // Comprovante obrigatório em todo pagamento, de qualquer valor
    if (!dto.comprovante) throw new BadRequestException('Anexe o comprovante do pagamento');
    let comprovanteUrl: string;
    try {
      comprovanteUrl = await this.storage.salvarDataUrl(dto.comprovante, true);
    } catch {
      throw new BadRequestException('Comprovante inválido: envie uma foto, imagem ou PDF');
    }
    return {
      pagoEm,
      formaPagamento: dto.formaPagamento,
      comprovanteUrl,
      pagoPorId: usuarioId,
      contaBancariaId: dto.contaBancariaId || null,
    };
  }

  async criarDespesa(dto: CriarDespesaDto, usuarioId: string) {
    await this.validarReferencias(dto);
    const pago = dto.pagamento ? await this.dadosPagamento(dto.pagamento, usuarioId) : null;
    const total = centavos(dto.parcelas.reduce((s, p) => s + p.valor, 0));
    const itens = this.itensConferidos(dto.itens, total);
    return this.prisma.$transaction(async (tx) => {
      const despesa = await tx.despesa.create({
        data: {
          ...this.dadosDespesa(dto),
          ...(itens?.length ? { itens: { create: itens } } : {}),
          registradoPorId: usuarioId,
          parcelas: {
            create: dto.parcelas.map((p, i) => ({
              numero: i + 1,
              valor: centavos(p.valor),
              vencimento: diaMeioDia(p.vencimento),
              ...(pago ?? {}),
            })),
          },
        },
      });
      await tx.logAuditoria.create({
        data: {
          usuarioId,
          acao: pago ? 'LANCAR_GASTO' : 'CRIAR_CONTA_PAGAR',
          entidade: 'Despesa',
          entidadeId: despesa.id,
          detalhes: { descricao: despesa.descricao, total, parcelas: dto.parcelas.length },
        },
      });
      return despesa;
    });
  }

  async editarDespesa(id: string, dto: DadosDespesaDto, usuarioId: string) {
    const atual = await this.prisma.despesa.findUnique({
      where: { id },
      include: { parcelas: { select: { valor: true } } },
    });
    if (!atual) throw new NotFoundException('Conta não encontrada');
    await this.validarReferencias(dto);
    const data = this.dadosDespesa(dto);
    const total = centavos(atual.parcelas.reduce((s, p) => s + n(p.valor), 0));
    const itens = this.itensConferidos(dto.itens, total);
    await this.prisma.$transaction([
      this.prisma.despesa.update({
        where: { id },
        // Itens enviados substituem os anteriores ([] tira o detalhe)
        data: { ...data, ...(itens ? { itens: { deleteMany: {}, create: itens } } : {}) },
      }),
      this.prisma.logAuditoria.create({
        data: {
          usuarioId,
          acao: 'EDITAR_CONTA_PAGAR',
          entidade: 'Despesa',
          entidadeId: id,
          detalhes: {
            antes: { descricao: atual.descricao, responsavel: atual.responsavel },
            depois: { descricao: data.descricao, responsavel: data.responsavel },
          },
        },
      }),
    ]);
    return this.despesa(id);
  }

  async excluirDespesa(id: string, usuarioId: string) {
    const d = await this.prisma.despesa.findUnique({ where: { id }, include: { parcelas: true } });
    if (!d) throw new NotFoundException('Conta não encontrada');
    if (d.parcelas.some((p) => p.pagoEm)) {
      throw new BadRequestException(
        'Esta conta tem parcela paga. Estorne os pagamentos antes de excluir.',
      );
    }
    // O log fica com entidadeId da conta excluída: o histórico não se perde
    await this.prisma.$transaction([
      this.prisma.despesa.delete({ where: { id } }),
      this.prisma.logAuditoria.create({
        data: {
          usuarioId,
          acao: 'EXCLUIR_CONTA_PAGAR',
          entidade: 'Despesa',
          entidadeId: id,
          detalhes: {
            descricao: d.descricao,
            total: centavos(d.parcelas.reduce((s, p) => s + n(p.valor), 0)),
          },
        },
      }),
    ]);
    return { ok: true };
  }

  /**
   * Exclui só a parcela, ela e as seguintes ou a série toda. Parcela paga no escopo exige
   * estorno antes. As que sobram são renumeradas (1/2, 2/2...); sem parcela, a conta some.
   */
  async excluirParcela(id: string, escopo: EscopoExclusao, usuarioId: string) {
    const p = await this.parcelaOuErro(id);
    const d = await this.prisma.despesa.findUnique({
      where: { id: p.despesaId },
      include: { parcelas: { orderBy: { numero: 'asc' } } },
    });
    if (!d) throw new NotFoundException('Conta não encontrada');
    const alvo = d.parcelas.filter((x) =>
      escopo === 'SERIE' ? true : escopo === 'SEGUINTES' ? x.numero >= p.numero : x.id === id,
    );
    if (alvo.some((x) => x.pagoEm)) {
      throw new BadRequestException(
        'Há parcela paga entre as que serão excluídas. Estorne o pagamento antes de excluir.',
      );
    }
    const restantes = d.parcelas.filter((x) => !alvo.includes(x));
    const log = this.prisma.logAuditoria.create({
      data: {
        usuarioId,
        acao: restantes.length ? 'EXCLUIR_PARCELA_CONTA' : 'EXCLUIR_CONTA_PAGAR',
        entidade: 'Despesa',
        entidadeId: d.id,
        detalhes: {
          descricao: d.descricao,
          escopo,
          parcelas: alvo.map((x) => ({
            numero: x.numero,
            valor: n(x.valor),
            vencimento: diaBR(x.vencimento),
          })),
          total: centavos(alvo.reduce((s, x) => s + n(x.valor), 0)),
        },
      },
    });
    if (!restantes.length) {
      await this.prisma.$transaction([this.prisma.despesa.delete({ where: { id: d.id } }), log]);
      return { ok: true, contaExcluida: true };
    }
    await this.prisma.$transaction([
      this.prisma.parcelaDespesa.deleteMany({ where: { id: { in: alvo.map((x) => x.id) } } }),
      ...restantes.map((x, i) =>
        this.prisma.parcelaDespesa.update({ where: { id: x.id }, data: { numero: i + 1 } }),
      ),
      log,
    ]);
    return { ok: true, contaExcluida: false };
  }

  /**
   * Contas/gastos já lançados com o mesmo fornecedor (ou sem fornecedor), o mesmo valor exato e
   * o mesmo dia (vencimento ou pagamento). Só para avisar: o lançamento não é bloqueado.
   */
  async possiveisDuplicadas(dto: PossiveisDuplicadasDto) {
    const hoje = hojeEmBrasilia();
    const vistos = new Set<string>();
    const achadas: ReturnType<typeof linhaParcela>[] = [];
    for (const item of dto.itens) {
      if (!DIA.test(item.data)) continue;
      const dia = { gte: inicioDoDia(item.data), lte: fimDoDia(item.data) };
      const parcelas = await this.prisma.parcelaDespesa.findMany({
        where: {
          valor: centavos(item.valor),
          despesa: { fornecedorId: dto.fornecedorId || null },
          OR: [{ vencimento: dia }, { pagoEm: dia }],
        },
        include: INCLUDE_PARCELA,
        take: 5,
      });
      for (const p of parcelas) {
        if (vistos.has(p.id) || p.despesaId === dto.ignorarDespesaId) continue;
        vistos.add(p.id);
        achadas.push(linhaParcela(p, hoje));
      }
    }
    return achadas;
  }

  private async parcelaOuErro(id: string) {
    const p = await this.prisma.parcelaDespesa.findUnique({ where: { id } });
    if (!p) throw new NotFoundException('Parcela não encontrada');
    return p;
  }

  async editarParcela(id: string, dto: EditarParcelaDto, usuarioId: string) {
    const p = await this.parcelaOuErro(id);
    if (p.pagoEm) {
      throw new BadRequestException(
        'Parcela paga não pode ser alterada. Estorne o pagamento antes.',
      );
    }
    const valor = centavos(dto.valor);
    await this.prisma.$transaction([
      this.prisma.parcelaDespesa.update({
        where: { id },
        data: { valor, vencimento: diaMeioDia(dto.vencimento) },
      }),
      this.prisma.logAuditoria.create({
        data: {
          usuarioId,
          acao: 'EDITAR_PARCELA_CONTA',
          entidade: 'Despesa',
          entidadeId: p.despesaId,
          detalhes: {
            parcela: p.numero,
            antes: { valor: n(p.valor), vencimento: diaBR(p.vencimento) },
            depois: { valor, vencimento: dto.vencimento },
          },
        },
      }),
    ]);
    return { ok: true };
  }

  async pagarParcela(id: string, dto: PagarParcelaDto, usuarioId: string) {
    const p = await this.parcelaOuErro(id);
    if (p.pagoEm) throw new ConflictException('Esta parcela já foi paga');
    const data = await this.dadosPagamento(dto, usuarioId);
    await this.prisma.$transaction(async (tx) => {
      // Só grava se ninguém pagou no meio tempo (clique duplo ou duas pessoas)
      const r = await tx.parcelaDespesa.updateMany({ where: { id, pagoEm: null }, data });
      if (r.count !== 1) throw new ConflictException('Esta parcela já foi paga');
      await tx.logAuditoria.create({
        data: {
          usuarioId,
          acao: 'PAGAR_PARCELA_CONTA',
          entidade: 'Despesa',
          entidadeId: p.despesaId,
          detalhes: {
            parcela: p.numero,
            valor: n(p.valor),
            data: diaBR(data.pagoEm),
            formaPagamento: dto.formaPagamento,
          },
        },
      });
    });
    return { ok: true };
  }

  async estornarParcela(id: string, motivo: string | undefined, usuarioId: string) {
    const p = await this.parcelaOuErro(id);
    if (!p.pagoEm) throw new BadRequestException('Esta parcela não está paga');
    await this.prisma.$transaction([
      this.prisma.parcelaDespesa.update({
        where: { id },
        data: {
          pagoEm: null,
          formaPagamento: null,
          comprovanteUrl: null,
          pagoPorId: null,
          contaBancariaId: null,
        },
      }),
      this.prisma.logAuditoria.create({
        data: {
          usuarioId,
          acao: 'ESTORNAR_PARCELA_CONTA',
          entidade: 'Despesa',
          entidadeId: p.despesaId,
          detalhes: {
            parcela: p.numero,
            valor: n(p.valor),
            pagoEm: diaBR(p.pagoEm),
            formaPagamento: p.formaPagamento,
            comprovanteUrl: p.comprovanteUrl,
            contaBancariaId: p.contaBancariaId,
            motivo: motivo?.trim() || null,
          },
        },
      }),
    ]);
    return { ok: true };
  }

  // ---------- Gastos operacionais: parcelas pagas no período ----------

  async gastos(
    f: Periodo & { categoriaId?: string; centroCustoId?: string; formaPagamento?: string },
  ) {
    const { inicio, fim, gte, lte } = intervalo(f);
    const formaValida =
      f.formaPagamento && f.formaPagamento in FormaPagamento
        ? (f.formaPagamento as FormaPagamento)
        : undefined;
    const despesa = {
      ...(f.categoriaId ? { categoriaId: f.categoriaId } : {}),
      ...(f.centroCustoId ? { centroCustoId: f.centroCustoId } : {}),
    };
    const [parcelas, abertas] = await Promise.all([
      this.prisma.parcelaDespesa.findMany({
        where: {
          pagoEm: { gte, lte },
          ...(formaValida ? { formaPagamento: formaValida } : {}),
          despesa,
        },
        include: INCLUDE_PARCELA,
        orderBy: { pagoEm: 'desc' },
      }),
      // Gastos do período ainda não pagos (contas que vencem nele)
      this.prisma.parcelaDespesa.findMany({
        where: { pagoEm: null, vencimento: { gte, lte }, despesa },
        select: { valor: true, vencimento: true, pagoEm: true },
      }),
    ]);
    const hoje = hojeEmBrasilia();
    const somaAbertas = (situacao: SituacaoParcela) =>
      centavos(
        abertas
          .filter((p) => situacaoParcela(p, hoje) === situacao)
          .reduce((s, p) => s + n(p.valor), 0),
      );
    const itens = parcelas.map((p) => linhaParcela(p, hoje));
    const somar = (pares: { nome: string; valor: number }[]) => {
      const m = new Map<string, number>();
      for (const { nome, valor } of pares) m.set(nome, centavos((m.get(nome) ?? 0) + valor));
      return [...m].map(([nome, valor]) => ({ nome, valor })).sort((a, b) => b.valor - a.valor);
    };
    const agrupar = (chave: (i: (typeof itens)[number]) => string) =>
      somar(itens.map((i) => ({ nome: chave(i), valor: i.valor })));
    return {
      inicio,
      fim,
      itens,
      total: centavos(itens.reduce((s, i) => s + i.valor, 0)),
      pendente: somaAbertas('A_VENCER'),
      vencido: somaAbertas('VENCIDA'),
      // Fatura detalhada entra em cada categoria dos itens
      porCategoria: somar(parcelas.flatMap(categoriasDaParcela)),
      porCentroCusto: agrupar((i) => i.centroCusto?.nome ?? 'Sem centro de custo'),
      porFormaPagamento: agrupar((i) => i.formaPagamento ?? 'OUTROS'),
    };
  }

  // ---------- Fluxo de caixa: entradas e saídas realizadas ----------

  /** Movimentos de caixa de todas as fontes no intervalo, do mais antigo ao mais recente */
  private async movimentos(gte: Date, lte: Date): Promise<Movimento[]> {
    const periodo = { gte, lte };
    const [
      recebimentos,
      aportes,
      parcelas,
      comissoes,
      compras,
      devolucoesAporte,
      devolucoes,
      transferencias,
    ] = await Promise.all([
      this.prisma.pagamentoPedido.findMany({
        where: { data: periodo },
        include: {
          pedido: {
            select: {
              numero: true,
              cliente: { select: { razaoSocialOuNome: true, nomeFantasia: true } },
            },
          },
        },
      }),
      this.prisma.investimento.findMany({ where: { data: periodo } }),
      this.prisma.parcelaDespesa.findMany({
        where: { pagoEm: periodo },
        include: INCLUDE_PARCELA,
      }),
      this.prisma.comissaoPagamento.findMany({
        where: { data: periodo, estornadoEm: null },
        include: { representante: { select: { nome: true } } },
      }),
      this.prisma.compraEstoque.findMany({
        where: { dataPagamento: periodo },
        include: { itens: { select: { valorProdutoInformado: true } } },
      }),
      this.prisma.devolucaoInvestimento.findMany({
        where: { data: periodo },
        include: { investimento: { select: { nome: true } } },
      }),
      // shortcut: o reembolso fica no JSON do log da devolução (gravado antes dele), por isso
      // lê os logs até o fim do período; se ficar lento, levar o reembolso para uma tabela
      this.prisma.logAuditoria.findMany({
        where: { acao: 'REGISTRAR_DEVOLUCAO', data: { lte } },
        select: { id: true, detalhes: true },
      }),
      this.prisma.transferenciaBancaria.findMany({
        where: { data: periodo, estornadoEm: null },
        include: { origem: { select: { nome: true } }, destino: { select: { nome: true } } },
      }),
    ]);

    const reembolsos = devolucoes.flatMap((l): Movimento[] => {
      const det = l.detalhes as { reembolso?: any; pedidoNumero?: number } | null;
      const r = det?.reembolso;
      if (r?.tipo !== 'DINHEIRO' || !r.valor || !r.data) return [];
      const data = new Date(r.data);
      if (data < gte || data > lte) return [];
      return [
        {
          id: l.id,
          fonte: 'REEMBOLSO',
          data,
          tipo: 'SAIDA',
          origem: 'Reembolsos de devolução',
          categoria: 'Reembolso de devolução',
          descricao: det?.pedidoNumero
            ? `Reembolso do pedido ${pedidoNumero(det.pedidoNumero)}`
            : 'Reembolso de devolução',
          valor: Number(r.valor),
          formaPagamento: r.formaPagamento ?? null,
          contaBancariaId: r.contaBancariaId ?? null,
          operacional: false,
        },
      ];
    });
    return [
      ...recebimentos.map((r): Movimento => ({
        id: r.id,
        fonte: 'PAGAMENTO_PEDIDO',
        data: r.data,
        tipo: 'ENTRADA',
        origem: 'Recebimentos de pedidos',
        categoria: 'Vendas',
        descricao: `Recebimento pedido ${pedidoNumero(r.pedido.numero)} · ${r.pedido.cliente.nomeFantasia || r.pedido.cliente.razaoSocialOuNome}`,
        valor: n(r.valor),
        formaPagamento: r.formaPagamento,
        contaBancariaId: r.contaBancariaId,
        operacional: true,
      })),
      ...aportes.map((a): Movimento => ({
        id: a.id,
        fonte: 'APORTE',
        data: a.data,
        tipo: 'ENTRADA',
        origem: 'Aportes de sócios',
        categoria: 'Aporte de sócio',
        descricao: `Aporte de ${a.nome} · ${a.motivo}`,
        valor: n(a.valor),
        formaPagamento: null,
        contaBancariaId: a.contaBancariaId,
        operacional: false,
      })),
      ...parcelas.map((p): Movimento => ({
        id: p.id,
        fonte: 'PARCELA',
        data: p.pagoEm!,
        tipo: 'SAIDA',
        origem: 'Contas e gastos',
        categoria: p.despesa.categoria.nome,
        descricao:
          p.despesa._count.parcelas > 1
            ? `${p.despesa.descricao} (parcela ${p.numero}/${p.despesa._count.parcelas})`
            : p.despesa.descricao,
        valor: n(p.valor),
        formaPagamento: p.formaPagamento,
        contaBancariaId: p.contaBancariaId,
        operacional: true,
        categorias: categoriasDaParcela(p),
      })),
      ...comissoes.map((c): Movimento => ({
        id: c.id,
        fonte: 'COMISSAO',
        data: c.data,
        tipo: 'SAIDA',
        origem: 'Comissões',
        categoria: 'Comissões',
        descricao: `Comissão de ${c.representante.nome}`,
        valor: n(c.valorTotal),
        formaPagamento: c.formaPagamento,
        contaBancariaId: c.contaBancariaId,
        operacional: true,
      })),
      ...compras.map((c): Movimento => ({
        id: c.id,
        fonte: 'COMPRA_ESTOQUE',
        data: c.dataPagamento!,
        tipo: 'SAIDA',
        origem: 'Compras de estoque',
        categoria: 'Compras de estoque',
        descricao: `Pagamento fornecedor ${c.fornecedor}`,
        valor: valorCompra(c),
        formaPagamento: null,
        contaBancariaId: c.contaBancariaId,
        operacional: true,
      })),
      ...devolucoesAporte.map((d): Movimento => ({
        id: d.id,
        fonte: 'DEVOLUCAO_APORTE',
        data: d.data,
        tipo: 'SAIDA',
        origem: 'Devoluções de aporte',
        categoria: 'Devolução de aporte',
        descricao: `Devolução de aporte a ${d.investimento.nome}`,
        valor: n(d.valor),
        formaPagamento: null,
        contaBancariaId: d.contaBancariaId,
        operacional: false,
      })),
      ...reembolsos,
      // Cada transferência sai de uma conta e entra na outra (no consolidado, se anulam)
      ...transferencias.flatMap((t): Movimento[] => {
        const base = {
          fonte: 'TRANSFERENCIA' as const,
          data: t.data,
          origem: 'Transferências entre contas',
          categoria: 'Transferência',
          valor: n(t.valor),
          formaPagamento: null,
          operacional: false,
        };
        return [
          {
            ...base,
            id: `${t.id}:saida`,
            tipo: 'SAIDA',
            descricao: `Transferência para ${t.destino.nome}`,
            contaBancariaId: t.origemId,
          },
          {
            ...base,
            id: `${t.id}:entrada`,
            tipo: 'ENTRADA',
            descricao: `Transferência de ${t.origem.nome}`,
            contaBancariaId: t.destinoId,
          },
        ];
      }),
    ].sort((a, b) => a.data.getTime() - b.data.getTime());
  }

  /**
   * Contas e a regra do saldo de abertura: o movimento de uma conta só soma no saldo a partir da
   * data de referência dela. Lançamento sem conta (os antigos) usa a referência mais antiga:
   * o que veio antes já está dentro dos saldos de abertura informados.
   */
  private async contasComReferencia() {
    const contas = await this.prisma.contaBancaria.findMany({ orderBy: { nome: 'asc' } });
    const referencia = new Map(contas.map((c) => [c.id, c.dataSaldoInicial]));
    const maisAntiga = contas.reduce<Date | null>(
      (min, c) => (!min || c.dataSaldoInicial < min ? c.dataSaldoInicial : min),
      null,
    );
    const somaNoSaldo = (m: Movimento) => {
      const ref = m.contaBancariaId ? (referencia.get(m.contaBancariaId) ?? null) : maisAntiga;
      return !ref || m.data >= ref;
    };
    return { contas, somaNoSaldo };
  }

  /** Marca quais movimentos já foram conferidos no extrato */
  private async comConciliacao<T extends Movimento>(movs: T[]) {
    if (movs.length === 0) return [];
    const conciliados = await this.prisma.conciliacao.findMany({
      where: { registroId: { in: movs.map((m) => m.id) } },
      select: { fonte: true, registroId: true },
    });
    const chaves = new Set(conciliados.map((c) => `${c.fonte}|${c.registroId}`));
    return movs.map((m) => ({ ...m, conciliado: chaves.has(`${m.fonte}|${m.id}`) }));
  }

  async fluxoCaixa(f: Periodo & { contaBancariaId?: string }) {
    const { inicio, fim, gte, lte } = intervalo(f);
    const { contas, somaNoSaldo } = await this.contasComReferencia();
    const conta = f.contaBancariaId ? contas.find((c) => c.id === f.contaBancariaId) : null;
    if (f.contaBancariaId && !conta) throw new NotFoundException('Conta bancária não encontrada');
    // Uma conta: só os movimentos dela (com as transferências). Consolidado: tudo, menos as
    // transferências, que só trocam o dinheiro de conta
    const daVisao = (m: Movimento) =>
      conta ? m.contaBancariaId === conta.id : m.fonte !== 'TRANSFERENCIA';

    // shortcut: o saldo inicial relê todo o histórico antes do período; com muitos anos de
    // dados, guardar fechamentos mensais
    const [antes, todos] = await Promise.all([
      this.movimentos(new Date(0), new Date(gte.getTime() - 1)),
      this.movimentos(gte, lte),
    ]);
    // O saldo de abertura vale desde o início (antes da data de referência o saldo fica parado nele)
    const abertura = conta
      ? n(conta.saldoInicial)
      : contas.reduce((s, c) => s + n(c.saldoInicial), 0);
    const saldoInicial = centavos(
      abertura +
        antes.filter((m) => daVisao(m) && somaNoSaldo(m)).reduce((s, m) => s + sinal(m), 0),
    );

    const listados = todos.filter(daVisao);
    // Os de antes da data de referência ficam visíveis, mas não somam de novo
    const movs = listados.filter(somaNoSaldo);
    let saldo = saldoInicial;
    const comSaldo = listados.map((m) => {
      const soma = somaNoSaldo(m);
      if (soma) saldo = centavos(saldo + sinal(m));
      return { ...m, saldo, foraDoSaldo: !soma };
    });
    const dias = new Map<string, { dia: string; entradas: number; saidas: number }>();
    const origens = new Map<string, { origem: string; tipo: Movimento['tipo']; valor: number }>();
    const categoriasSaida = new Map<string, number>();
    for (const m of movs) {
      const dia = diaBR(m.data);
      const d = dias.get(dia) ?? { dia, entradas: 0, saidas: 0 };
      if (m.tipo === 'ENTRADA') d.entradas = centavos(d.entradas + m.valor);
      else {
        d.saidas = centavos(d.saidas + m.valor);
        for (const c of m.categorias ?? [{ nome: m.categoria, valor: m.valor }]) {
          categoriasSaida.set(c.nome, centavos((categoriasSaida.get(c.nome) ?? 0) + c.valor));
        }
      }
      dias.set(dia, d);
      const o = origens.get(m.origem) ?? { origem: m.origem, tipo: m.tipo, valor: 0 };
      o.valor = centavos(o.valor + m.valor);
      origens.set(m.origem, o);
    }
    const soma = (tipo: Movimento['tipo']) =>
      centavos(movs.filter((m) => m.tipo === tipo).reduce((s, m) => s + m.valor, 0));
    const entradas = soma('ENTRADA');
    const saidas = soma('SAIDA');
    return {
      inicio,
      fim,
      conta: conta ? { id: conta.id, nome: conta.nome } : null,
      saldoInicial,
      entradas,
      saidas,
      saldo: centavos(entradas - saidas),
      saldoFinal: centavos(saldoInicial + entradas - saidas),
      porDia: [...dias.values()],
      porOrigem: [...origens.values()].sort((a, b) => b.valor - a.valor),
      saidasPorCategoria: [...categoriasSaida]
        .map(([nome, valor]) => ({ nome, valor }))
        .sort((a, b) => b.valor - a.valor),
      // Mais recentes primeiro, cada um com o saldo depois dele
      movimentos: await this.comConciliacao(comSaldo.reverse()),
    };
  }

  // ---------- Contas bancárias, transferências e conciliação ----------

  /** Saldo de hoje de cada conta e o consolidado (contas + lançamentos antigos sem conta) */
  async saldosContas() {
    const { contas, somaNoSaldo } = await this.contasComReferencia();
    const movs = (await this.movimentos(new Date(0), new Date())).filter(somaNoSaldo);
    const somaDa = (contaId: string | null) =>
      movs
        .filter((m) => m.contaBancariaId === contaId && m.fonte !== 'TRANSFERENCIA')
        .reduce((s, m) => s + sinal(m), 0);
    const linhas = contas.map((c) => ({
      id: c.id,
      nome: c.nome,
      banco: c.banco,
      ativo: c.ativo,
      saldoInicial: n(c.saldoInicial),
      dataSaldoInicial: diaBR(c.dataSaldoInicial),
      saldo: centavos(
        n(c.saldoInicial) +
          movs.filter((m) => m.contaBancariaId === c.id).reduce((s, m) => s + sinal(m), 0),
      ),
    }));
    const semConta = centavos(somaDa(null));
    return {
      contas: linhas,
      semConta,
      consolidado: centavos(linhas.reduce((s, c) => s + c.saldo, 0) + semConta),
    };
  }

  /** Lista curta para escolher a conta nos recebimentos e pagamentos */
  contasAtivas() {
    return this.prisma.contaBancaria.findMany({
      where: { ativo: true },
      select: { id: true, nome: true, banco: true },
      orderBy: { nome: 'asc' },
    });
  }

  async salvarConta(dto: ContaBancariaDto, usuarioId: string, id?: string) {
    const nome = dto.nome.trim();
    const mesmoNome = await this.prisma.contaBancaria.findFirst({
      where: { nome: { equals: nome, mode: 'insensitive' }, ...(id ? { NOT: { id } } : {}) },
    });
    if (mesmoNome) throw new ConflictException('Já existe uma conta com este nome');
    const data = {
      nome,
      banco: dto.banco?.trim() || null,
      saldoInicial: dto.saldoInicial,
      dataSaldoInicial: inicioDoDia(dto.dataSaldoInicial),
      ...(dto.ativo !== undefined ? { ativo: dto.ativo } : {}),
    };
    const conta = id
      ? await this.prisma.contaBancaria.update({ where: { id }, data })
      : await this.prisma.contaBancaria.create({ data });
    await this.prisma.logAuditoria.create({
      data: {
        usuarioId,
        acao: id ? 'EDITAR_CONTA_BANCARIA' : 'CRIAR_CONTA_BANCARIA',
        entidade: 'ContaBancaria',
        entidadeId: conta.id,
        detalhes: { ...data, dataSaldoInicial: dto.dataSaldoInicial },
      },
    });
    return conta;
  }

  transferencias() {
    return this.prisma.transferenciaBancaria.findMany({
      include: { origem: { select: { nome: true } }, destino: { select: { nome: true } } },
      orderBy: { data: 'desc' },
      take: 100,
    });
  }

  async transferir(dto: TransferenciaDto, usuarioId: string) {
    if (dto.origemId === dto.destinoId) {
      throw new BadRequestException('Escolha contas diferentes para a transferência');
    }
    const contas = await this.prisma.contaBancaria.count({
      where: { id: { in: [dto.origemId, dto.destinoId] } },
    });
    if (contas !== 2) throw new NotFoundException('Conta bancária não encontrada');
    const data = dataEfetiva(dto.data, 'Data da transferência');
    return this.prisma.$transaction(async (tx) => {
      const t = await tx.transferenciaBancaria.create({
        data: {
          origemId: dto.origemId,
          destinoId: dto.destinoId,
          valor: dto.valor,
          data,
          descricao: dto.descricao?.trim() || null,
          registradoPorId: usuarioId,
        },
      });
      await tx.logAuditoria.create({
        data: {
          usuarioId,
          acao: 'TRANSFERIR_ENTRE_CONTAS',
          entidade: 'TransferenciaBancaria',
          entidadeId: t.id,
          detalhes: { origemId: dto.origemId, destinoId: dto.destinoId, valor: dto.valor },
        },
      });
      return t;
    });
  }

  async estornarTransferencia(id: string, motivo: string, usuarioId: string) {
    // "Ainda não estornada" na própria atualização: dois cliques não estornam duas vezes
    const { count } = await this.prisma.transferenciaBancaria.updateMany({
      where: { id, estornadoEm: null },
      data: { estornadoEm: new Date(), estornadoPorId: usuarioId, motivoEstorno: motivo.trim() },
    });
    if (count === 0) throw new BadRequestException('Transferência não encontrada ou já estornada');
    await this.prisma.logAuditoria.create({
      data: {
        usuarioId,
        acao: 'ESTORNAR_TRANSFERENCIA',
        entidade: 'TransferenciaBancaria',
        entidadeId: id,
        detalhes: { motivo: motivo.trim() },
      },
    });
    return { ok: true };
  }

  /** Lançamentos já realizados que ficaram sem conta (os antigos), do mais recente ao mais antigo */
  async lancamentosSemConta() {
    const fontes: readonly string[] = FONTES_ATRIBUIVEIS;
    const movs = await this.movimentos(new Date(0), fimDoDia(hojeEmBrasilia()));
    return movs
      .filter((m) => !m.contaBancariaId && fontes.includes(m.fonte))
      .reverse()
      .map(({ id, fonte, data, tipo, origem, descricao, valor, formaPagamento }) => ({
        id,
        fonte,
        data,
        tipo,
        origem,
        descricao,
        valor,
        formaPagamento,
      }));
  }

  /** Vincula lançamentos sem conta a uma conta. Os que já têm conta não são alterados. */
  async atribuirConta(
    contaBancariaId: string,
    lancamentos: { fonte: FonteAtribuivel; id: string }[],
    usuarioId: string,
  ) {
    const conta = await this.prisma.contaBancaria.findUnique({ where: { id: contaBancariaId } });
    if (!conta || !conta.ativo) throw new BadRequestException('Conta bancária não encontrada');
    const ids = (fonte: FonteAtribuivel) =>
      lancamentos.filter((l) => l.fonte === fonte).map((l) => l.id);
    const onde = (fonte: FonteAtribuivel) => ({
      where: { id: { in: ids(fonte) }, contaBancariaId: null },
      data: { contaBancariaId },
    });
    const resultados = await this.prisma.$transaction([
      this.prisma.pagamentoPedido.updateMany(onde('PAGAMENTO_PEDIDO')),
      this.prisma.investimento.updateMany(onde('APORTE')),
      this.prisma.parcelaDespesa.updateMany(onde('PARCELA')),
      this.prisma.comissaoPagamento.updateMany(onde('COMISSAO')),
      this.prisma.compraEstoque.updateMany(onde('COMPRA_ESTOQUE')),
      this.prisma.devolucaoInvestimento.updateMany(onde('DEVOLUCAO_APORTE')),
    ]);
    const atualizados = resultados.reduce((s, r) => s + r.count, 0);
    await this.prisma.logAuditoria.create({
      data: {
        usuarioId,
        acao: 'ATRIBUIR_CONTA_LANCAMENTOS',
        entidade: 'ContaBancaria',
        entidadeId: contaBancariaId,
        detalhes: { conta: conta.nome, atualizados, lancamentos },
      },
    });
    return { atualizados };
  }

  async conciliar(
    fonte: FonteMovimento,
    registroId: string,
    conciliado: boolean,
    usuarioId: string,
  ) {
    if (conciliado) {
      await this.prisma.conciliacao.upsert({
        where: { fonte_registroId: { fonte, registroId } },
        create: { fonte, registroId, conciliadoPorId: usuarioId },
        update: {},
      });
    } else {
      await this.prisma.conciliacao.deleteMany({ where: { fonte, registroId } });
    }
    return { ok: true };
  }

  // ---------- Resumo financeiro do período ----------

  async resumo(f: Periodo) {
    const hoje = hojeEmBrasilia();
    const { inicio, fim, gte, lte } = intervalo(f);
    // Últimos 6 meses até o mês do fim do período, para o gráfico
    const [ano, mes] = fim.split('-').map(Number);
    const inicioMeses = new Date(Date.UTC(ano, mes - 6, 1)).toISOString().slice(0, 10);
    const limite = (dias: number) => fimDoDia(diaBR(new Date(Date.now() + dias * 864e5)));

    const semTransferencias = (movs: Movimento[]) =>
      movs.filter((m) => m.fonte !== 'TRANSFERENCIA');
    const comissoes = new ComissoesService(this.prisma);
    const [movsMeses, movsPeriodo, abertas, pedidos, gastos, comPeriodo, comTodas, saldos] =
      await Promise.all([
        this.movimentos(inicioDoDia(inicioMeses), fimDoDia(fim)).then(semTransferencias),
        this.movimentos(gte, lte).then(semTransferencias),
        this.prisma.parcelaDespesa.findMany({
          where: { pagoEm: null },
          include: INCLUDE_PARCELA,
          orderBy: [{ vencimento: 'asc' }, { numero: 'asc' }],
        }),
        this.prisma.pedido.findMany({
          where: {
            statusPagamento: { not: 'PAGO' },
            status: { notIn: [...STATUS_FORA_DAS_VENDAS] },
          },
          select: {
            totalFinal: true,
            dataVencimento: true,
            pagamentos: { select: { valor: true } },
          },
        }),
        this.gastos(f),
        // Comissões pendentes com o mesmo critério da aba Comissões (data do pedido)
        comissoes.listar({ inicio, fim }),
        comissoes.listar({}),
        this.saldosContas(),
      ]);

    const receber = { valor: 0, quantidade: 0 };
    const receberVencido = { valor: 0, quantidade: 0 };
    let receber30 = 0;
    const dia30 = diaBR(new Date(Date.now() + 30 * 864e5));
    for (const p of pedidos) {
      const saldo = n(p.totalFinal) - p.pagamentos.reduce((s, x) => s + n(x.valor), 0);
      if (saldo <= 0) continue;
      receber.valor += saldo;
      receber.quantidade++;
      // Projeção: o que vence até 30 dias (inclui o já vencido; sem vencimento fica fora)
      if (p.dataVencimento && diaBR(p.dataVencimento) <= dia30) receber30 += saldo;
      if (p.dataVencimento && diaBR(p.dataVencimento) < hoje) {
        receberVencido.valor += saldo;
        receberVencido.quantidade++;
      }
    }
    const total = (lista: { valor: Prisma.Decimal | number }[]) => ({
      valor: centavos(lista.reduce((s, p) => s + n(p.valor), 0)),
      quantidade: lista.length,
    });
    const linhasAbertas = abertas.map((p) => linhaParcela(p, hoje));
    const aVencerAte = (dias: number) =>
      linhasAbertas.filter((p) => p.situacao === 'A_VENCER' && p.vencimento <= limite(dias));

    const meses = new Map<string, { mes: string; entradas: number; saidas: number }>();
    for (let i = 0; i < 6; i++) {
      const m = new Date(Date.UTC(ano, mes - 6 + i, 1)).toISOString().slice(0, 7);
      meses.set(m, { mes: m, entradas: 0, saidas: 0 });
    }
    for (const m of movsMeses) {
      const linha = meses.get(diaBR(m.data).slice(0, 7));
      if (!linha) continue;
      if (m.tipo === 'ENTRADA') linha.entradas = centavos(linha.entradas + m.valor);
      else linha.saidas = centavos(linha.saidas + m.valor);
    }
    const somaPeriodo = (tipo: Movimento['tipo'], origem?: string) =>
      centavos(
        movsPeriodo
          .filter((m) => m.tipo === tipo && (!origem || m.origem === origem))
          .reduce((s, m) => s + m.valor, 0),
      );
    const entradas = somaPeriodo('ENTRADA');
    const saidas = somaPeriodo('SAIDA');
    const recebimentos = somaPeriodo('ENTRADA', 'Recebimentos de pedidos');
    const contasEGastos = somaPeriodo('SAIDA', 'Contas e gastos');
    const comprasEstoque = somaPeriodo('SAIDA', 'Compras de estoque');
    const comissoesPagas = somaPeriodo('SAIDA', 'Comissões');
    const pagar30 = centavos(
      linhasAbertas.filter((p) => p.vencimento <= limite(30)).reduce((s, p) => s + p.valor, 0),
    );

    return {
      inicio,
      fim,
      aReceber: { valor: centavos(receber.valor), quantidade: receber.quantidade },
      receberVencido: {
        valor: centavos(receberVencido.valor),
        quantidade: receberVencido.quantidade,
      },
      aPagar: total(linhasAbertas),
      // Em aberto com vencimento dentro do período (o "aPagar" acima é de todas as datas)
      aPagarPeriodo: total(linhasAbertas.filter((p) => p.vencimento >= gte && p.vencimento <= lte)),
      pagarVencido: total(linhasAbertas.filter((p) => p.situacao === 'VENCIDA')),
      aPagar7dias: total(aVencerAte(7)),
      aPagar30dias: total(aVencerAte(30)),
      gastos: { valor: gastos.total, quantidade: gastos.itens.length },
      gastosPorCategoria: gastos.porCategoria,
      comissoesPendentes: comTodas.resumo.pendentes,
      comissoesPendentesPeriodo: comPeriodo.resumo.pendentes,
      entradas,
      saidas,
      saldo: centavos(entradas - saidas),
      // Resultado do período por origem (o mesmo dinheiro do fluxo de caixa)
      resultado: {
        recebimentos,
        contasEGastos,
        comprasEstoque,
        comissoes: comissoesPagas,
        // Só vendas menos custos da operação: aportes, devoluções de aporte e reembolsos ficam fora
        operacional: centavos(recebimentos - contasEGastos - comprasEstoque - comissoesPagas),
        outrasEntradas: centavos(entradas - recebimentos),
        outrasSaidas: centavos(
          somaPeriodo('SAIDA', 'Reembolsos de devolução') +
            somaPeriodo('SAIDA', 'Devoluções de aporte'),
        ),
      },
      // Saldo de hoje nas contas e projeção para 30 dias (a receber e a pagar até lá)
      saldoAtual: saldos.consolidado,
      projecao30dias: {
        receber: centavos(receber30),
        pagar: pagar30,
        saldo: centavos(saldos.consolidado + receber30 - pagar30),
      },
      meses: [...meses.values()].map((m) => ({ ...m, saldo: centavos(m.entradas - m.saidas) })),
      proximosVencimentos: linhasAbertas.filter((p) => p.situacao === 'A_VENCER').slice(0, 5),
    };
  }
}
