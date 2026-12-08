import { Fragment, useState, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import {
  DollarSign,
  AlertCircle,
  Clock,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  FileSpreadsheet,
  FileText,
  Wallet,
  CalendarDays,
  Layers,
  Percent,
  ArrowLeftRight,
  BarChart3,
  Landmark,
} from 'lucide-react'
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'
import ExcelJS from 'exceljs'
import { api } from '../lib/api'
import { useAuth } from '../contexts/useAuth'
import {
  formatBRL,
  formatDate,
  formatDiaUTC,
  FORMA_PAGAMENTO_LABEL,
  FORMAS_PAGAMENTO,
  PAGO_PARCIAL_COLOR,
  pagoParcialmente,
} from '../lib/utils'
import { PageHeader } from '../components/ui/PageHeader'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Input, Select } from '../components/ui/Input'
import { AvisosCobranca } from './AvisosCobranca'
import { ComissoesPage } from './ComissoesPage'
import { veComissoes } from '../lib/permissoes'
import { KpiCard } from './financeiro/comum'
import { ContasPagarAba } from './financeiro/ContasPagarAba'
import { GastosAba } from './financeiro/GastosAba'
import { FluxoCaixaAba } from './financeiro/FluxoCaixaAba'
import { ResumoAba } from './financeiro/ResumoAba'
import { ContasBancariasAba } from './financeiro/ContasBancariasAba'
import {
  RegistrarPagamentoModal,
  type PedidoPagamento,
} from '../components/RegistrarPagamentoModal'
import { Paginacao } from '../components/ui/Paginacao'
import { usePaginado } from '../lib/usePaginado'

const SITUACAO_CONFIG: Record<string, { label: string; badge: string; row: string }> = {
  PAGO: { label: 'Pago', badge: 'bg-green-100 text-green-700', row: '' },
  EM_ABERTO: { label: 'Em aberto', badge: 'bg-blue-100 text-blue-700', row: '' },
  A_VENCER: { label: 'A vencer (7d)', badge: 'bg-yellow-100 text-yellow-800', row: 'bg-yellow-50' },
  VENCIDO: { label: 'Vencido', badge: 'bg-red-100 text-red-700', row: 'bg-red-50' },
}

function situacaoTexto(c: any) {
  const label = SITUACAO_CONFIG[c.situacaoCalculada]?.label ?? c.situacaoCalculada
  return pagoParcialmente(c) ? `${label} (pago parcialmente)` : label
}

const PERIODOS = [
  { label: 'Hoje', value: 'hoje' },
  { label: 'Últimos 7d', value: '7d' },
  { label: 'Últimos 30d', value: '30d' },
  { label: 'Este mês', value: 'mes' },
]

function getPeriodoDates(p: string) {
  const hoje = new Date()
  const fmt = (d: Date) => d.toISOString().split('T')[0]
  if (p === 'hoje') return { dataInicio: fmt(hoje), dataFim: fmt(hoje) }
  if (p === '7d') {
    const i = new Date(hoje)
    i.setDate(hoje.getDate() - 7)
    return { dataInicio: fmt(i), dataFim: fmt(hoje) }
  }
  if (p === '30d') {
    const i = new Date(hoje)
    i.setDate(hoje.getDate() - 30)
    return { dataInicio: fmt(i), dataFim: fmt(hoje) }
  }
  // mes
  const i = new Date(hoje.getFullYear(), hoje.getMonth(), 1)
  return { dataInicio: fmt(i), dataFim: fmt(hoje) }
}

