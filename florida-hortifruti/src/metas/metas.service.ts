import { lojaDaGravacao } from '../common/loja-contexto';
import { BadRequestException, Injectable } from '@nestjs/common';
import { PapelUsuario } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { STATUS_FORA_DAS_VENDAS, valorComDesconto } from '../common/vendas';
import {
  calcularMetasDoMes,
  diasDoMes,
  historicoSuplementacoes,
  type ValorVigente,
} from './metas.calc';
import { AbaterMetaDto, DefinirValorMetaDto, MarcarDiaSemMetaDto } from './dto/meta.dto';

// O dia da meta é o dia de Brasília (o servidor roda em UTC).
const FUSO = 'America/Sao_Paulo';
const OFFSET = '-03:00';
const MES = /^\d{4}-\d{2}$/;

function dataEmBrasilia(d: Date) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: FUSO }).format(d); // YYYY-MM-DD
}

/** Coluna DATE do Postgres vem como meia-noite UTC */
function dataDoBanco(d: Date) {
  return d.toISOString().slice(0, 10);
}

function paraColunaData(data: string) {
  return new Date(`${data}T00:00:00Z`);
}

function paraVigente(v: { valor: unknown; vigenteDesde: Date; taxaCorrecaoMensal: unknown }) {
  return {
    valor: Number(v.valor),
    vigenteDesde: dataDoBanco(v.vigenteDesde),
    taxaMensal: Number(v.taxaCorrecaoMensal ?? 0),
  } satisfies ValorVigente;
}

@Injectable()
export class MetasService {
  constructor(private prisma: PrismaService) {}

  /** Lucro por dia (Brasília) com a mesma regra do painel: vendido (já com desconto) - custo */
  private async lucroPorDia(inicio: string, fim: string) {
    const itens = await this.prisma.itemPedido.findMany({
      where: {
        pedido: {
          status: { notIn: STATUS_FORA_DAS_VENDAS },
          data: {
            gte: new Date(`${inicio}T00:00:00${OFFSET}`),
            lte: new Date(`${fim}T23:59:59.999${OFFSET}`),
          },
        },
      },
      select: {
        quantidade: true,
        valorTotal: true,
        pedido: { select: { data: true, subtotal: true, descontoValor: true } },
        produto: { select: { custo: true } },
      },
    });

    const porDia = new Map<string, number>();
    for (const item of itens) {
      const dia = dataEmBrasilia(item.pedido.data);
      const lucro =
        valorComDesconto(item.valorTotal, item.pedido) -
        Number(item.produto.custo ?? 0) * Number(item.quantidade);
      porDia.set(dia, (porDia.get(dia) ?? 0) + lucro);
    }
    return porDia;
  }

  async mes(mesParam?: string) {
    const hoje = dataEmBrasilia(new Date());
    const mesAtual = hoje.slice(0, 7);
    const mes = mesParam ?? mesAtual;
    if (!MES.test(mes)) throw new BadRequestException('mes deve estar no formato AAAA-MM');

    // meses futuros ainda não têm dias para calcular
    const dias = mes > mesAtual ? [] : diasDoMes(mes, mes === mesAtual ? hoje : undefined);
    if (dias.length === 0) {
      return { mes, hoje, dias: [], resumo: { diasComMeta: 0, diasAtingidos: 0, lucroTotal: 0 } };
    }

    const inicio = dias[0];
    const fim = dias[dias.length - 1];
    const [valores, semMeta, lucroPorDia, abatimentos] = await Promise.all([
      this.prisma.metaValor.findMany({
        where: { vigenteDesde: { lte: paraColunaData(fim) } },
        orderBy: [{ vigenteDesde: 'asc' }, { criadoEm: 'asc' }],
      }),
      this.prisma.metaDiaSemMeta.findMany({
        where: { data: { gte: paraColunaData(inicio), lte: paraColunaData(fim) } },
      }),
      this.lucroPorDia(inicio, fim),
      this.prisma.metaAbatimento.findMany({
        where: { data: { gte: paraColunaData(inicio), lte: paraColunaData(fim) } },
      }),
    ]);
    const abatimentoPorDia = new Map(abatimentos.map((a) => [dataDoBanco(a.data), a]));

    const resultado = calcularMetasDoMes({
      dias,
      hoje,
      valores: valores.map(paraVigente),
      diasSemMeta: new Set(semMeta.map((d) => dataDoBanco(d.data))),
      lucroPorDia,
      abatimentos: new Map(
        abatimentos.map((a) => [dataDoBanco(a.data), { batida: a.batida, valor: Number(a.valor) }]),
      ),
    });

    const motivos = new Map(semMeta.map((d) => [dataDoBanco(d.data), d.motivo]));
    const diasComMeta = resultado.filter((d) => d.temMeta && !d.emAndamento);

    return {
      mes,
      hoje,
      dias: resultado.map((d) => ({
        ...d,
        motivo: motivos.get(d.data) ?? null,
        motivoAbatimento: abatimentoPorDia.get(d.data)?.motivo ?? null,
      })),
      resumo: {
        diasComMeta: diasComMeta.length,
        diasAtingidos: diasComMeta.filter((d) => d.atingida).length,
        lucroTotal: Math.round(resultado.reduce((acc, d) => acc + d.lucro, 0) * 100) / 100,
      },
    };
  }

