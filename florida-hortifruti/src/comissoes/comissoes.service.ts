import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PapelUsuario, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { dataEfetiva } from '../common/data-efetiva';
import {
  baseComissao,
  statusComissao,
  StatusComissao,
  valorDaComissaoPedido,
} from './comissoes.calc';
import { DefinirComissaoDto, PagarComissoesDto } from './dto/comissao.dto';

// Representante: marcado no cadastro e vendedor, supervisor, motorista ou motorista comercial
// (revendedor que também é motorista). O revendedor comum não recebe comissão.
const REPRESENTANTE = {
  ativo: true,
  representante: true,
  OR: [
    { papel: { in: [PapelUsuario.VENDEDOR, PapelUsuario.SUPERVISOR, PapelUsuario.MOTORISTA] } },
    { papel: PapelUsuario.REVENDEDOR, tambemMotorista: true },
  ],
} satisfies Prisma.UsuarioWhereInput;

export type FiltroComissoes = {
  inicio?: string;
  fim?: string;
  representanteId?: string;
  status?: string;
};

const centavos = (n: number) => Math.round(n * 100) / 100;

const INCLUDE_COMISSAO = {
  representante: { select: { id: true, nome: true, papel: true, tambemMotorista: true } },
  pedido: {
    select: {
      id: true,
      numero: true,
      data: true,
      status: true,
      totalFinal: true,
      valorFrete: true,
      statusPagamento: true,
      cliente: { select: { razaoSocialOuNome: true, nomeFantasia: true } },
    },
  },
  pagamento: {
    select: {
      id: true,
      data: true,
      formaPagamento: true,
      itens: { select: { comissaoId: true, valor: true } },
    },
  },
} satisfies Prisma.ComissaoPedidoInclude;

type ComissaoCompleta = Prisma.ComissaoPedidoGetPayload<{ include: typeof INCLUDE_COMISSAO }>;

const fixoOuNulo = (v: unknown) => (v === null || v === undefined ? null : Number(v));

/** Linha da comissão: valor, status e dados do pedido e do pagamento */
function montarLinha(c: ComissaoCompleta) {
  const valorVenda = baseComissao(c.pedido);
  const percentual = Number(c.percentual);
  const valorFixo = fixoOuNulo(c.valorFixo);
  const valorAtual = valorDaComissaoPedido(c, c.pedido);
  const pago = c.pagamento?.itens.find((i) => i.comissaoId === c.id);
  const valorPago = pago ? Number(pago.valor) : undefined;
  return {
    id: c.id,
    pedidoId: c.pedido.id,
    pedidoNumero: c.pedido.numero,
    dataVenda: c.pedido.data,
    statusPedido: c.pedido.status,
    // Status financeiro do cliente, independente do status da comissão
    statusPagamentoPedido: c.pedido.statusPagamento,
    cliente: c.pedido.cliente.nomeFantasia || c.pedido.cliente.razaoSocialOuNome,
    valorVenda,
    representante: c.representante,
    percentual,
    valorFixo,
    // Paga: vale o que foi pago (o atual fica em valorAtual para conferir o ajuste)
    valor: valorPago ?? valorAtual,
    valorAtual,
    status: statusComissao(c.pedido.status, !!c.pagamento, valorPago, valorAtual),
    pagamentoId: c.pagamento?.id ?? null,
    dataPagamento: c.pagamento?.data ?? null,
    formaPagamento: c.pagamento?.formaPagamento ?? null,
  };
}

@Injectable()
export class ComissoesService {
  constructor(private prisma: PrismaService) {}

  representantes() {
    return this.prisma.usuario.findMany({
      where: REPRESENTANTE,
      select: { id: true, nome: true, papel: true, tambemMotorista: true },
      orderBy: { nome: 'asc' },
    });
  }

