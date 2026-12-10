import { StatusPedido } from '@prisma/client';

export type StatusComissao =
  'AGUARDANDO_APROVACAO' | 'PENDENTE' | 'PAGA' | 'CANCELADA' | 'AJUSTE_NECESSARIO';

/** Base da comissão: valor final dos produtos (já com desconto), sem a taxa de entrega */
export function baseComissao(pedido: { totalFinal: unknown; valorFrete?: unknown }) {
  const base = Number(pedido.totalFinal) - Number(pedido.valorFrete ?? 0);
  return Math.max(0, Math.round(base * 100) / 100);
}

/** Comissão sobre a base (valor dos produtos com desconto), em centavos exatos */
export function valorComissao(valorVenda: number, percentual: number) {
  return Math.round(valorVenda * percentual) / 100;
}

/** Valor da comissão do pedido: o fixo em reais, ou o percentual sobre a base */
export function valorDaComissaoPedido(
  c: { percentual: unknown; valorFixo?: unknown },
  pedido: { totalFinal: unknown; valorFrete?: unknown },
) {
  if (c.valorFixo !== null && c.valorFixo !== undefined) return Number(c.valorFixo);
  return valorComissao(baseComissao(pedido), Number(c.percentual));
}

/**
 * Status da comissão, independente do status de pagamento do cliente:
 * - aguardando aprovação do pedido: não entra no total a pagar;
 * - pedido aprovado em diante: pendente até ser paga;
 * - pedido rejeitado/cancelado: cancelada (nada a pagar);
 * - já paga e depois o pedido foi cancelado ou mudou de valor: precisa de ajuste
 *   (o pagamento continua no histórico; o administrador estorna se for o caso).
 */
export function statusComissao(
  statusPedido: StatusPedido,
  paga: boolean,
  valorPago?: number,
  valorAtual?: number,
): StatusComissao {
  const cancelado =
    statusPedido === StatusPedido.CANCELADO || statusPedido === StatusPedido.REJEITADO;
  if (paga) {
    const mudouValor =
      valorPago !== undefined &&
      valorAtual !== undefined &&
      Math.abs(valorPago - valorAtual) > 0.01;
    return cancelado || mudouValor ? 'AJUSTE_NECESSARIO' : 'PAGA';
  }
  if (cancelado) return 'CANCELADA';
  if (statusPedido === StatusPedido.AGUARDANDO_APROVACAO) return 'AGUARDANDO_APROVACAO';
  return 'PENDENTE';
}
