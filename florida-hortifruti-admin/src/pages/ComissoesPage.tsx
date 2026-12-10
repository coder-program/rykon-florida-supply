import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Clock, Coins, Eye } from 'lucide-react'
import { api } from '../lib/api'
import { ContaBancariaSelect, comConta } from '../components/ContaBancariaSelect'
import {
  cn,
  FORMA_PAGAMENTO_LABEL,
  FORMAS_PAGAMENTO,
  formatBRL,
  formatDate,
  formatDateTime,
  hojeISO,
} from '../lib/utils'
import {
  descreverHistorico,
  numeroPedido,
  STATUS_COMISSAO,
  taxaComissao,
  type HistoricoComissao,
  type LinhaComissao,
} from '../lib/comissoes'
import { usePaginado } from '../lib/usePaginado'
import { PageHeader } from '../components/ui/PageHeader'
import { TableScroll } from '../components/ui/TableScroll'
import { Paginacao } from '../components/ui/Paginacao'
import { Badge } from '../components/ui/Badge'
import { Button } from '../components/ui/Button'
import { Input, Select } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import { ComissaoPedido } from '../components/ComissaoPedido'

type Total = { valor: number; quantidade: number }
type Resposta = {
  itens: LinhaComissao[]
  resumo: {
    geradas: Total
    pagas: Total
    pendentes: Total
    aguardandoAprovacao: Total
    ajustes: Total
  }
}
type Representante = { id: string; nome: string }
type Pagamento = {
  id: string
  data: string
  valorTotal: number
  formaPagamento: string
  observacoes: string | null
  representante: { nome: string }
  registradoPor: string | null
  estornadoEm: string | null
  estornadoPor: string | null
  motivoEstorno: string | null
  itens: { id: string; pedidoNumero: number; valor: number }[]
}

const VISOES = [
  { id: 'comissoes', label: 'Comissões' },
  { id: 'representantes', label: 'Representantes' },
  { id: 'pagamentos', label: 'Pagamentos' },
] as const
type Visao = (typeof VISOES)[number]['id']

type TotaisRepresentante = {
  id: string
  nome: string
  geradas: Total
  pagas: Total
  pendentes: Total
  aguardando: Total
  ajustes: Total
}

// Geradas, pagas e pendentes por representante, no período filtrado
export function totaisPorRepresentante(itens: LinhaComissao[]): TotaisRepresentante[] {
  const vazio = () => ({ valor: 0, quantidade: 0 })
  const somar = (t: Total, v: number) => {
    t.valor = Math.round((t.valor + v) * 100) / 100
    t.quantidade++
  }
  const mapa = new Map<string, TotaisRepresentante>()
  for (const i of itens) {
    let r = mapa.get(i.representante.id)
    if (!r) {
      r = {
        ...i.representante,
        geradas: vazio(),
        pagas: vazio(),
        pendentes: vazio(),
        aguardando: vazio(),
        ajustes: vazio(),
      }
      mapa.set(i.representante.id, r)
    }
    if (i.status === 'AGUARDANDO_APROVACAO') {
      somar(r.aguardando, i.valor)
      continue
    }
    somar(r.geradas, i.valor)
    if (i.status === 'PENDENTE') somar(r.pendentes, i.valor)
    else somar(r.pagas, i.valor)
    if (i.status === 'AJUSTE_NECESSARIO') somar(r.ajustes, i.valor)
  }
  return [...mapa.values()].sort((a, b) => a.nome.localeCompare(b.nome))
}

const primeiroDoMes = () => `${hojeISO().slice(0, 8)}01`
const FILTRO_INICIAL = { inicio: primeiroDoMes(), fim: hojeISO(), representanteId: '', status: '' }

function mensagemErro(e: unknown) {
  const m = (e as any)?.response?.data?.message
  return Array.isArray(m) ? m.join(' ') : (m ?? 'Não foi possível concluir. Tente de novo.')
}