  /** Comissões dos pedidos com representante, já com status e valor, e os totais */
  async listar(f: FiltroComissoes = {}) {
    const data: { gte?: Date; lte?: Date } = {};
    if (f.inicio) data.gte = new Date(`${f.inicio}T00:00:00-03:00`);
    if (f.fim) data.lte = new Date(`${f.fim}T23:59:59.999-03:00`);

    const comissoes = await this.prisma.comissaoPedido.findMany({
      where: {
        ...(f.representanteId ? { representanteId: f.representanteId } : {}),
        ...(data.gte || data.lte ? { pedido: { data } } : {}),
      },
      include: INCLUDE_COMISSAO,
      orderBy: { pedido: { data: 'desc' } },
    });

    // Pedido cancelado/rejeitado sem comissão paga não gera nada a pagar: fica fora do controle
    // (paga e depois cancelada continua, como "ajuste necessário")
    const linhas = comissoes.map(montarLinha).filter((l) => l.status !== 'CANCELADA');
    const filtradas = f.status ? linhas.filter((l) => l.status === f.status) : linhas;
    const total = (status: StatusComissao[]) => {
      const doStatus = linhas.filter((l) => status.includes(l.status));
      return {
        valor: centavos(doStatus.reduce((acc, l) => acc + l.valor, 0)),
        quantidade: doStatus.length,
      };
    };
    return {
      itens: filtradas,
      // Totais do período/representante (o filtro de status só muda a lista)
      resumo: {
        geradas: total(['PENDENTE', 'PAGA', 'AJUSTE_NECESSARIO']),
        pagas: total(['PAGA', 'AJUSTE_NECESSARIO']),
        pendentes: total(['PENDENTE']),
        aguardandoAprovacao: total(['AGUARDANDO_APROVACAO']),
        ajustes: total(['AJUSTE_NECESSARIO']),
      },
    };
  }

  /** Comissão de um pedido e o histórico de alterações e pagamentos */
  async doPedido(pedidoId: string) {
    const [comissao, historico] = await Promise.all([
      this.prisma.comissaoPedido.findUnique({ where: { pedidoId }, include: INCLUDE_COMISSAO }),
      this.prisma.logAuditoria.findMany({
        where: { entidade: 'ComissaoPedido', entidadeId: pedidoId },
        include: { usuario: { select: { nome: true } } },
        orderBy: { data: 'desc' },
      }),
    ]);
    return {
      comissao: comissao ? montarLinha(comissao) : null,
      historico: historico.map((h) => ({
        id: h.id,
        acao: h.acao,
        data: h.data,
        usuario: h.usuario?.nome ?? null,
        detalhes: h.detalhes,
      })),
    };
  }

  /** Últimas alterações e pagamentos de comissão (painel da aba), com o número do pedido */
  async historicoRecente() {
    const logs = await this.prisma.logAuditoria.findMany({
      where: { entidade: 'ComissaoPedido' },
      include: { usuario: { select: { nome: true } } },
      orderBy: { data: 'desc' },
      take: 20,
    });
    const pedidos = await this.prisma.pedido.findMany({
      where: { id: { in: [...new Set(logs.map((l) => l.entidadeId))] } },
      select: { id: true, numero: true },
    });
    return logs.map((h) => ({
      id: h.id,
      acao: h.acao,
      data: h.data,
      usuario: h.usuario?.nome ?? null,
      pedidoId: h.entidadeId,
      pedidoNumero: pedidos.find((p) => p.id === h.entidadeId)?.numero ?? null,
      detalhes: h.detalhes,
    }));
  }