  async hoje(papel: PapelUsuario) {
    const { hoje, dias } = await this.mes();
    const dia = dias.find((d) => d.data === hoje);
    // Meta zerada por crédito acumulado já conta como batida
    const percentual =
      dia && dia.temMeta ? (dia.meta > 0 ? Math.min(100, (dia.lucro / dia.meta) * 100) : 100) : 0;

    // Vendedor não vê valores financeiros da empresa (escopo, item 3.1): só o progresso.
    if (papel === PapelUsuario.VENDEDOR) {
      return {
        data: hoje,
        temMeta: !!dia?.temMeta,
        motivoSemMeta: dia?.motivoSemMeta ?? null,
        percentual: Math.round(percentual),
        atingida: !!dia?.atingida,
        temAcumulado: (dia?.acumulado ?? 0) > 0,
      };
    }

    return { ...dia, data: hoje, percentual: Math.round(percentual * 10) / 10 };
  }

  /** Relatório: dias de um período (pode cruzar meses; o acumulado continua zerando todo mês) */
  async periodo(inicio: string, fim: string) {
    const DIA = /^\d{4}-\d{2}-\d{2}$/;
    if (!DIA.test(inicio) || !DIA.test(fim) || inicio > fim) {
      throw new BadRequestException('Informe início e fim (AAAA-MM-DD), com início antes do fim');
    }
    const meses: string[] = [];
    for (let m = inicio.slice(0, 7); m <= fim.slice(0, 7);) {
      meses.push(m);
      const [y, mm] = m.split('-').map(Number);
      m = mm === 12 ? `${y + 1}-01` : `${y}-${String(mm + 1).padStart(2, '0')}`;
    }
    if (meses.length > 24) throw new BadRequestException('Período máximo de 24 meses');
    const resultados = await Promise.all(meses.map((m) => this.mes(m)));
    const dias = resultados.flatMap((r) => r.dias).filter((d) => d.data >= inicio && d.data <= fim);
    const comMeta = dias.filter((d) => d.temMeta && !d.emAndamento);
    const soma = (n: number[]) => Math.round(n.reduce((a, b) => a + b, 0) * 100) / 100;
    return {
      inicio,
      fim,
      dias,
      resumo: {
        diasComMeta: comMeta.length,
        diasAtingidos: comMeta.filter((d) => d.atingida).length,
        lucroTotal: soma(dias.map((d) => d.lucro)),
        metaTotal: soma(comMeta.map((d) => d.meta)),
        sobraTotal: soma(comMeta.map((d) => Math.max(0, d.saldo))),
        faltaTotal: soma(comMeta.map((d) => Math.max(0, -d.saldo))),
      },
    };
  }

  /** Suplementações (abatimentos com valor): período, duração e perda estimada de poder de compra */
  async suplementacoes() {
    const hoje = dataEmBrasilia(new Date());
    const [lista, valores] = await Promise.all([
      this.prisma.metaAbatimento.findMany({
        where: { batida: false, valor: { gt: 0 } },
        orderBy: { data: 'asc' },
      }),
      this.prisma.metaValor.findMany({ orderBy: [{ vigenteDesde: 'asc' }, { criadoEm: 'asc' }] }),
    ]);
    const vigentes = valores.map(paraVigente);
    // Taxa da meta vigente no dia da suplementação (1,2% se ainda não havia meta)
    const taxaEm = (data: string) =>
      vigentes.filter((v) => v.vigenteDesde <= data).at(-1)?.taxaMensal ?? 1.2;
    const historico = historicoSuplementacoes(
      lista.map((a) => ({ data: dataDoBanco(a.data), valor: Number(a.valor), motivo: a.motivo })),
      hoje,
      taxaEm,
    );
    const soma = (n: number[]) => Math.round(n.reduce((a, b) => a + b, 0) * 100) / 100;
    return {
      hoje,
      itens: historico,
      resumo: {
        total: soma(historico.map((h) => h.valor)),
        quantidade: historico.length,
        perdaTotal: soma(historico.map((h) => h.perdaEstimada)),
        taxaAtual: taxaEm(hoje),
      },
    };
  }

