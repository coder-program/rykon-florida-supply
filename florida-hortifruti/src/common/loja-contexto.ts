import { AsyncLocalStorage } from 'node:async_hooks';
import { ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

// Isolamento entre lojas: toda consulta às tabelas abaixo recebe o filtro da loja da
// requisição aqui, num lugar só (PrismaService), em vez de cada serviço lembrar de filtrar.
export const MODELOS_POR_LOJA = new Set<string>([
  'Cliente',
  'ContatoCliente',
  'PrecoCliente',
  'HistoricoPreco',
  'NotificacaoCliente',
  'Categoria',
  'Produto',
  'Fornecedor',
  'LoteProduto',
  'MovimentacaoEstoque',
  'MovimentacaoEstoqueLote',
  'CompraEstoque',
  'ItemCompraEstoque',
  'Pedido',
  'ItemPedido',
  'ItemPedidoLote',
  'PagamentoPedido',
  'PerdaDevolucao',
  'SolicitacaoAlteracaoPedido',
  'ComissaoPedido',
  'ComissaoPagamento',
  'MetaValor',
  'MetaAbatimento',
  'MetaDiaSemMeta',
  'Investimento',
  'DevolucaoInvestimento',
  'CategoriaDespesa',
  'CentroCusto',
  'Despesa',
  'ParcelaDespesa',
  'ItemDespesa',
  'ContaBancaria',
  'TransferenciaBancaria',
  'Conciliacao',
  // Devoluções e históricos (comissões, contas a pagar) ficam no log: também é por loja
  'LogAuditoria',
]);

/** lojaIds: lojas que a requisição enxerga; lojaAtual: onde grava (null = "Todas", só leitura) */
export type ContextoLoja = { lojaIds: string[]; lojaAtual: string | null } | { sistema: true };

const armazem = new AsyncLocalStorage<ContextoLoja>();

export function comContextoLoja<T>(ctx: ContextoLoja, fn: () => T): T {
  return armazem.run(ctx, fn);
}

/**
 * Rotinas sem usuário (links públicos com token, permissões): enxergam todas as lojas.
 * Aguarda dentro do contexto: a consulta do Prisma só roda quando alguém dá await nela
 */
export function semLoja<T>(fn: () => T | PromiseLike<T>): Promise<T> {
  return armazem.run({ sistema: true }, async () => await fn());
}

export function contextoLoja(): ContextoLoja | undefined {
  return armazem.getStore();
}

/** Loja onde a requisição grava; null fora de requisição ou em "Todas" */
export function lojaAtual(): string | null {
  const ctx = armazem.getStore();
  return ctx && 'lojaIds' in ctx ? ctx.lojaAtual : null;
}

// Campo de relação -> modelo de destino, para achar creates aninhados (pedido com itens)
const relacoes = new Map<string, Map<string, string>>(
  Prisma.dmmf.datamodel.models.map((m) => [
    m.name,
    new Map(m.fields.filter((f) => f.kind === 'object').map((f) => [f.name, f.type])),
  ]),
);

const LEITURAS_E_FILTROS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'delete',
  'deleteMany',
  'upsert',
]);

const lista = <T>(v: T | T[] | undefined): T[] =>
  v === undefined ? [] : Array.isArray(v) ? v : [v];

/** Ajusta (no lugar) os args de uma operação do Prisma para a loja do contexto */
export function aplicarLoja(
  params: { model?: string; action: string; args?: any },
  ctx: ContextoLoja | undefined = armazem.getStore(),
) {
  const { model, action } = params;
  if (!model) return;

  if (!MODELOS_POR_LOJA.has(model)) {
    // Tabela compartilhada, mas um create aninhado pode levar registros de loja
    if (ctx && 'lojaIds' in ctx) percorrerEscrita(model, params.args, ctx);
    return;
  }

  if (!ctx) {
    // Sem contexto não há como saber a loja: falha em vez de devolver tudo
    throw new Error(`Acesso a ${model} sem loja definida (use semLoja em rotinas do sistema)`);
  }
  if ('sistema' in ctx) return;

  params.args ??= {};
  if (LEITURAS_E_FILTROS.has(action)) {
    const filtro = ctx.lojaAtual ?? { in: ctx.lojaIds };
    const where = params.args.where ?? {};
    params.args.where = { ...where, AND: [...lista(where.AND), { lojaId: filtro }] };
  }
  if (action === 'create' || action === 'createMany') {
    for (const d of lista(params.args.data)) preencherLoja(model, d, ctx);
  }
  if (action === 'upsert') {
    preencherLoja(model, params.args.create, ctx);
    percorrerEscrita(model, { data: params.args.update }, ctx);
  }
  if (action === 'update' || action === 'updateMany') {
    percorrerEscrita(model, params.args, ctx);
  }
}

/** Rotinas agendadas: roda uma vez em cada loja ativa, cada uma com a sua loja no contexto */
export async function emCadaLoja(
  prisma: { loja: { findMany(args: any): Promise<{ id: string }[]> } },
  fn: () => Promise<unknown>,
) {
  const lojas = await prisma.loja.findMany({ where: { ativo: true }, select: { id: true } });
  for (const { id } of lojas) await comContextoLoja({ lojaIds: [id], lojaAtual: id }, fn);
}

/** Loja onde a requisição grava, para chaves únicas por loja (ex.: upsert por data) */
export function lojaDaGravacao(): string {
  const ctx = armazem.getStore();
  if (!ctx || !('lojaIds' in ctx)) throw new Error('Gravação sem loja definida');
  return lojaParaGravar(ctx);
}

function lojaParaGravar(ctx: { lojaAtual: string | null }) {
  if (!ctx.lojaAtual) throw new ForbiddenException('Selecione uma loja para gravar');
  return ctx.lojaAtual;
}

function preencherLoja(
  model: string,
  data: any,
  ctx: { lojaIds: string[]; lojaAtual: string | null },
) {
  if (!data) return;
  const loja = lojaParaGravar(ctx);
  if (data.lojaId !== undefined && data.lojaId !== loja) {
    throw new ForbiddenException('Registro de outra loja');
  }
  data.lojaId = loja;
  percorrerEscrita(model, { data }, ctx);
}

// Creates aninhados (ex.: pedido.create com itens.create) também recebem a loja
function percorrerEscrita(
  model: string,
  args: any,
  ctx: { lojaIds: string[]; lojaAtual: string | null },
) {
  const data = args?.data;
  if (!data || typeof data !== 'object') return;
  for (const d of lista(data)) {
    if (MODELOS_POR_LOJA.has(model) && d.lojaId !== undefined && d.lojaId !== ctx.lojaAtual) {
      throw new ForbiddenException('Não é possível mover o registro para outra loja');
    }
    for (const [campo, destino] of relacoes.get(model) ?? []) {
      const op = d[campo];
      if (!op || typeof op !== 'object') continue;
      const escopo = MODELOS_POR_LOJA.has(destino);
      const criar = (x: any) =>
        escopo ? preencherLoja(destino, x, ctx) : percorrerEscrita(destino, { data: x }, ctx);
      lista(op.create).forEach(criar);
      lista(op.createMany?.data).forEach(criar);
      lista(op.connectOrCreate).forEach((c: any) => criar(c.create));
      lista(op.upsert).forEach((u: any) => {
        criar(u.create);
        percorrerEscrita(destino, { data: u.update }, ctx);
      });
      lista(op.update).forEach((u: any) => percorrerEscrita(destino, { data: u.data ?? u }, ctx));
    }
  }
}
