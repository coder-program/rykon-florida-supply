import { StatusPedido } from '@prisma/client';

export type StatusComissao =
  'AGUARDANDO_APROVACAO' | 'PENDENTE' | 'PAGA' | 'CANCELADA' | 'AJUSTE_NECESSARIO';

/** Comissão sobre o valor final do pedido (já com desconto), em centavos exatos */
export function valorComissao(valorVenda: number, percentual: number) {
  return Math.round(valorVenda * percentual) / 100;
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