function ContasAReceber() {
  const qc = useQueryClient()
  // Supervisor vê e registra pagamentos; reabrir (estornar) fica com o financeiro
  const { isFinanceiro } = useAuth()
  const [periodo, setPeriodo] = useState('mes')
  const [filtroSituacao, setFiltroSituacao] = useState('')
  const [filtroForma, setFiltroForma] = useState('')
  const [busca, setBusca] = useState('')
  const [filtroVendedor, setFiltroVendedor] = useState('')
  const [vencDe, setVencDe] = useState('')
  const [vencAte, setVencAte] = useState('')
  const [expandido, setExpandido] = useState<string | null>(null)
  const datas = getPeriodoDates(periodo)

  const { data: resumo, isLoading: loadingResumo } = useQuery({
    queryKey: ['financeiro-resumo', periodo],
    queryFn: () => api.get('/financeiro/resumo', { params: datas }).then((r) => r.data),
  })

  const { data: todasContas = [], isLoading: loadingContas } = useQuery({
    queryKey: ['contas-a-receber', filtroSituacao, filtroForma],
    queryFn: () =>
      api
        .get('/financeiro/contas-a-receber', {
          params: {
            ...(filtroSituacao ? { situacao: filtroSituacao } : {}),
            ...(filtroForma ? { formaPagamento: filtroForma } : {}),
          },
        })
        .then((r) => r.data),
  })

  // Busca e filtros extras na lista já carregada (a API devolve todas as contas)
  const vendedoresContas = [
    ...new Set((todasContas as any[]).map((c) => c.vendedor?.nome).filter(Boolean)),
  ].sort() as string[]
  const termo = busca.trim().toLowerCase()
  const contas = (todasContas as any[]).filter((c) => {
    if (filtroVendedor && c.vendedor?.nome !== filtroVendedor) return false
    // Vencimento é meia-noite UTC: o dia é a parte da data, sem fuso (o mesmo que a tela mostra)
    const venc = c.dataVencimento ? new Date(c.dataVencimento).toISOString().slice(0, 10) : ''
    if (vencDe && (!venc || venc < vencDe)) return false
    if (vencAte && (!venc || venc > vencAte)) return false
    if (!termo) return true
    return [
      c.cliente?.razaoSocialOuNome,
      c.cliente?.nomeFantasia,
      c.vendedor?.nome,
      String(c.numero ?? ''),
      String(c.numero ?? '').padStart(6, '0'),
    ].some((v) => v && String(v).toLowerCase().includes(termo))
  })

  const pag = usePaginado(contas)

  // Conta aberta no modal de pagamento (pede a data em que o cliente pagou)
  const [pagando, setPagando] = useState<PedidoPagamento | null>(null)

  const reabrir = useMutation({
    mutationFn: (v: { pedidoId: string; motivo: string }) =>
      api.post(`/financeiro/reabrir/${v.pedidoId}`, { motivo: v.motivo }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['contas-a-receber'] })
      qc.invalidateQueries({ queryKey: ['financeiro-resumo'] })
    },
  })

  // Estorno do recebimento: o motivo fica no histórico com quem estornou, dia e hora
  function pedirReabrir(pedidoId: string) {
    const motivo = window.prompt('Motivo do estorno (a conta volta para em aberto):')?.trim()
    if (motivo) reabrir.mutate({ pedidoId, motivo })
  }

  function formatarDataArquivo() {
    return new Date().toISOString().slice(0, 10)
  }

  async function exportarExcel() {
    const linhas = contas.map((c: any) => ({
      Pedido: `#${String(c.numero ?? '').padStart(6, '0')}`,
      Cliente: c.cliente?.razaoSocialOuNome ?? '',
      Vendedor: c.vendedor?.nome ?? '',
      Forma: FORMA_PAGAMENTO_LABEL[c.formaPagamento] ?? c.formaPagamento,
      Vencimento: c.dataVencimento ? formatDiaUTC(c.dataVencimento) : '',
      Situacao: situacaoTexto(c),
      Valor: Number(c.totalFinal ?? 0),
    }))

    const workbook = new ExcelJS.Workbook()
    const worksheet = workbook.addWorksheet('Financeiro')
    worksheet.columns = [
      { header: 'Pedido', key: 'Pedido', width: 16 },
      { header: 'Cliente', key: 'Cliente', width: 26 },
      { header: 'Vendedor', key: 'Vendedor', width: 20 },
      { header: 'Forma', key: 'Forma', width: 18 },
      { header: 'Vencimento', key: 'Vencimento', width: 14 },
      { header: 'Situacao', key: 'Situacao', width: 20 },
      { header: 'Valor', key: 'Valor', width: 16 },
    ]
    worksheet.addRows(linhas)

    const buffer = await workbook.xlsx.writeBuffer()
    const blob = new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `financeiro-${formatarDataArquivo()}.xlsx`
    link.click()
    URL.revokeObjectURL(url)
  }

  function exportarPdf() {
    const doc = new jsPDF({ orientation: 'landscape' })
    doc.setFontSize(14)
    doc.text('Relatório Financeiro', 14, 14)
    doc.setFontSize(10)
    doc.text(`Gerado em ${new Date().toLocaleString('pt-BR')}`, 14, 20)

    autoTable(doc, {
      startY: 26,
      head: [['Pedido', 'Cliente', 'Vendedor', 'Forma', 'Vencimento', 'Situação', 'Valor']],
      body: contas.map((c: any) => [
        `#${String(c.numero ?? '').padStart(6, '0')}`,
        c.cliente?.razaoSocialOuNome ?? '',
        c.vendedor?.nome ?? '',
        FORMA_PAGAMENTO_LABEL[c.formaPagamento] ?? c.formaPagamento,
        c.dataVencimento ? formatDiaUTC(c.dataVencimento) : '',
        situacaoTexto(c),
        formatBRL(c.totalFinal),
      ]),
      styles: { fontSize: 8, cellPadding: 2 },
      headStyles: { fillColor: [22, 163, 74] },
      margin: { left: 10, right: 10 },
    })

    doc.save(`financeiro-${formatarDataArquivo()}.pdf`)
  }

  return (
    <div>
      <div className="flex flex-wrap justify-end gap-2 px-4 pt-4 md:px-6">
        {
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex gap-1 bg-gray-100 p-1 rounded-lg">
              {PERIODOS.map((p) => (
                <button
                  key={p.value}
                  onClick={() => setPeriodo(p.value)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${
                    periodo === p.value
                      ? 'bg-white text-gray-900 shadow-sm'
                      : 'text-gray-500 hover:text-gray-700'
                  }`}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <Button variant="secondary" onClick={exportarExcel} disabled={contas.length === 0}>
              <FileSpreadsheet className="w-4 h-4" /> Excel
            </Button>
            <Button variant="secondary" onClick={exportarPdf} disabled={contas.length === 0}>
              <FileText className="w-4 h-4" /> PDF
            </Button>
          </div>
        }
      </div>

      <div className="space-y-6 p-4 md:p-6">
        {/* KPIs */}
        {loadingResumo ? (
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            {[...Array(5)].map((_, i) => (
              <div key={i} className="h-24 bg-gray-100 rounded-xl animate-pulse" />
            ))}
          </div>
        ) : (
          // Ordem pedida: Recebido > A vencer > Vencidos > Em aberto > Total a receber
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
            <KpiCard
              label={`Recebido (${PERIODOS.find((p) => p.value === periodo)?.label})`}
              value={formatBRL(resumo?.recebido?.total ?? 0)}
              sub={`${resumo?.recebido?.qtd ?? 0} pedido(s)`}
              icon={CheckCircle2}
              color="bg-green-100 text-green-600"
            />
            <KpiCard
              label="A vencer (7 dias)"
              value={formatBRL(resumo?.aVencer7dias?.total ?? 0)}
              sub={`${resumo?.aVencer7dias?.qtd ?? 0} pedido(s)`}
              icon={Clock}
              color="bg-yellow-100 text-yellow-600"
            />
            <KpiCard
              label="Vencidos"
              value={formatBRL(resumo?.vencido?.total ?? 0)}
              sub={`${resumo?.vencido?.qtd ?? 0} pedido(s)`}
              icon={AlertCircle}
              color="bg-red-100 text-red-600"
            />
            <KpiCard
              label="Em aberto"
              value={formatBRL(resumo?.emAberto?.total ?? 0)}
              sub={`${resumo?.emAberto?.qtd ?? 0} pedido(s)`}
              icon={DollarSign}
              color="bg-blue-100 text-blue-600"
            />
            <KpiCard
              label="Total a receber"
              value={formatBRL(resumo?.totalReceber?.total ?? 0)}
              sub={`${resumo?.totalReceber?.qtd ?? 0} pedido(s)`}
              icon={Wallet}
              color="bg-emerald-100 text-emerald-700"
            />
          </div>
        )}

        {/* Filtros */}
        <div className="flex gap-3 flex-wrap items-end">
          <div className="w-full sm:w-72">
            <Input
              type="search"
              aria-label="Pesquisar"
              placeholder="Pesquisar cliente, nº do pedido ou vendedor"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-48">
            <Select value={filtroVendedor} onChange={(e) => setFiltroVendedor(e.target.value)}>
              <option value="">Todos os vendedores</option>
              {vendedoresContas.map((nome) => (
                <option key={nome} value={nome}>
                  {nome}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-full sm:w-40">
            <Input
              type="date"
              aria-label="Vencimento de"
              title="Vencimento de"
              value={vencDe}
              onChange={(e) => setVencDe(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-40">
            <Input
              type="date"
              aria-label="Vencimento até"
              title="Vencimento até"
              value={vencAte}
              onChange={(e) => setVencAte(e.target.value)}
            />
          </div>
          <div className="w-full sm:w-48">
            <Select value={filtroSituacao} onChange={(e) => setFiltroSituacao(e.target.value)}>
              <option value="">Todas as situações</option>
              <option value="A_VENCER">A vencer (7d)</option>
              <option value="VENCIDO">Vencidos</option>
              <option value="EM_ABERTO">Em aberto</option>
              <option value="A_RECEBER">Total a receber</option>
              <option value="PAGO_PARCIAL">Pago parcialmente</option>
              <option value="PAGO">Pagos</option>
            </Select>
          </div>
          <div className="w-full sm:w-48">
            <Select value={filtroForma} onChange={(e) => setFiltroForma(e.target.value)}>
              <option value="">Todas as formas</option>
              {[...FORMAS_PAGAMENTO, 'OUTROS'].map((f) => (
                <option key={f} value={f}>
                  {FORMA_PAGAMENTO_LABEL[f]}
                  {f === 'OUTROS' ? ' (antigos)' : ''}
                </option>
              ))}
            </Select>
          </div>
        </div>

        <div className="space-y-3 md:hidden">
          {loadingContas && (
            <p className="brand-loading py-8 text-center text-sm text-gray-400">Carregando...</p>
          )}
          {!loadingContas && contas.length === 0 && (
            <p className="py-8 text-center text-sm text-gray-400">Nenhuma conta encontrada</p>
          )}
          {pag.itens.map((c: any) => {
            const sit = SITUACAO_CONFIG[c.situacaoCalculada] ?? SITUACAO_CONFIG['EM_ABERTO']
            return (
              <div
                key={c.id}
                className={`rounded-xl border border-gray-200 bg-white p-4 ${sit.row}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="font-semibold text-gray-900">{c.cliente?.razaoSocialOuNome}</p>
                    <p className="text-xs text-gray-400">
                      #{String(c.numero).padStart(6, '0')} · {formatDate(c.data)}
                    </p>
                  </div>
                  <p className="text-sm font-semibold">{formatBRL(c.totalFinal)}</p>
                </div>
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <Badge className={sit.badge}>{sit.label}</Badge>
                  {pagoParcialmente(c) && (
                    <Badge className={PAGO_PARCIAL_COLOR}>Pago parcialmente</Badge>
                  )}
                  <span className="text-xs text-gray-500">
                    {FORMA_PAGAMENTO_LABEL[c.formaPagamento] ?? c.formaPagamento}
                  </span>
                </div>
                <div className="mt-3">
                  {c.situacaoCalculada !== 'PAGO' ? (
                    <Button size="sm" onClick={() => setPagando(c)}>
                      Pago
                    </Button>
                  ) : isFinanceiro ? (
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        pedirReabrir(c.id)
                      }}
                      disabled={reabrir.isPending}
                    >
                      Reabrir
                    </Button>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>

        {/* Tabela de contas */}
        <div className="hidden overflow-hidden rounded-xl border border-gray-200 bg-white md:block">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[800px] text-sm">
              <thead className="bg-gray-50 border-b border-gray-200">
                <tr>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Pedido</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">Cliente</th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">
                    Vendedor
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">
                    Pagamento
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">
                    Vencimento
                  </th>
                  <th className="text-left px-4 py-3 text-xs font-medium text-gray-500">
                    Situação
                  </th>
                  <th className="text-right px-4 py-3 text-xs font-medium text-gray-500">Valor</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {loadingContas && (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-gray-400">
                      Carregando...
                    </td>
                  </tr>
                )}
                {!loadingContas && contas.length === 0 && (
                  <tr>
                    <td colSpan={8} className="text-center py-8 text-gray-400">
                      Nenhuma conta encontrada
                    </td>
                  </tr>
                )}
                {pag.itens.map((c: any) => {
                  const sit = SITUACAO_CONFIG[c.situacaoCalculada] ?? SITUACAO_CONFIG['EM_ABERTO']
                  const aberto = expandido === c.id
                  return (
                    <Fragment key={c.id}>
                      <tr className={`hover:brightness-95 transition ${sit.row}`}>
                        <td className="px-4 py-3">
                          <p className="font-mono text-xs text-gray-500">
                            #{String(c.numero).padStart(6, '0')}
                          </p>
                          <p className="text-xs text-gray-400">{formatDate(c.data)}</p>
                        </td>
                        <td className="px-4 py-3 max-w-40">
                          <p className="font-medium text-gray-900 truncate">
                            {c.cliente?.razaoSocialOuNome}
                          </p>
                          {c.cliente?.nomeFantasia && (
                            <p className="text-xs text-gray-400 truncate">
                              {c.cliente.nomeFantasia}
                            </p>
                          )}
                        </td>
                        <td className="px-4 py-3 text-gray-600 text-xs">{c.vendedor?.nome}</td>
                        <td className="px-4 py-3 text-gray-600 text-xs">
                          {FORMA_PAGAMENTO_LABEL[c.formaPagamento] ?? c.formaPagamento}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          {c.dataVencimento ? (
                            <span
                              className={
                                c.situacaoCalculada === 'VENCIDO'
                                  ? 'text-red-600 font-semibold'
                                  : 'text-gray-600'
                              }
                            >
                              {formatDiaUTC(c.dataVencimento)}
                            </span>
                          ) : (
                            <span className="text-gray-300">—</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge className={sit.badge}>{sit.label}</Badge>
                          {pagoParcialmente(c) && (
                            <Badge className={PAGO_PARCIAL_COLOR}>Pago parcialmente</Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right font-semibold text-gray-900">
                          {formatBRL(c.totalFinal)}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-1 justify-end">
                            {c.situacaoCalculada !== 'PAGO' ? (
                              <Button size="sm" variant="primary" onClick={() => setPagando(c)}>
                                Pago
                              </Button>
                            ) : (
                              <Button
                                size="sm"
                                variant="secondary"
                                onClick={() => {
                                  pedirReabrir(c.id)
                                }}
                                disabled={reabrir.isPending}
                              >
                                Reabrir
                              </Button>
                            )}
                            <button
                              onClick={() => setExpandido(aberto ? null : c.id)}
                              aria-label={aberto ? 'Ocultar detalhes' : 'Ver detalhes'}
                              aria-expanded={aberto}
                              className="p-1.5 text-gray-400 hover:text-gray-700 rounded"
                            >
                              {aberto ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>
                          </div>
                        </td>
                      </tr>
                      {aberto && (
                        <tr className={sit.row}>
                          <td colSpan={8} className="px-6 pb-4 pt-1">
                            <div className="text-xs text-gray-500 space-y-1 bg-white/70 rounded-lg p-3 border border-gray-100">
                              <div className="grid grid-cols-3 gap-4">
                                <div>
                                  <span className="text-gray-400">Subtotal:</span>{' '}
                                  {formatBRL(c.subtotal)}
                                </div>
                                {Number(c.valorFrete) > 0 && (
                                  <div>
                                    <span className="text-gray-400">Frete:</span>{' '}
                                    {formatBRL(c.valorFrete)}
                                  </div>
                                )}
                                {Number(c.descontoValor) > 0 && (
                                  <div>
                                    <span className="text-gray-400">Desconto:</span> -
                                    {formatBRL(c.descontoValor)}
                                  </div>
                                )}
                                <div>
                                  <span className="text-gray-400">NF:</span>{' '}
                                  {c.necessitaNF ? '✅ Sim' : 'Não'}
                                </div>
                                {c.condicaoNegociada && (
                                  <div>
                                    <span className="text-gray-400">Condição:</span>{' '}
                                    {c.condicaoNegociada}
                                  </div>
                                )}
                                {c.cliente?.telefone && (
                                  <div>
                                    <span className="text-gray-400">Tel cliente:</span>{' '}
                                    {c.cliente.telefone}
                                  </div>
                                )}
                              </div>
                              {c.observacoes && (
                                <p className="mt-2 text-gray-600 italic">"{c.observacoes}"</p>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  )
                })}
              </tbody>
            </table>
          </div>
          <Paginacao pagina={pag.pagina} total={pag.total} onChange={pag.setPagina} />

          {/* Totalizador */}
          {contas.length > 0 && (
            <div className="flex flex-col gap-2 border-t border-gray-200 bg-gray-50 px-4 py-3 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="text-gray-500">{contas.length} registro(s)</span>
              <div className="flex flex-col gap-1 sm:flex-row sm:gap-6">
                <span className="text-gray-500">
                  Em aberto:{' '}
                  <strong className="text-gray-900">
                    {formatBRL(
                      contas
                        .filter((c: any) => c.situacaoCalculada !== 'PAGO')
                        .reduce((s: number, c: any) => s + Number(c.totalFinal), 0),
                    )}
                  </strong>
                </span>
                <span className="text-gray-500">
                  Total:{' '}
                  <strong className="text-gray-900">
                    {formatBRL(contas.reduce((s: number, c: any) => s + Number(c.totalFinal), 0))}
                  </strong>
                </span>
              </div>
            </div>
          )}
        </div>

        <AvisosCobranca />
      </div>

      <RegistrarPagamentoModal pedido={pagando} onClose={() => setPagando(null)} />
    </div>
  )
}

type Aba = { id: string; label: string; subtitulo: string; icone: any; conteudo: () => ReactNode }

const emPainel = (conteudo: ReactNode) => <div className="p-4 md:p-6">{conteudo}</div>

export const ABAS_FINANCEIRO: Aba[] = [
  {
    id: 'receber',
    label: 'Contas a Receber',
    subtitulo: 'Pedidos, cobranças e recebimentos',
    icone: DollarSign,
    conteudo: () => <ContasAReceber />,
  },
  {
    id: 'pagar',
    label: 'Contas a Pagar',
    subtitulo: 'Vencimentos, parcelas e pagamentos',
    icone: CalendarDays,
    conteudo: () => emPainel(<ContasPagarAba />),
  },
  {
    id: 'gastos',
    label: 'Gastos Operacionais',
    subtitulo: 'Despesas por categoria e centro de custo',
    icone: Layers,
    conteudo: () => emPainel(<GastosAba />),
  },
  {
    id: 'comissoes',
    label: 'Comissões',
    subtitulo: 'Representantes, percentuais e pagamentos',
    icone: Percent,
    conteudo: () => <ComissoesPage embutido />,
  },
  {
    id: 'fluxo',
    label: 'Fluxo de Caixa',
    subtitulo: 'Entradas, saídas e saldo financeiro',
    icone: ArrowLeftRight,
    conteudo: () => emPainel(<FluxoCaixaAba />),
  },
  {
    id: 'contas',
    label: 'Contas Bancárias',
    subtitulo: 'Saldo por conta, consolidado e transferências',
    icone: Landmark,
    conteudo: () => emPainel(<ContasBancariasAba />),
  },
  {
    id: 'resumo',
    label: 'Resumo Financeiro',
    subtitulo: 'Indicadores e resultado consolidados',
    icone: BarChart3,
    conteudo: () => emPainel(<ResumoAba />),
  },
]

// Financeiro em abas (?aba=). As abas novas são só do administrador e do financeiro; o
// supervisor continua vendo apenas Contas a Receber, como antes
export function FinanceiroPage() {
  const { usuario } = useAuth()
  const [params, setParams] = useSearchParams()
  const abas = veComissoes(usuario?.papel) ? ABAS_FINANCEIRO : ABAS_FINANCEIRO.slice(0, 1)
  const aba = abas.find((a) => a.id === params.get('aba')) ?? abas[0]

  return (
    <div>
      <PageHeader title="Financeiro" subtitle={aba.subtitulo} />
      {abas.length > 1 && (
        <nav
          aria-label="Abas do financeiro"
          className="flex gap-2 overflow-x-auto border-b border-gray-200 bg-white px-4 py-3 md:px-6"
        >
          {abas.map(({ id, label, icone: Icone }) => (
            <button
              key={id}
              type="button"
              aria-current={id === aba.id ? 'page' : undefined}
              onClick={() => setParams(id === 'receber' ? {} : { aba: id })}
              className={`flex shrink-0 items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                id === aba.id
                  ? 'border-green-700 bg-green-700 text-white'
                  : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
              }`}
            >
              <Icone className="h-4 w-4" />
              {label}
            </button>
          ))}
        </nav>
      )}
      {aba.conteudo()}
    </div>
  )
}