  /** Vincula, troca ou remove o representante/percentual do pedido (com histórico) */
  async definir(
    pedidoId: string,
    dto: DefinirComissaoDto,
    usuario: { id: string; papel: PapelUsuario },
  ) {
    const usuarioId = usuario.id;
    const pedido = await this.prisma.pedido.findUnique({
      where: { id: pedidoId },
      select: { id: true },
    });
    if (!pedido) throw new NotFoundException('Pedido não encontrado');

    const atual = await this.prisma.comissaoPedido.findUnique({
      where: { pedidoId },
      include: { representante: { select: { nome: true } } },
    });
    if (atual?.pagamentoId) {
      throw new BadRequestException(
        'Esta comissão já foi paga. Estorne o pagamento antes de alterar.',
      );
    }
    const antes = atual
      ? {
          representante: atual.representante.nome,
          percentual: Number(atual.percentual),
          valorFixo: fixoOuNulo(atual.valorFixo),
        }
      : null;

    if (!dto.representanteId) {
      if (!atual) return this.doPedido(pedidoId);
      await this.prisma.$transaction([
        this.prisma.comissaoPedido.delete({ where: { pedidoId } }),
        this.log(usuarioId, 'REMOVER_COMISSAO', pedidoId, { antes, depois: null }),
      ]);
      return this.doPedido(pedidoId);
    }

    const representante = await this.prisma.usuario.findFirst({
      where: { id: dto.representanteId, ...REPRESENTANTE },
      select: { nome: true },
    });
    if (!representante) {
      throw new BadRequestException('Representante inválido');
    }
    // Valor fixo em reais ou percentual sobre a venda (um ou outro)
    const valorFixo = fixoOuNulo(dto.valorFixo);
    const percentual = valorFixo === null ? Number(dto.percentual) : 0;
    const depois = { representante: representante.nome, percentual, valorFixo };
    const mudou =
      !atual ||
      atual.representanteId !== dto.representanteId ||
      Number(atual.percentual) !== percentual ||
      antes?.valorFixo !== valorFixo;
    if (!mudou) return this.doPedido(pedidoId);

    const dados = { representanteId: dto.representanteId, percentual, valorFixo };
    await this.prisma.$transaction([
      this.prisma.comissaoPedido.upsert({
        where: { pedidoId },
        create: { pedidoId, ...dados },
        update: dados,
      }),
      this.log(usuarioId, atual ? 'ALTERAR_COMISSAO' : 'VINCULAR_COMISSAO', pedidoId, {
        antes,
        depois,
      }),
    ]);
    return this.doPedido(pedidoId);
  }

  /**
   * Um pagamento para várias comissões pendentes do mesmo representante. A marcação usa
   * "pagamentoId ainda nulo" dentro da transação: comissão já paga nunca entra em dois
   * pagamentos, nem com dois cliques ao mesmo tempo.
   */
  async pagar(dto: PagarComissoesDto, usuarioId: string) {
    const ids = [...new Set(dto.comissaoIds)];
    const comissoes = await this.prisma.comissaoPedido.findMany({
      where: { id: { in: ids } },
      include: {
        pedido: {
          select: { id: true, numero: true, status: true, totalFinal: true, valorFrete: true },
        },
      },
    });
    if (comissoes.length !== ids.length) throw new NotFoundException('Comissão não encontrada');
    for (const c of comissoes) {
      if (c.representanteId !== dto.representanteId) {
        throw new BadRequestException('Todas as comissões devem ser do mesmo representante');
      }
      if (c.pagamentoId) {
        throw new BadRequestException(`A comissão do pedido #${c.pedido.numero} já foi paga`);
      }
      const status = statusComissao(c.pedido.status, false);
      if (status !== 'PENDENTE') {
        throw new BadRequestException(
          status === 'AGUARDANDO_APROVACAO'
            ? `O pedido #${c.pedido.numero} ainda aguarda aprovação`
            : `O pedido #${c.pedido.numero} foi cancelado ou rejeitado`,
        );
      }
    }

    const itens = comissoes.map((c) => {
      const valorVenda = baseComissao(c.pedido);
      const percentual = Number(c.percentual);
      return {
        comissaoId: c.id,
        pedidoId: c.pedido.id,
        pedidoNumero: c.pedido.numero,
        valorVenda,
        percentual,
        valor: valorDaComissaoPedido(c, c.pedido),
      };
    });
    const valorTotal = centavos(itens.reduce((acc, i) => acc + i.valor, 0));
    const data = dataEfetiva(dto.data, 'Data do pagamento');

    return this.prisma.$transaction(async (tx) => {
      const pagamento = await tx.comissaoPagamento.create({
        data: {
          representanteId: dto.representanteId,
          valorTotal,
          data,
          formaPagamento: dto.formaPagamento,
          observacoes: dto.observacoes?.trim() || null,
          contaBancariaId: dto.contaBancariaId || null,
          registradoPorId: usuarioId,
          itens: {
            create: itens.map((i) => ({
              comissaoId: i.comissaoId,
              pedidoNumero: i.pedidoNumero,
              valorVenda: i.valorVenda,
              percentual: i.percentual,
              valor: i.valor,
            })),
          },
        },
      });
      const marcadas = await tx.comissaoPedido.updateMany({
        where: { id: { in: ids }, pagamentoId: null },
        data: { pagamentoId: pagamento.id },
      });
      if (marcadas.count !== ids.length) {
        throw new ConflictException('Alguma comissão acabou de ser paga. Atualize a tela.');
      }
      await tx.logAuditoria.createMany({
        data: itens.map((i) => ({
          usuarioId,
          acao: 'PAGAR_COMISSAO',
          entidade: 'ComissaoPedido',
          entidadeId: i.pedidoId,
          detalhes: {
            pagamentoId: pagamento.id,
            valor: i.valor,
            valorTotalPagamento: valorTotal,
            formaPagamento: dto.formaPagamento,
            data: data.toISOString(),
          },
        })),
      });
      return pagamento;
    });
  }

