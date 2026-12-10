import { FORMA_PAGAMENTO_LABEL, formatBRL, formatDate } from './utils'

export const STATUS_COMISSAO: Record<string, { label: string; className: string }> = {
  AGUARDANDO_APROVACAO: { label: 'Aguardando aprovação', className: 'bg-blue-100 text-blue-700' },
  PENDENTE: { label: 'Pendente', className: 'bg-orange-100 text-orange-700' },
  PAGA: { label: 'Pago', className: 'bg-green-100 text-green-700' },
  AJUSTE_NECESSARIO: { label: 'Ajuste necessário', className: 'bg-red-100 text-red-700' },
  CANCELADA: { label: 'Cancelada', className: 'bg-gray-100 text-gray-600' },
}

export type LinhaComissao = {
  id: string
  pedidoId: string
  pedidoNumero: number
  dataVenda: string
  statusPedido: string
  statusPagamentoPedido: string
  cliente: string
  valorVenda: number
  representante: { id: string; nome: string; papel?: string; tambemMotorista?: boolean }
  percentual: number
  /** Comissão em valor fixo (R$); null = percentual */
  valorFixo?: number | null
  valor: number
  valorAtual: number
  status: string
  pagamentoId: string | null
  dataPagamento: string | null
  formaPagamento: string | null
}

export type HistoricoComissao = {
  id: string
  acao: string
  data: string
  usuario: string | null
  pedidoNumero?: number | null
  detalhes: any
}

export const pct = (n: number) =>
  `${Number(n).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}%`

/** Como a comissão foi definida: "4,50%" ou "R$ 25,00 (fixo)" */
export function taxaComissao(c: { percentual?: number; valorFixo?: number | null } | null) {
  return typeof c?.valorFixo === 'number'
    ? `${formatBRL(c.valorFixo)} (fixo)`
    : pct(c?.percentual ?? 0)
}

export const numeroPedido = (n: number) => `#${String(n).padStart(6, '0')}`

export function tipoRepresentante(r: { papel?: string; tambemMotorista?: boolean }) {
  if (r.papel === 'REVENDEDOR' && r.tambemMotorista) return 'Motorista comercial'
  return (
    {
      VENDEDOR: 'Vendedor',
      SUPERVISOR: 'Supervisor',
      MOTORISTA: 'Motorista',
      REVENDEDOR: 'Revendedor',
    }[r.papel ?? ''] ?? '—'
  )
}

/** Texto da alteração para o histórico (quem e quando ficam nas outras colunas) */
export function descreverHistorico(h: HistoricoComissao) {
  const d = h.detalhes ?? {}
  const doPedido = h.pedidoNumero ? ` do pedido ${numeroPedido(h.pedidoNumero)}` : ''
  switch (h.acao) {
    case 'VINCULAR_COMISSAO':
      return `Representante vinculado${doPedido}: ${d.depois?.representante} (${taxaComissao(d.depois)})`
    case 'ALTERAR_COMISSAO': {
      const partes: string[] = []
      if (d.antes?.representante !== d.depois?.representante) {
        partes.push(
          `Alterou o representante${doPedido} de ${d.antes?.representante} para ${d.depois?.representante}`,
        )
      }
      const fixo = typeof d.antes?.valorFixo === 'number' || typeof d.depois?.valorFixo === 'number'
      if (fixo && taxaComissao(d.antes) !== taxaComissao(d.depois)) {
        partes.push(
          `Alterou a comissão${doPedido} de ${taxaComissao(d.antes)} para ${taxaComissao(d.depois)}`,
        )
      } else if (!fixo && d.antes?.percentual !== d.depois?.percentual) {
        partes.push(
          `Alterou o percentual${doPedido} de ${pct(d.antes?.percentual)} para ${pct(d.depois?.percentual)}`,
        )
      }
      return partes.join('. ') || `Comissão alterada${doPedido}`
    }
    case 'REMOVER_COMISSAO':
      return `Comissão removida${doPedido} (era ${d.antes?.representante}, ${taxaComissao(d.antes)})`
    case 'PAGAR_COMISSAO':
      return `Pagamento da comissão${doPedido} registrado: ${formatBRL(d.valor ?? 0)} (${
        FORMA_PAGAMENTO_LABEL[d.formaPagamento] ?? d.formaPagamento
      }${d.data ? `, ${formatDate(d.data)}` : ''})`
    case 'ESTORNAR_COMISSAO':
      return `Pagamento da comissão${doPedido} estornado: ${d.motivo ?? ''}`
    default:
      return h.acao
  }
}
