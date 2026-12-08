import { BadRequestException, Injectable } from '@nestjs/common';
import { PrismaService } from '../prisma.service';
import { comContextoLoja, contextoLoja } from '../common/loja-contexto';
import { ContasPagarService } from '../contas-pagar/contas-pagar.service';
import { RelatoriosService } from './relatorios.service';

const dinheiro = (v: unknown) => Math.round(Number(v ?? 0) * 100) / 100;

/**
 * Comparativo das lojas que a requisição enxerga (no painel, "Todas as lojas"). Cada linha roda
 * as mesmas contas do dashboard e do resumo financeiro com a loja no contexto, então bate com
 * o que cada loja vê sozinha.
 */
@Injectable()
export class PorLojaService {
  constructor(
    private prisma: PrismaService,
    private relatorios: RelatoriosService,
    private contas: ContasPagarService,
  ) {}

  async resumo(periodo: { inicio?: string; fim?: string }) {
    const ctx = contextoLoja();
    if (!ctx || !('lojaIds' in ctx)) throw new BadRequestException('Sem loja na requisição');
    const lojas = await this.prisma.loja.findMany({
      where: { id: { in: ctx.lojaIds } },
      select: { id: true, nome: true },
      orderBy: { criadoEm: 'asc' },
    });

    const linhas: Awaited<ReturnType<PorLojaService['linhaDaLoja']>>[] = [];
    for (const loja of lojas) {
      linhas.push(
        await comContextoLoja({ lojaIds: [loja.id], lojaAtual: loja.id }, () =>
          this.linhaDaLoja(loja, periodo),
        ),
      );
    }

    const somar = (campo: keyof (typeof linhas)[number]) =>
      dinheiro(linhas.reduce((s, l) => s + Number(l[campo]), 0));
    return {
      lojas: linhas,
      total: {
        vendas: somar('vendas'),
        pedidos: somar('pedidos'),
        caixas: somar('caixas'),
        aReceber: somar('aReceber'),
        receberVencido: somar('receberVencido'),
        aPagar: somar('aPagar'),
        entradas: somar('entradas'),
        saidas: somar('saidas'),
        saldo: somar('saldo'),
      },
    };
  }

  private async linhaDaLoja(
    loja: { id: string; nome: string },
    periodo: { inicio?: string; fim?: string },
  ) {
    const f = await this.contas.resumo(periodo);
    // Mesmo período nos dois (o resumo completa início/fim que vierem vazios)
    const d = await this.relatorios.dashboard({ dataInicio: f.inicio, dataFim: f.fim });
    return {
      lojaId: loja.id,
      nome: loja.nome,
      inicio: f.inicio,
      fim: f.fim,
      vendas: dinheiro(d.totalVendas),
      pedidos: d.totalPedidos,
      caixas: Number(d.caixasVendidas ?? 0),
      aReceber: dinheiro(f.aReceber.valor),
      receberVencido: dinheiro(f.receberVencido.valor),
      aPagar: dinheiro(f.aPagar.valor),
      entradas: dinheiro(f.entradas),
      saidas: dinheiro(f.saidas),
      saldo: dinheiro(f.saldo),
    };
  }
}