  /** Pagamentos registrados (inclusive estornados), com quem registrou e quem estornou */
  async pagamentos(representanteId?: string) {
    const lista = await this.prisma.comissaoPagamento.findMany({
      where: representanteId ? { representanteId } : {},
      include: {
        representante: { select: { id: true, nome: true } },
        itens: { orderBy: { pedidoNumero: 'asc' } },
      },
      orderBy: [{ data: 'desc' }, { criadoEm: 'desc' }],
    });
    const ids = [
      ...new Set(lista.flatMap((p) => [p.registradoPorId, p.estornadoPorId]).filter(Boolean)),
    ] as string[];
    const usuarios = ids.length
      ? await this.prisma.usuario.findMany({
          where: { id: { in: ids } },
          select: { id: true, nome: true },
        })
      : [];
    const nome = (id: string | null) => usuarios.find((u) => u.id === id)?.nome ?? null;
    return lista.map((p) => ({
      ...p,
      valorTotal: Number(p.valorTotal),
      itens: p.itens.map((i) => ({
        ...i,
        valorVenda: Number(i.valorVenda),
        percentual: Number(i.percentual),
        valor: Number(i.valor),
      })),
      registradoPor: nome(p.registradoPorId),
      estornadoPor: nome(p.estornadoPorId),
    }));
  }

  /** Estorno (só administrador): comissões voltam a pendente; o pagamento fica no histórico */
  async estornar(pagamentoId: string, motivo: string, usuarioId: string) {
    const pagamento = await this.prisma.comissaoPagamento.findUnique({
      where: { id: pagamentoId },
      include: { comissoes: { select: { pedidoId: true } } },
    });
    if (!pagamento) throw new NotFoundException('Pagamento não encontrado');
    if (pagamento.estornadoEm) throw new BadRequestException('Este pagamento já foi estornado');

    return this.prisma.$transaction(async (tx) => {
      const estornado = await tx.comissaoPagamento.update({
        where: { id: pagamentoId },
        data: { estornadoEm: new Date(), estornadoPorId: usuarioId, motivoEstorno: motivo.trim() },
      });
      await tx.comissaoPedido.updateMany({
        where: { pagamentoId },
        data: { pagamentoId: null },
      });
      await tx.logAuditoria.createMany({
        data: pagamento.comissoes.map((c) => ({
          usuarioId,
          acao: 'ESTORNAR_COMISSAO',
          entidade: 'ComissaoPedido',
          entidadeId: c.pedidoId,
          detalhes: { pagamentoId, motivo: motivo.trim() },
        })),
      });
      return estornado;
    });
  }

  private log(usuarioId: string, acao: string, pedidoId: string, detalhes: object) {
    return this.prisma.logAuditoria.create({
      data: { usuarioId, acao, entidade: 'ComissaoPedido', entidadeId: pedidoId, detalhes },
    });
  }
}
