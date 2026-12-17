import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

export function formatBRL(value: number | string) {
  return Number(value).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
}

/** Formata número como 1.200,00 (sem o prefixo R$) */
export function formatBRLInput(value: number | string) {
  if (value === '' || value === undefined || value === null) return ''
  const n = typeof value === 'string' ? parseBRLInput(value) : Number(value)
  if (Number.isNaN(n)) return ''
  return n.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
}

/** Converte "1.200,00" ou dígitos em número */
export function parseBRLInput(raw: string): number {
  const digits = raw.replace(/\D/g, '')
  if (!digits) return 0
  return Number(digits) / 100
}

export function formatDate(date: string | Date) {
  return new Date(date).toLocaleDateString('pt-BR')
}

/** Data guardada como meia-noite UTC (ex.: vencimento do pedido): no fuso do Brasil viraria o dia anterior */
export function formatDiaUTC(date: string | Date) {
  return new Date(date).toLocaleDateString('pt-BR', { timeZone: 'UTC' })
}

/** Dia de hoje (fuso do navegador) como YYYY-MM-DD, para inputs type="date" */
export function hojeISO() {
  return new Date().toLocaleDateString('en-CA')
}

/** Dia de uma data (fuso do navegador) como YYYY-MM-DD */
export function diaISO(date: string | Date) {
  return new Date(date).toLocaleDateString('en-CA')
}

export function formatDateTime(date: string | Date) {
  return new Date(date).toLocaleString('pt-BR')
}

export const STATUS_PEDIDO_LABEL: Record<string, string> = {
  AGUARDANDO_APROVACAO: 'Aguardando aprovação',
  APROVADO: 'Aprovado',
  REJEITADO: 'Rejeitado',
  EM_SEPARACAO: 'Pedido em Andamento',
  PRONTO_PARA_ENTREGA: 'Pronto para entrega',
  EM_ENTREGA: 'A caminho',
  ENTREGUE: 'Entregue',
  CANCELADO: 'Cancelado',
}

export function statusPedidoVisivel(p: {
  status: string
  aguardandoAlteracao?: boolean
  aguardandoAutorizacaoPreco?: boolean
}) {
  if (p.aguardandoAlteracao) {
    return { label: 'Aguardando alteração', className: 'bg-amber-100 text-amber-800' }
  }
  // Revendedor vendeu abaixo do preço sugerido: só segue com a autorização do administrador
  if (p.status === 'AGUARDANDO_APROVACAO' && p.aguardandoAutorizacaoPreco) {
    return { label: 'Aguardando autorização', className: 'bg-orange-100 text-orange-800' }
  }
  return {
    label: STATUS_PEDIDO_LABEL[p.status] ?? p.status,
    className: STATUS_PEDIDO_COLOR[p.status] ?? 'bg-gray-100 text-gray-700',
  }
}

export const STATUS_PEDIDO_COLOR: Record<string, string> = {
  AGUARDANDO_APROVACAO: 'bg-blue-100 text-blue-700',
  APROVADO: 'bg-green-100 text-green-700',
  REJEITADO: 'bg-red-100 text-red-700',
  EM_SEPARACAO: 'bg-purple-100 text-purple-700',
  PRONTO_PARA_ENTREGA: 'bg-indigo-100 text-indigo-700',
  EM_ENTREGA: 'bg-cyan-100 text-cyan-800',
  ENTREGUE: 'bg-emerald-100 text-emerald-700',
  CANCELADO: 'bg-red-100 text-red-700',
}

export const FORMA_PAGAMENTO_LABEL: Record<string, string> = {
  PIX: 'Pix',
  DINHEIRO: 'Dinheiro',
  FATURADO: 'Faturado',
  LINK_PAGAMENTO: 'Link de pagamento',
  CARTAO_CREDITO: 'Cartão de crédito',
  CARTAO_DEBITO: 'Cartão de débito',
  // Antigas: só aparecem em pedidos já registrados
  BOLETO: 'Boleto',
  OUTROS: 'Outros',
}

// Opções para escolher (a API recusa Boleto e Outros em registros novos)
export const FORMAS_PAGAMENTO = [
  'PIX',
  'DINHEIRO',
  'FATURADO',
  'LINK_PAGAMENTO',
  'CARTAO_CREDITO',
  'CARTAO_DEBITO',
] as const

export const STATUS_PAGAMENTO_COLOR: Record<string, string> = {
  PAGO: 'bg-green-100 text-green-700',
  EM_ABERTO: 'bg-yellow-100 text-yellow-700',
  VENCIDO: 'bg-red-100 text-red-700',
}

// Em aberto com algum pagamento registrado: mostra "Pago parcialmente" ao lado da situação
export const PAGO_PARCIAL_COLOR = 'bg-orange-100 text-orange-700'
export function pagoParcialmente(p: {
  statusPagamento?: string
  pagamentos?: { valor: number | string }[]
}) {
  return p.statusPagamento !== 'PAGO' && (p.pagamentos ?? []).some((x) => Number(x.valor) > 0)
}

// Unidade de venda do produto nos campos de quantidade e preço da entrada (padrão: caixa)
const UNIDADES_VENDA: Record<string, { nome: string; plural: string; sigla: string }> = {
  CAIXA: { nome: 'caixa', plural: 'caixas', sigla: 'cx' },
  KG: { nome: 'kg', plural: 'kg', sigla: 'kg' },
  UNIDADE: { nome: 'unidade', plural: 'unidades', sigla: 'un' },
  SACO: { nome: 'saco', plural: 'sacos', sigla: 'sc' },
  BANDEJA: { nome: 'bandeja', plural: 'bandejas', sigla: 'bdj' },
  DUZIA: { nome: 'dúzia', plural: 'dúzias', sigla: 'dz' },
}
export function unidadeVenda(u?: string | null) {
  return { ...(UNIDADES_VENDA[u ?? ''] ?? UNIDADES_VENDA.CAIXA), fracionada: u === 'KG' }
}

/** Quantidade de estoque sem arredondar: 12 ou 12,5 (produto vendido por kg) */
export function formatQtd(v: number | string | null | undefined) {
  return Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2, useGrouping: false })
}
