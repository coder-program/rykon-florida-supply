import { StatusPedido } from '@prisma/client';

// Aguardando aprovação ainda pode ser rejeitado: não entra em vendas, lucro e metas
export const STATUS_FORA_DAS_VENDAS: StatusPedido[] = [
  StatusPedido.CANCELADO,
  StatusPedido.REJEITADO,
  StatusPedido.AGUARDANDO_APROVACAO,
];

// O desconto é do pedido inteiro: cada item perde a mesma proporção do seu valor
export function valorComDesconto(
  valorTotal: unknown,
  pedido?: { subtotal?: unknown; descontoValor?: unknown } | null,
) {
  const subtotal = Number(pedido?.subtotal ?? 0);
  const desconto = Number(pedido?.descontoValor ?? 0);
  if (subtotal <= 0 || desconto <= 0) return Number(valorTotal ?? 0);
  return Number(valorTotal ?? 0) * Math.max(0, 1 - desconto / subtotal);
}