  async valores() {
    const valores = await this.prisma.metaValor.findMany({
      orderBy: [{ vigenteDesde: 'desc' }, { criadoEm: 'desc' }],
      take: 30,
    });
    return valores.map((v) => ({
      id: v.id,
      valor: Number(v.valor),
      vigenteDesde: dataDoBanco(v.vigenteDesde),
      taxaCorrecaoMensal: Number(v.taxaCorrecaoMensal),
      criadoEm: v.criadoEm,
    }));
  }

  async definirValor(dto: DefinirValorMetaDto, usuarioId: string) {
    const vigenteDesde = dto.vigenteDesde ?? dataEmBrasilia(new Date());
    const data = paraColunaData(vigenteDesde);

    // Um valor por data: redefinir no mesmo dia substitui o anterior
    const taxaCorrecaoMensal = dto.taxaCorrecaoMensal ?? 1.2;
    const existente = await this.prisma.metaValor.findFirst({ where: { vigenteDesde: data } });
    if (existente) {
      await this.prisma.metaValor.update({
        where: { id: existente.id },
        data: { valor: dto.valor, taxaCorrecaoMensal, criadoPorId: usuarioId },
      });
    } else {
      await this.prisma.metaValor.create({
        data: { valor: dto.valor, vigenteDesde: data, taxaCorrecaoMensal, criadoPorId: usuarioId },
      });
    }
    return this.valores();
  }

  async removerValor(id: string) {
    await this.prisma.metaValor.deleteMany({ where: { id } });
    return this.valores();
  }

  async diasSemMeta(mes?: string) {
    const ref = mes ?? dataEmBrasilia(new Date()).slice(0, 7);
    if (!MES.test(ref)) throw new BadRequestException('mes deve estar no formato AAAA-MM');
    const dias = diasDoMes(ref);
    const lista = await this.prisma.metaDiaSemMeta.findMany({
      where: {
        data: { gte: paraColunaData(dias[0]), lte: paraColunaData(dias[dias.length - 1]) },
      },
      orderBy: { data: 'asc' },
    });
    return lista.map((d) => ({ data: dataDoBanco(d.data), motivo: d.motivo }));
  }

  async marcarDiaSemMeta(dto: MarcarDiaSemMetaDto) {
    const data = paraColunaData(dto.data);
    await this.prisma.metaDiaSemMeta.upsert({
      where: { lojaId_data: { lojaId: lojaDaGravacao(), data } },
      update: { motivo: dto.motivo ?? null },
      create: { data, motivo: dto.motivo ?? null },
    });
    return { ok: true };
  }

  async abater(dto: AbaterMetaDto, usuarioId: string) {
    if (dto.data > dataEmBrasilia(new Date())) {
      throw new BadRequestException('Não dá para abater a meta de um dia futuro');
    }
    const batida = !!dto.batida;
    const valor = batida ? 0 : Number(dto.valor ?? 0);
    if (!batida && !(valor > 0)) {
      throw new BadRequestException('Marque como batida ou informe o valor a abater');
    }
    const data = paraColunaData(dto.data);
    const dados = { batida, valor, motivo: dto.motivo.trim(), criadoPorId: usuarioId };
    await this.prisma.$transaction([
      this.prisma.metaAbatimento.upsert({
        where: { lojaId_data: { lojaId: lojaDaGravacao(), data } },
        update: dados,
        create: { data, ...dados },
      }),
      this.prisma.logAuditoria.create({
        data: {
          usuarioId,
          acao: 'ABATER_META',
          entidade: 'MetaAbatimento',
          entidadeId: dto.data,
          detalhes: { batida, valor, motivo: dados.motivo },
        },
      }),
    ]);
    return { ok: true };
  }

  async removerAbatimento(data: string, usuarioId: string) {
    await this.prisma.$transaction([
      this.prisma.metaAbatimento.deleteMany({ where: { data: paraColunaData(data) } }),
      this.prisma.logAuditoria.create({
        data: {
          usuarioId,
          acao: 'REMOVER_ABATIMENTO_META',
          entidade: 'MetaAbatimento',
          entidadeId: data,
        },
      }),
    ]);
    return { ok: true };
  }

  async desmarcarDiaSemMeta(data: string) {
    await this.prisma.metaDiaSemMeta.deleteMany({ where: { data: paraColunaData(data) } });
    return { ok: true };
  }
}