// Controle de comissões dos representantes: só administrador e administrativo/financeiro
// embutido: aba do Financeiro, que já mostra o título da página
export function ComissoesPage({ embutido = false }: { embutido?: boolean }) {
  const qc = useQueryClient()
  const [filtro, setFiltro] = useState(FILTRO_INICIAL)
  const [selecionadas, setSelecionadas] = useState<string[]>([])
  const [conta, setConta] = useState('')
  const [pagamento, setPagamento] = useState({
    data: hojeISO(),
    formaPagamento: 'PIX',
    observacoes: '',
  })
  const [detalhe, setDetalhe] = useState<LinhaComissao | null>(null)
  const [aviso, setAviso] = useState('')
  const [visao, setVisao] = useState<Visao>('comissoes')

  const params = Object.fromEntries(Object.entries(filtro).filter(([, v]) => v))
  const { data, isLoading } = useQuery<Resposta>({
    queryKey: ['comissoes', params],
    queryFn: () => api.get('/comissoes', { params }).then((r) => r.data),
  })
  const { data: representantes = [] } = useQuery<Representante[]>({
    queryKey: ['comissoes-representantes'],
    queryFn: () => api.get('/comissoes/representantes').then((r) => r.data),
  })
  const { data: historico = [] } = useQuery<HistoricoComissao[]>({
    queryKey: ['comissoes-historico'],
    queryFn: () => api.get('/comissoes/historico').then((r) => r.data),
  })
  const { data: pagamentos = [] } = useQuery<Pagamento[]>({
    queryKey: ['comissoes-pagamentos', filtro.representanteId],
    queryFn: () =>
      api
        .get('/comissoes/pagamentos', {
          params: filtro.representanteId ? { representanteId: filtro.representanteId } : {},
        })
        .then((r) => r.data),
  })

  const itens = data?.itens ?? []
  const pag = usePaginado(itens, 10)
  const escolhidas = itens.filter((i) => selecionadas.includes(i.id))
  const totalSelecionado = Math.round(escolhidas.reduce((a, i) => a + i.valor, 0) * 100) / 100

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ['comissoes'] })
    qc.invalidateQueries({ queryKey: ['comissoes-historico'] })
    qc.invalidateQueries({ queryKey: ['comissoes-pagamentos'] })
    qc.invalidateQueries({ queryKey: ['comissao-pedido'] })
  }
  const pagar = useMutation({
    mutationFn: () =>
      api.post('/comissoes/pagamentos', {
        representanteId: escolhidas[0].representante.id,
        comissaoIds: selecionadas,
        data: pagamento.data,
        formaPagamento: pagamento.formaPagamento,
        observacoes: pagamento.observacoes || undefined,
        ...comConta(conta),
      }),
    onSuccess: () => {
      setSelecionadas([])
      setPagamento({ data: hojeISO(), formaPagamento: 'PIX', observacoes: '' })
      atualizar()
    },
  })
  const estornar = useMutation({
    mutationFn: (v: { id: string; motivo: string }) =>
      api.post(`/comissoes/pagamentos/${v.id}/estornar`, { motivo: v.motivo }),
    onSuccess: atualizar,
  })

  // Só pendentes entram no pagamento, e todas do mesmo representante
  function alternar(linha: LinhaComissao) {
    setAviso('')
    if (selecionadas.includes(linha.id)) {
      setSelecionadas((s) => s.filter((id) => id !== linha.id))
      return
    }
    if (escolhidas.length && escolhidas[0].representante.id !== linha.representante.id) {
      setAviso(
        `O pagamento é de um representante por vez. Já há comissões de ${escolhidas[0].representante.nome} selecionadas.`,
      )
      return
    }
    setSelecionadas((s) => [...s, linha.id])
  }

  function pedirEstorno(p: Pagamento) {
    const motivo = window.prompt(
      `Motivo do estorno do pagamento de ${formatBRL(p.valorTotal)} (${p.representante.nome}). As comissões voltam para "Pendente" e o pagamento fica no histórico.`,
    )
    if (motivo?.trim()) estornar.mutate({ id: p.id, motivo: motivo.trim() })
  }

  const resumo = data?.resumo
  const cards = [
    {
      titulo: 'Total de comissões geradas',
      total: resumo?.geradas,
      extra: `${resumo?.geradas.quantidade ?? 0} vendas`,
      icone: Coins,
      cor: 'bg-green-50 text-green-800',
    },
    {
      titulo: 'Total pago',
      total: resumo?.pagas,
      extra: `${resumo?.pagas.quantidade ?? 0} comissões`,
      icone: CheckCircle2,
      cor: 'bg-green-50 text-green-800',
    },
    {
      titulo: 'Total pendente',
      total: resumo?.pendentes,
      extra: `${resumo?.pendentes.quantidade ?? 0} comissões`,
      icone: Clock,
      cor: 'bg-red-50 text-red-700',
    },
  ]

  return (
    <div>
      {!embutido && (
        <PageHeader
          title="Controle de Comissões"
          subtitle="Acompanhe, gerencie e registre os pagamentos das comissões dos representantes"
        />
      )}
      <div className="space-y-4 p-4 md:p-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
          {cards.map(({ titulo, total, extra, icone: Icone, cor }) => (
            <div key={titulo} className={cn('flex items-center gap-3 rounded-xl px-4 py-3', cor)}>
              <Icone className="h-7 w-7 shrink-0" />
              <div className="min-w-0 flex-1">
                <p className="text-sm font-medium">{titulo}</p>
                <p className="text-2xl font-bold">{formatBRL(total?.valor ?? 0)}</p>
              </div>
              <span className="self-end text-xs opacity-80">{extra}</span>
            </div>
          ))}
        </div>
        {resumo && (resumo.aguardandoAprovacao.quantidade > 0 || resumo.ajustes.quantidade > 0) && (
          <p className="text-xs text-gray-600">
            {resumo.aguardandoAprovacao.quantidade > 0 &&
              `${resumo.aguardandoAprovacao.quantidade} comissão(ões) aguardando aprovação do pedido (${formatBRL(resumo.aguardandoAprovacao.valor)}), fora do total a pagar. `}
            {resumo.ajustes.quantidade > 0 && (
              <span className="font-medium text-red-700">
                {resumo.ajustes.quantidade} comissão(ões) paga(s) precisam de ajuste.
              </span>
            )}
          </p>
        )}

        <div className="grid grid-cols-1 items-end gap-3 rounded-xl border border-gray-200 bg-white p-3 sm:grid-cols-2 lg:grid-cols-5">
          <Input
            label="Período: de"
            type="date"
            value={filtro.inicio}
            onChange={(e) => setFiltro((f) => ({ ...f, inicio: e.target.value }))}
          />
          <Input
            label="até"
            type="date"
            value={filtro.fim}
            onChange={(e) => setFiltro((f) => ({ ...f, fim: e.target.value }))}
          />
          <Select
            label="Representante"
            value={filtro.representanteId}
            onChange={(e) => {
              setSelecionadas([])
              setFiltro((f) => ({ ...f, representanteId: e.target.value }))
            }}
          >
            <option value="">Todos os representantes</option>
            {representantes.map((r) => (
              <option key={r.id} value={r.id}>
                {r.nome}
              </option>
            ))}
          </Select>
          <Select
            label="Status"
            value={filtro.status}
            onChange={(e) => setFiltro((f) => ({ ...f, status: e.target.value }))}
          >
            <option value="">Todos os status</option>
            {['PENDENTE', 'PAGA', 'AGUARDANDO_APROVACAO', 'AJUSTE_NECESSARIO'].map((s) => (
              <option key={s} value={s}>
                {STATUS_COMISSAO[s].label}
              </option>
            ))}
          </Select>
          <Button
            variant="secondary"
            onClick={() => {
              setSelecionadas([])
              setFiltro(FILTRO_INICIAL)
            }}
          >
            Limpar filtros
          </Button>
        </div>

        <div role="tablist" className="flex gap-1 border-b border-gray-200">
          {VISOES.map((v) => (
            <button
              key={v.id}
              type="button"
              role="tab"
              aria-selected={visao === v.id}
              onClick={() => setVisao(v.id)}
              className={cn(
                '-mb-px border-b-2 px-4 py-2 text-sm font-medium',
                visao === v.id
                  ? 'border-[#103B28] text-[#103B28]'
                  : 'border-transparent text-gray-500 hover:text-gray-800',
              )}
            >
              {v.label}
            </button>
          ))}
        </div>

        {visao === 'representantes' && (
          <TableScroll>
            <table className="min-w-full text-sm">
              <thead>
                <tr className="bg-[#103B28] text-left text-xs text-white">
                  <th className="px-3 py-2.5 font-medium">Representante</th>
                  <th className="px-3 py-2.5 text-right font-medium">Geradas</th>
                  <th className="px-3 py-2.5 text-right font-medium">Pagas</th>
                  <th className="px-3 py-2.5 text-right font-medium">Pendentes</th>
                  <th className="px-3 py-2.5 text-right font-medium">Aguardando aprovação</th>
                  <th className="px-3 py-2.5 font-medium">Ações</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {totaisPorRepresentante(itens).map((r) => (
                  <tr key={r.id}>
                    <td className="px-3 py-2 font-medium text-gray-900">
                      {r.nome}
                      {r.ajustes.quantidade > 0 && (
                        <span className="ml-2 text-xs text-red-700">
                          {r.ajustes.quantidade} precisa(m) de ajuste
                        </span>
                      )}
                    </td>
                    {[r.geradas, r.pagas, r.pendentes, r.aguardando].map((t, n) => (
                      <td key={n} className="px-3 py-2 text-right whitespace-nowrap">
                        <span
                          className={cn('font-semibold', n === 2 && t.valor > 0 && 'text-red-700')}
                        >
                          {formatBRL(t.valor)}
                        </span>
                        <span className="ml-1 text-xs text-gray-500">({t.quantidade})</span>
                      </td>
                    ))}
                    <td className="px-3 py-2">
                      <Button
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setSelecionadas([])
                          setFiltro((f) => ({ ...f, representanteId: r.id }))
                          setVisao('comissoes')
                        }}
                      >
                        Ver comissões
                      </Button>
                    </td>
                  </tr>
                ))}
                {itens.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-3 py-6 text-center text-gray-400">
                      Nenhuma comissão neste filtro
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </TableScroll>
        )}

        {visao === 'comissoes' && (
          <>
            <p className="flex items-center gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              Pedidos cancelados ou rejeitados não geram comissão a pagar e não aparecem neste
              controle.
            </p>

            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm text-gray-600">
                {selecionadas.length > 0
                  ? `${selecionadas.length} comissão(ões) selecionada(s) de ${escolhidas[0]?.representante.nome}`
                  : 'Marque as comissões pendentes de um representante para pagar em lote'}
              </p>
              <p className="rounded-lg bg-green-50 px-3 py-1.5 text-sm text-green-900">
                Total selecionado: <span className="font-bold">{formatBRL(totalSelecionado)}</span>
              </p>
            </div>
            {aviso && <p className="text-sm text-amber-700">{aviso}</p>}

            {isLoading ? (
              <p className="text-sm text-gray-400">Carregando...</p>
            ) : (
              <TableScroll>
                <table className="min-w-full text-sm">
                  <thead>
                    <tr className="bg-[#103B28] text-left text-xs text-white">
                      <th className="px-3 py-2.5">
                        <span className="sr-only">Selecionar</span>
                      </th>
                      <th className="px-3 py-2.5 font-medium">Data da venda</th>
                      <th className="px-3 py-2.5 font-medium">Nº do pedido</th>
                      <th className="px-3 py-2.5 font-medium">Cliente</th>
                      <th className="px-3 py-2.5 text-right font-medium">Base (sem entrega)</th>
                      <th className="px-3 py-2.5 font-medium">Representante</th>
                      <th className="px-3 py-2.5 text-right font-medium">Comissão</th>
                      <th className="px-3 py-2.5 text-right font-medium">Valor da comissão</th>
                      <th className="px-3 py-2.5 font-medium">Status</th>
                      <th className="px-3 py-2.5 font-medium">Data do pagamento</th>
                      <th className="px-3 py-2.5 font-medium">Forma de pagamento</th>
                      <th className="px-3 py-2.5 font-medium">Ações</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {pag.itens.map((l) => (
                      <tr key={l.id} className={selecionadas.includes(l.id) ? 'bg-green-50' : ''}>
                        <td className="px-3 py-2">
                          {l.status === 'PENDENTE' && (
                            <input
                              type="checkbox"
                              aria-label={`Selecionar comissão do pedido ${numeroPedido(l.pedidoNumero)}`}
                              className="h-4 w-4 accent-green-600"
                              checked={selecionadas.includes(l.id)}
                              onChange={() => alternar(l)}
                            />
                          )}
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">{formatDate(l.dataVenda)}</td>
                        <td className="px-3 py-2 font-medium text-[#103B28]">
                          {numeroPedido(l.pedidoNumero)}
                        </td>
                        <td className="px-3 py-2">{l.cliente}</td>
                        <td className="px-3 py-2 text-right whitespace-nowrap">
                          {formatBRL(l.valorVenda)}
                        </td>
                        <td className="px-3 py-2">{l.representante.nome}</td>
                        <td className="px-3 py-2 text-right">{taxaComissao(l)}</td>
                        <td className="px-3 py-2 text-right font-semibold whitespace-nowrap">
                          {formatBRL(l.valor)}
                        </td>
                        <td className="px-3 py-2">
                          <Badge className={STATUS_COMISSAO[l.status]?.className}>
                            {STATUS_COMISSAO[l.status]?.label ?? l.status}
                          </Badge>
                        </td>
                        <td className="px-3 py-2 whitespace-nowrap">
                          {l.dataPagamento ? formatDate(l.dataPagamento) : '—'}
                        </td>
                        <td className="px-3 py-2">
                          {l.formaPagamento ? FORMA_PAGAMENTO_LABEL[l.formaPagamento] : '—'}
                        </td>
                        <td className="px-3 py-2">
                          <Button
                            size="sm"
                            variant="ghost"
                            title="Ver detalhes"
                            aria-label={`Detalhes da comissão do pedido ${numeroPedido(l.pedidoNumero)}`}
                            onClick={() => setDetalhe(l)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                    {itens.length === 0 && (
                      <tr>
                        <td colSpan={12} className="px-3 py-6 text-center text-gray-400">
                          Nenhuma comissão neste filtro
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </TableScroll>
            )}
            <Paginacao
              pagina={pag.pagina}
              total={pag.total}
              porPagina={10}
              onChange={pag.setPagina}
            />

            <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
              <form
                className="space-y-3 rounded-xl border border-gray-200 bg-white p-4"
                onSubmit={(e) => {
                  e.preventDefault()
                  if (selecionadas.length) pagar.mutate()
                }}
              >
                <p className="text-sm font-semibold text-gray-900">Registrar pagamento</p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <Input
                    label="Data do pagamento *"
                    type="date"
                    max={hojeISO()}
                    value={pagamento.data}
                    onChange={(e) => setPagamento((p) => ({ ...p, data: e.target.value }))}
                  />
                  <Select
                    label="Forma de pagamento *"
                    value={pagamento.formaPagamento}
                    onChange={(e) =>
                      setPagamento((p) => ({ ...p, formaPagamento: e.target.value }))
                    }
                  >
                    {FORMAS_PAGAMENTO.map((f) => (
                      <option key={f} value={f}>
                        {FORMA_PAGAMENTO_LABEL[f]}
                      </option>
                    ))}
                  </Select>
                  <div className="rounded-lg bg-green-50 px-3 py-2 text-center">
                    <p className="text-xs text-gray-600">Valor selecionado</p>
                    <p className="text-lg font-bold text-green-800">
                      {formatBRL(totalSelecionado)}
                    </p>
                  </div>
                </div>
                <ContaBancariaSelect value={conta} onChange={setConta} />
                <Input
                  label="Observações"
                  maxLength={500}
                  value={pagamento.observacoes}
                  onChange={(e) => setPagamento((p) => ({ ...p, observacoes: e.target.value }))}
                />
                {escolhidas.length > 0 && (
                  <p className="text-xs text-gray-500">
                    {escolhidas[0].representante.nome} · pedidos{' '}
                    {escolhidas.map((i) => numeroPedido(i.pedidoNumero)).join(', ')}
                  </p>
                )}
                {pagar.error && <p className="text-sm text-red-600">{mensagemErro(pagar.error)}</p>}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    disabled={!selecionadas.length}
                    onClick={() => setSelecionadas([])}
                  >
                    Cancelar
                  </Button>
                  <Button type="submit" disabled={!selecionadas.length || pagar.isPending}>
                    {pagar.isPending ? 'Registrando...' : 'Confirmar pagamento'}
                  </Button>
                </div>
              </form>

              <div className="rounded-xl border border-gray-200 bg-white p-4">
                <p className="mb-2 text-sm font-semibold text-gray-900">Histórico de alterações</p>
                {historico.length === 0 ? (
                  <p className="text-sm text-gray-400">Nenhuma alteração ainda</p>
                ) : (
                  <ul className="max-h-64 divide-y divide-gray-100 overflow-y-auto text-xs">
                    {historico.map((h) => (
                      <li key={h.id} className="grid grid-cols-[auto_auto_1fr] gap-x-3 py-2">
                        <span className="text-gray-500">{formatDateTime(h.data)}</span>
                        <span className="font-medium text-gray-700">{h.usuario ?? 'Sistema'}</span>
                        <span className="text-gray-800">{descreverHistorico(h)}</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </>
        )}

        {visao === 'pagamentos' && (
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="mb-2 text-sm font-semibold text-gray-900">Pagamentos registrados</p>
            {estornar.error && (
              <p className="mb-2 text-sm text-red-600">{mensagemErro(estornar.error)}</p>
            )}
            {pagamentos.length === 0 ? (
              <p className="text-sm text-gray-400">Nenhum pagamento registrado</p>
            ) : (
              <ul className="divide-y divide-gray-100 text-sm">
                {pagamentos.map((p) => (
                  <li
                    key={p.id}
                    className={cn(
                      'flex flex-wrap items-center justify-between gap-2 py-2',
                      p.estornadoEm && 'opacity-60',
                    )}
                  >
                    <div>
                      <p className="font-medium text-gray-900">
                        {formatDate(p.data)} · {p.representante.nome} · {formatBRL(p.valorTotal)} (
                        {FORMA_PAGAMENTO_LABEL[p.formaPagamento] ?? p.formaPagamento})
                      </p>
                      <p className="text-xs text-gray-500">
                        Pedidos {p.itens.map((i) => numeroPedido(i.pedidoNumero)).join(', ')}
                        {p.registradoPor ? ` · registrado por ${p.registradoPor}` : ''}
                        {p.observacoes ? ` · ${p.observacoes}` : ''}
                      </p>
                      {p.estornadoEm && (
                        <p className="text-xs text-red-700">
                          Estornado em {formatDate(p.estornadoEm)}
                          {p.estornadoPor ? ` por ${p.estornadoPor}` : ''}: {p.motivoEstorno}
                        </p>
                      )}
                    </div>
                    {!p.estornadoEm && (
                      <Button
                        size="sm"
                        variant="secondary"
                        disabled={estornar.isPending}
                        onClick={() => pedirEstorno(p)}
                      >
                        Estornar
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      <Modal
        open={!!detalhe}
        onClose={() => setDetalhe(null)}
        title={`Detalhes da Comissão — ${detalhe ? numeroPedido(detalhe.pedidoNumero) : ''}`}
        size="lg"
      >
        {detalhe && <ComissaoPedido pedidoId={detalhe.pedidoId} valorVenda={detalhe.valorVenda} />}
      </Modal>
    </div>
  )
}
