import { useState } from 'react'
import type { FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  AlertTriangle,
  Calendar,
  CalendarOff,
  ChevronRight,
  Coins,
  FileSpreadsheet,
  FileText,
  Target,
  Trash2,
  TrendingDown,
  TrendingUp,
  Percent,
} from 'lucide-react'
import { api } from '../lib/api'
import { cn, formatBRL } from '../lib/utils'
import { useAuth } from '../contexts/useAuth'
import { PageHeader } from '../components/ui/PageHeader'
import { Card, CardContent, CardHeader, CardTitle } from '../components/ui/Card'
import { Button } from '../components/ui/Button'
import { Input, MoneyInput } from '../components/ui/Input'
import { Modal } from '../components/ui/Modal'
import {
  VERDE_OK,
  VERMELHO,
  exportarRelatorioExcel,
  exportarRelatorioPdf,
  type Relatorio,
} from '../lib/relatorioMarca'

type DiaMeta = {
  data: string
  lucro: number
  temMeta: boolean
  motivoSemMeta?: 'DOMINGO' | 'SEM_META' | 'SEM_VALOR'
  motivo?: string | null
  base: number
  reajuste: number // correção mensal acumulada até o dia
  metaOriginal: number // base + reajuste
  acumulado: number
  meta: number
  falta: number
  saldo: number // o que o dia deixou: > 0 sobra (alívio), < 0 faltou
  atingida: boolean
  status: 'ATINGIDA' | 'COMPENSADA' | 'NAO_ATINGIDA' | null
  emAndamento: boolean
  abatimento: number
  marcadaBatida: boolean
  motivoAbatimento?: string | null
}

type MesResponse = {
  mes: string
  hoje: string
  dias: DiaMeta[]
  resumo: { diasComMeta: number; diasAtingidos: number; lucroTotal: number }
}

type HojeResponse = DiaMeta & { percentual: number }
type ValorMeta = { id: string; valor: number; vigenteDesde: string; taxaCorrecaoMensal: number }
type Suplementacao = {
  data: string
  valor: number
  motivo: string
  dataFinal: string | null
  emAndamento: boolean
  dias: number
  taxaMensal: number
  perdaEstimada: number
  valorReal: number
}
type SuplementacoesResponse = {
  hoje: string
  itens: Suplementacao[]
  resumo: { total: number; quantidade: number; perdaTotal: number; taxaAtual: number }
}
type DiaSemMeta = { data: string; motivo: string | null }

const SEMANA = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']

function dataCurta(data: string) {
  const [y, m, d] = data.split('-').map(Number)
  const semana = SEMANA[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')} · ${semana}`
}

function dataBR(data: string) {
  return data.split('-').reverse().join('/')
}

function nomeMes(mes: string) {
  const [y, m] = mes.split('-').map(Number)
  const nome = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
  return nome.charAt(0).toUpperCase() + nome.slice(1)
}

const MOTIVO_SEM_META: Record<string, string> = {
  DOMINGO: 'Domingo',
  SEM_META: 'Sem meta',
  SEM_VALOR: 'Meta não definida',
}

// Cores da identidade da Flórida, usadas só nos valores (fundo continua limpo)
const COR = {
  verdeEscuro: 'text-[#103B28]', // lucro realizado e metas atingidas
  verdeClaro: 'text-[#4E8A1E]', // saldos positivos e créditos
  vinho: 'text-[#6B1F38]', // meta ajustada
  laranja: 'text-[#D9540B]', // metas compensadas
  vermelho: 'text-red-600', // saldos negativos e metas não atingidas
}

const STATUS_META = {
  ATINGIDA: { label: 'Meta atingida', className: 'bg-[#103B28]/10 text-[#103B28]' },
  COMPENSADA: { label: 'Meta compensada', className: 'bg-[#D9540B]/10 text-[#D9540B]' },
  NAO_ATINGIDA: { label: 'Meta não atingida', className: 'bg-red-50 text-red-600' },
} as const

const pct = (n: number) => `${n.toLocaleString('pt-BR', { maximumFractionDigits: 2 })}%`

// Saldo: > 0 crédito (verde-claro), < 0 falta (vermelho)
function Saldo({ valor }: { valor: number }) {
  if (!valor) return <span className="text-gray-400">{formatBRL(0)}</span>
  return valor > 0 ? (
    <span className={cn('font-medium', COR.verdeClaro)}>+{formatBRL(valor)}</span>
  ) : (
    <span className={cn('font-medium', COR.vermelho)}>−{formatBRL(-valor)}</span>
  )
}

function StatusDia({ d }: { d: DiaMeta }) {
  if (!d.temMeta) {
    return (
      <span className="text-xs text-gray-400">
        {MOTIVO_SEM_META[d.motivoSemMeta ?? '']}
        {d.motivo ? ` — ${d.motivo}` : ''}
      </span>
    )
  }
  if (!d.status) return <span className="text-xs text-gray-600">Em andamento</span>
  const s = STATUS_META[d.status]
  return (
    <span
      className={cn(
        'inline-flex rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap',
        s.className,
      )}
    >
      {s.label}
      {d.emAndamento && ' · hoje'}
    </span>
  )
}

type PeriodoResponse = {
  inicio: string
  fim: string
  dias: DiaMeta[]
  resumo: {
    diasComMeta: number
    diasAtingidos: number
    lucroTotal: number
    metaTotal: number
    sobraTotal: number
    faltaTotal: number
  }
}

const corSinal = (n: number) => (n > 0 ? VERDE_OK : n < 0 ? VERMELHO : undefined)

function relatorioMetas(p: PeriodoResponse): Relatorio {
  return {
    titulo: 'Relatório de Metas Diárias',
    subtitulo: `Período: ${dataBR(p.inicio)} a ${dataBR(p.fim)}`,
    arquivo: `relatorio-metas-${p.inicio}-a-${p.fim}`,
    resumo: [
      { label: 'Dias com meta', valor: String(p.resumo.diasComMeta) },
      { label: 'Meta batida', valor: `${p.resumo.diasAtingidos} dia(s)` },
      { label: 'Lucro no período', valor: formatBRL(p.resumo.lucroTotal) },
      { label: 'Soma das metas', valor: formatBRL(p.resumo.metaTotal) },
      { label: 'Sobras (alívio)', valor: formatBRL(p.resumo.sobraTotal), cor: VERDE_OK },
      { label: 'Faltas', valor: formatBRL(p.resumo.faltaTotal), cor: VERMELHO },
    ],
    secoes: [
      {
        titulo: 'Dias',
        headers: [
          'Data',
          'Meta diária original',
          'Saldo acumulado do dia anterior',
          'Nova meta ajustada',
          'Lucro realizado do dia',
          'Saldo acumulado final',
          'Status',
        ],
        moeda: [1, 2, 3, 4, 5],
        // Saldo > 0 = crédito; < 0 = falta (o acumulado interno tem o sinal inverso)
        linhas: p.dias.map((d) => [
          dataCurta(d.data),
          d.temMeta ? d.metaOriginal : '—',
          -d.acumulado,
          d.temMeta ? d.meta : '—',
          d.lucro,
          d.saldo,
          !d.temMeta
            ? `${MOTIVO_SEM_META[d.motivoSemMeta ?? ''] ?? ''}${d.motivo ? ` — ${d.motivo}` : ''}`
            : d.status
              ? STATUS_META[d.status].label
              : 'Em andamento',
        ]),
        cores: p.dias.map((d) => [
          undefined,
          undefined,
          corSinal(-d.acumulado),
          undefined,
          undefined,
          corSinal(d.saldo),
        ]),
      },
    ],
  }
}

function RelatorioMetasCard({ hoje }: { hoje: string }) {
  const [inicio, setInicio] = useState('')
  const [fim, setFim] = useState('')
  const [gerando, setGerando] = useState<'pdf' | 'excel' | null>(null)
  const [erro, setErro] = useState('')
  const ini = inicio || (hoje ? `${hoje.slice(0, 7)}-01` : '')
  const ate = fim || hoje

  async function gerar(formato: 'pdf' | 'excel') {
    setErro('')
    setGerando(formato)
    try {
      const { data } = await api.get<PeriodoResponse>('/metas/periodo', {
        params: { inicio: ini, fim: ate },
      })
      const rel = relatorioMetas(data)
      await (formato === 'pdf' ? exportarRelatorioPdf(rel) : exportarRelatorioExcel(rel))
    } catch (e: any) {
      setErro(e?.response?.data?.message ?? 'Não foi possível gerar o relatório.')
    } finally {
      setGerando(null)
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Relatório de metas</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-end">
          <Input
            label="De"
            type="date"
            value={ini}
            max={ate}
            onChange={(e) => setInicio(e.target.value)}
          />
          <Input
            label="Até"
            type="date"
            value={ate}
            min={ini}
            max={hoje}
            onChange={(e) => setFim(e.target.value)}
          />
          <Button type="button" disabled={!ini || !ate || !!gerando} onClick={() => gerar('pdf')}>
            <FileText className="h-4 w-4" /> {gerando === 'pdf' ? 'Gerando…' : 'PDF'}
          </Button>
          <Button
            type="button"
            variant="secondary"
            disabled={!ini || !ate || !!gerando}
            onClick={() => gerar('excel')}
          >
            <FileSpreadsheet className="h-4 w-4" /> {gerando === 'excel' ? 'Gerando…' : 'Excel'}
          </Button>
        </div>
        {erro && <p className="mt-2 text-xs text-red-600">{erro}</p>}
      </CardContent>
    </Card>
  )
}

export function MetasPage() {
  const qc = useQueryClient()
  const { isAdmin, isSupervisor, isFinanceiro } = useAuth()
  // Supervisor e financeiro também lançam o valor da meta diária e os dias sem meta
  const podeEditarMeta = isAdmin || isSupervisor || isFinanceiro
  // Abater a meta (marcar como batida ou abater um valor): só administrador e financeiro
  const podeAbater = isFinanceiro

  const { data: hoje, isLoading: carregandoHoje } = useQuery<HojeResponse>({
    queryKey: ['metas-hoje'],
    queryFn: () => api.get('/metas/hoje').then((r) => r.data),
    refetchInterval: 60_000,
  })

  const hojeStr = hoje?.data ?? ''
  const [mes, setMes] = useState('')
  const mesSelecionado = mes || hojeStr.slice(0, 7)

  const { data: mesData, isLoading: carregandoMes } = useQuery<MesResponse>({
    queryKey: ['metas-mes', mesSelecionado],
    queryFn: () => api.get('/metas/mes', { params: { mes: mesSelecionado } }).then((r) => r.data),
    enabled: !!mesSelecionado,
  })

  const { data: valores = [] } = useQuery<ValorMeta[]>({
    queryKey: ['metas-valores'],
    queryFn: () => api.get('/metas/valores').then((r) => r.data),
  })

  const { data: suplementacoes } = useQuery<SuplementacoesResponse>({
    queryKey: ['metas-suplementacoes'],
    queryFn: () => api.get('/metas/suplementacoes').then((r) => r.data),
  })
  const [verSuplementacoes, setVerSuplementacoes] = useState(false)
  const suplementacaoAtual = suplementacoes?.itens.at(-1)

  const { data: diasSemMeta = [] } = useQuery<DiaSemMeta[]>({
    queryKey: ['metas-dias-sem-meta', mesSelecionado],
    queryFn: () =>
      api.get('/metas/dias-sem-meta', { params: { mes: mesSelecionado } }).then((r) => r.data),
    enabled: !!mesSelecionado,
  })

  function atualizar() {
    qc.invalidateQueries({ queryKey: ['metas-hoje'] })
    qc.invalidateQueries({ queryKey: ['metas-mes'] })
    qc.invalidateQueries({ queryKey: ['metas-valores'] })
    qc.invalidateQueries({ queryKey: ['metas-dias-sem-meta'] })
    qc.invalidateQueries({ queryKey: ['metas-suplementacoes'] })
  }

  // ---------- definir valor ----------
  const [valor, setValor] = useState<number | ''>('')
  const [vigenteDesde, setVigenteDesde] = useState('')
  const [taxa, setTaxa] = useState('1,2')
  const desde = vigenteDesde || hojeStr
  const retroativo = !!hojeStr && desde < hojeStr

  const salvarValor = useMutation({
    mutationFn: () =>
      api.post('/metas/valores', {
        valor: Number(valor),
        vigenteDesde: desde,
        taxaCorrecaoMensal: Number(taxa.replace(',', '.')) || 0,
      }),
    onSuccess: () => {
      setValor('')
      setVigenteDesde('')
      setTaxa('1,2')
      atualizar()
    },
  })

  const removerValor = useMutation({
    mutationFn: (id: string) => api.delete(`/metas/valores/${id}`),
    onSuccess: atualizar,
  })

  // ---------- dias sem meta ----------
  const [novoDia, setNovoDia] = useState('')
  const [motivo, setMotivo] = useState('')

  const marcarDia = useMutation({
    mutationFn: () =>
      api.post('/metas/dias-sem-meta', { data: novoDia, motivo: motivo.trim() || undefined }),
    onSuccess: () => {
      setNovoDia('')
      setMotivo('')
      atualizar()
    },
  })

  const desmarcarDia = useMutation({
    mutationFn: (data: string) => api.delete(`/metas/dias-sem-meta/${data}`),
    onSuccess: atualizar,
  })

  // ---------- abatimento ----------
  const [abatendo, setAbatendo] = useState<DiaMeta | null>(null)
  const [formAbate, setFormAbate] = useState({ batida: false, valor: 0 as number | '', motivo: '' })

  function abrirAbatimento(d: DiaMeta) {
    setFormAbate({
      batida: d.marcadaBatida,
      valor: d.abatimento > 0 ? d.abatimento : d.falta,
      motivo: d.motivoAbatimento ?? '',
    })
    setAbatendo(d)
  }

  const abater = useMutation({
    mutationFn: () =>
      api.post('/metas/abatimentos', {
        data: abatendo!.data,
        batida: formAbate.batida,
        valor: formAbate.batida ? undefined : Number(formAbate.valor || 0),
        motivo: formAbate.motivo,
      }),
    onSuccess: () => {
      setAbatendo(null)
      atualizar()
    },
  })

  const removerAbatimento = useMutation({
    mutationFn: (data: string) => api.delete(`/metas/abatimentos/${data}`),
    onSuccess: () => {
      setAbatendo(null)
      atualizar()
    },
  })

  function submitValor(e: FormEvent) {
    e.preventDefault()
    if (!valor || Number(valor) <= 0) return
    if (
      retroativo &&
      !window.confirm(
        `A meta vai valer desde ${dataBR(desde)}. Os dias anteriores a hoje vão entrar no acúmulo (falta soma e sobra reduz a meta de hoje). Continuar?`,
      )
    )
      return
    salvarValor.mutate()
  }

  const percentual = Math.min(100, Math.max(0, hoje?.percentual ?? 0))

  return (
    <div className="min-w-0">
      <PageHeader
        title="Metas"
        subtitle="Meta diária de lucro — o que faltar soma na meta do dia seguinte; o que sobrar reduz"
      />

      <div className="space-y-5 p-4 md:p-6">
        {/* ---------- meta de hoje ---------- */}
        <section className="brand-login rounded-3xl p-5 text-white shadow-lg md:p-7">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div>
              <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.24em] text-white/70">
                <Target className="h-4 w-4 text-ember" /> Meta de hoje
                {hojeStr && (
                  <span className="tracking-normal normal-case">· {dataBR(hojeStr)}</span>
                )}
              </p>
              {carregandoHoje ? (
                <p className="brand-loading mt-4 justify-start text-sm text-white/70">
                  Carregando...
                </p>
              ) : hoje?.temMeta ? (
                <>
                  <p className="mt-2 text-4xl font-bold tracking-tight md:text-5xl">
                    {formatBRL(hoje.meta)}
                  </p>
                  {/* Meta base + reajuste mensal = corrigida; saldo anterior soma ou abate à parte */}
                  <dl className="mt-3 grid max-w-xl grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                    <div>
                      <dt className="text-[11px] text-white/60">Meta diária base</dt>
                      <dd className="font-semibold">{formatBRL(hoje.base)}</dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-white/60">Reajuste acumulado</dt>
                      <dd className="font-semibold text-amber-200">
                        + {formatBRL(hoje.reajuste ?? 0)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-[11px] text-white/60">Meta corrigida</dt>
                      <dd className="font-semibold">{formatBRL(hoje.metaOriginal ?? hoje.base)}</dd>
                    </div>
                    {hoje.acumulado !== 0 && (
                      <div>
                        <dt className="text-[11px] text-white/60">
                          {hoje.acumulado > 0
                            ? 'Metas anteriores não atingidas'
                            : 'Crédito anterior'}
                        </dt>
                        <dd
                          className={cn(
                            'font-semibold',
                            hoje.acumulado > 0 ? 'text-red-300' : 'text-green-200',
                          )}
                        >
                          {hoje.acumulado > 0 ? '+ ' : '− '}
                          {formatBRL(Math.abs(hoje.acumulado))}
                        </dd>
                      </div>
                    )}
                  </dl>
                </>
              ) : (
                <p className="mt-3 max-w-md text-sm text-white/80">
                  {hoje?.motivoSemMeta === 'SEM_VALOR'
                    ? podeEditarMeta
                      ? 'Nenhuma meta definida ainda. Defina o valor diário abaixo.'
                      : 'Nenhuma meta definida ainda.'
                    : `Hoje não tem meta (${MOTIVO_SEM_META[hoje?.motivoSemMeta ?? ''] ?? 'sem meta'}${hoje?.motivo ? ` — ${hoje.motivo}` : ''}).`}
                </p>
              )}
            </div>

            {hoje?.temMeta && (
              <div className="grid grid-cols-2 gap-2 text-sm sm:min-w-72">
                <div className="rounded-2xl bg-white/10 px-4 py-3">
                  <p className="text-[11px] uppercase tracking-wide text-white/60">
                    Lucro até agora
                  </p>
                  <p className="mt-1 text-lg font-semibold">{formatBRL(hoje.lucro)}</p>
                </div>
                <div className="rounded-2xl bg-white/10 px-4 py-3">
                  <p className="text-[11px] uppercase tracking-wide text-white/60">
                    {hoje.atingida ? 'Meta' : 'Falta'}
                  </p>
                  <p
                    className={cn('mt-1 text-lg font-semibold', hoje.atingida && 'text-green-200')}
                  >
                    {hoje.atingida ? 'Batida! 🎉' : formatBRL(hoje.falta)}
                  </p>
                </div>
                {suplementacaoAtual && (
                  <div className="col-span-2 rounded-2xl bg-white/10 px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <p className="flex items-center gap-1.5 text-[11px] font-semibold text-white/80">
                        <Coins className="h-4 w-4 text-amber-300" /> Suplementação da meta diária
                      </p>
                      <button
                        type="button"
                        onClick={() => setVerSuplementacoes(true)}
                        className="inline-flex items-center gap-1 rounded-full border border-white/40 px-2.5 py-1 text-[11px] font-semibold hover:bg-white/10"
                      >
                        Ver histórico <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                      <div>
                        <p className="text-lg font-semibold">
                          {formatBRL(suplementacaoAtual.valor)}
                        </p>
                        <p className="flex items-center gap-1 text-[11px] text-white/60">
                          <Calendar className="h-3 w-3" />
                          {dataBR(suplementacaoAtual.data)} · há {suplementacaoAtual.dias}{' '}
                          {suplementacaoAtual.dias === 1 ? 'dia' : 'dias'}
                        </p>
                      </div>
                      <div className="text-right text-[11px] text-white/60">
                        Perda estimada ({pct(suplementacaoAtual.taxaMensal)} a.m.)
                        <p className="text-sm font-semibold text-red-300">
                          − {formatBRL(suplementacaoAtual.perdaEstimada)}
                        </p>
                      </div>
                      <div className="text-right text-[11px] text-white/60">
                        Valor real estimado
                        <p className="text-sm font-semibold text-green-200">
                          {formatBRL(suplementacaoAtual.valorReal)}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>

          {hoje?.temMeta && (
            <div className="mt-6">
              <div className="flex justify-between text-xs text-white/60">
                <span>Progresso</span>
                <span className="font-semibold text-white">{percentual.toFixed(0)}%</span>
              </div>
              <div className="mt-2 h-3 overflow-hidden rounded-full bg-white/10">
                <div
                  className={cn(
                    'h-full rounded-full transition-[width] duration-700',
                    hoje.atingida ? 'bg-green-300' : 'bg-linear-to-r from-cyan-500 to-ember',
                  )}
                  style={{ width: `${percentual}%` }}
                />
              </div>
            </div>
          )}
        </section>

        <div className="grid gap-5 lg:grid-cols-2">
          {/* ---------- valor da meta ---------- */}
          <Card>
            <CardHeader>
              <CardTitle>Valor da meta diária</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {podeEditarMeta ? (
                <form onSubmit={submitValor} className="space-y-3">
                  <div className="grid gap-3 sm:grid-cols-3">
                    <MoneyInput
                      label="Meta de lucro por dia (R$)"
                      value={valor}
                      onValueChange={setValor}
                      required
                    />
                    <Input
                      label="Vale a partir de"
                      type="date"
                      value={desde}
                      onChange={(e) => setVigenteDesde(e.target.value)}
                      required
                    />
                    <Input
                      label="Correção mensal (%)"
                      inputMode="decimal"
                      value={taxa}
                      onChange={(e) => setTaxa(e.target.value.replace(/[^\d,.]/g, ''))}
                      placeholder="1,2"
                    />
                  </div>
                  <p className="text-xs text-gray-500">
                    A meta é corrigida todo dia por essa taxa, de forma composta e proporcional aos
                    dias desde a data acima. Use 0 para não corrigir.
                  </p>
                  {retroativo && (
                    <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
                      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                      Data no passado: os dias anteriores entram no acúmulo (falta soma e sobra
                      reduz a meta de hoje).
                    </p>
                  )}
                  {salvarValor.isError && (
                    <p className="text-xs text-red-600">Não foi possível salvar. Tente de novo.</p>
                  )}
                  <Button type="submit" disabled={!valor || salvarValor.isPending}>
                    {salvarValor.isPending ? 'Salvando...' : 'Salvar meta'}
                  </Button>
                </form>
              ) : (
                <p className="text-sm text-gray-500">
                  Somente o administrador, o financeiro ou o supervisor altera a meta.
                </p>
              )}

              <div>
                <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-gray-500">
                  Histórico
                </p>
                {valores.length === 0 ? (
                  <p className="text-sm text-gray-400">Nenhum valor definido.</p>
                ) : (
                  <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
                    {valores.map((v, i) => (
                      <li
                        key={v.id}
                        className="flex items-center justify-between gap-3 px-3 py-2.5"
                      >
                        <span className="text-sm">
                          <span className="font-semibold text-gray-900">{formatBRL(v.valor)}</span>
                          <span className="text-gray-500">
                            {' '}
                            a partir de {dataBR(v.vigenteDesde)} · correção{' '}
                            {pct(v.taxaCorrecaoMensal ?? 0)} a.m.
                          </span>
                          {i === 0 && v.vigenteDesde <= hojeStr && (
                            <span className="ml-2 rounded-full bg-green-100 px-2 py-0.5 text-[11px] font-medium text-green-700">
                              atual
                            </span>
                          )}
                          {v.vigenteDesde > hojeStr && (
                            <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                              agendado
                            </span>
                          )}
                        </span>
                        {podeEditarMeta && (
                          <button
                            type="button"
                            onClick={() => {
                              if (
                                window.confirm(
                                  `Excluir a meta de ${formatBRL(v.valor)} a partir de ${dataBR(v.vigenteDesde)}?`,
                                )
                              )
                                removerValor.mutate(v.id)
                            }}
                            className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                            aria-label="Excluir valor"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </CardContent>
          </Card>

          {/* ---------- dias sem meta ---------- */}
          <Card>
            <CardHeader>
              <CardTitle>Dias sem meta</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-xs text-gray-500">
                Domingos já não têm meta. Marque aqui feriados ou dias sem operação: eles não geram
                meta nem “faltou”.
              </p>
              {podeEditarMeta && (
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (novoDia) marcarDia.mutate()
                  }}
                  className="grid gap-3 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end"
                >
                  <Input
                    label="Dia"
                    type="date"
                    value={novoDia}
                    onChange={(e) => setNovoDia(e.target.value)}
                    required
                  />
                  <Input
                    label="Motivo (opcional)"
                    value={motivo}
                    onChange={(e) => setMotivo(e.target.value)}
                    placeholder="Ex.: Feriado"
                    maxLength={120}
                  />
                  <Button
                    type="submit"
                    variant="secondary"
                    disabled={!novoDia || marcarDia.isPending}
                  >
                    <CalendarOff className="h-4 w-4" /> Marcar
                  </Button>
                </form>
              )}
              {diasSemMeta.length === 0 ? (
                <p className="text-sm text-gray-400">
                  Nenhum dia marcado em {mesSelecionado && nomeMes(mesSelecionado)}.
                </p>
              ) : (
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
                  {diasSemMeta.map((d) => (
                    <li
                      key={d.data}
                      className="flex items-center justify-between gap-3 px-3 py-2.5"
                    >
                      <span className="text-sm">
                        <span className="font-medium text-gray-900">{dataCurta(d.data)}</span>
                        {d.motivo && <span className="text-gray-500"> — {d.motivo}</span>}
                      </span>
                      {podeEditarMeta && (
                        <button
                          type="button"
                          onClick={() => desmarcarDia.mutate(d.data)}
                          className="rounded-lg p-2 text-gray-400 hover:bg-red-50 hover:text-red-600"
                          aria-label="Remover dia sem meta"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </div>

        <RelatorioMetasCard hoje={hojeStr} />

        {/* ---------- acompanhamento do mês ---------- */}
        <Card>
          <CardHeader className="flex flex-wrap items-center justify-between gap-3">
            <CardTitle>{mesSelecionado && nomeMes(mesSelecionado)}</CardTitle>
            <div className="flex items-center gap-3">
              {mesData && mesData.resumo.diasComMeta > 0 && (
                <span className="flex items-center gap-1.5 text-xs text-gray-500">
                  <TrendingUp className="h-4 w-4 text-green-600" />
                  Meta batida em {mesData.resumo.diasAtingidos} de {mesData.resumo.diasComMeta} dias
                </span>
              )}
              <input
                type="month"
                value={mesSelecionado}
                max={hojeStr.slice(0, 7)}
                onChange={(e) => setMes(e.target.value)}
                className="min-h-9 rounded-lg border border-gray-300 bg-white px-2 text-sm"
                aria-label="Mês"
              />
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {carregandoMes ? (
              <p className="brand-loading py-8 text-center text-sm text-gray-400">Carregando...</p>
            ) : !mesData || mesData.dias.length === 0 ? (
              <p className="py-8 text-center text-sm text-gray-400">Nenhum dia para mostrar.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[880px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-100 text-left text-xs text-gray-500">
                      <th className="px-5 py-3 font-medium">Data</th>
                      <th className="px-3 py-3 text-right font-medium">Meta diária original</th>
                      <th className="px-3 py-3 text-right font-medium">
                        Saldo acumulado do dia anterior
                      </th>
                      <th className="px-3 py-3 text-right font-medium">Nova meta ajustada</th>
                      <th className="px-3 py-3 text-right font-medium">Lucro realizado do dia</th>
                      <th className="px-3 py-3 text-right font-medium">Saldo acumulado final</th>
                      <th className="px-5 py-3 font-medium">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...mesData.dias].reverse().map((d) => (
                      <tr
                        key={d.data}
                        className={cn(
                          'border-b border-gray-50 last:border-0',
                          d.emAndamento && 'bg-green-50/60',
                        )}
                      >
                        <td
                          className={cn(
                            'px-5 py-3 font-medium whitespace-nowrap',
                            !d.temMeta && 'text-gray-400',
                          )}
                        >
                          {dataCurta(d.data)}
                          {d.emAndamento && (
                            <span className="ml-2 rounded-full bg-ember px-2 py-0.5 text-[10px] font-semibold text-white">
                              hoje
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap text-gray-800">
                          {d.temMeta ? (
                            <>
                              {formatBRL(d.metaOriginal ?? d.base)}
                              {(d.reajuste ?? 0) > 0 && (
                                <span className="block text-[11px] text-gray-400">
                                  {formatBRL(d.base)} + {formatBRL(d.reajuste)} reajuste
                                </span>
                              )}
                            </>
                          ) : (
                            <span className="text-gray-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <Saldo valor={-d.acumulado} />
                        </td>
                        <td
                          className={cn(
                            'px-3 py-3 text-right font-semibold whitespace-nowrap',
                            COR.vinho,
                          )}
                        >
                          {d.temMeta ? formatBRL(d.meta) : <span className="text-gray-400">—</span>}
                        </td>
                        <td
                          className={cn(
                            'px-3 py-3 text-right font-semibold whitespace-nowrap',
                            COR.verdeEscuro,
                          )}
                        >
                          {formatBRL(d.lucro)}
                        </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <Saldo valor={d.saldo} />
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                            <StatusDia d={d} />
                            {podeAbater && d.temMeta && (d.falta > 0 || !!d.motivoAbatimento) && (
                              <button
                                type="button"
                                onClick={() => abrirAbatimento(d)}
                                className="text-xs font-medium text-green-700 hover:underline"
                              >
                                {d.motivoAbatimento ? 'Editar abatimento' : 'Abater'}
                              </button>
                            )}
                          </div>
                          {d.motivoAbatimento && (
                            <p className="mt-0.5 text-[11px] text-gray-500">
                              {d.marcadaBatida
                                ? 'Marcada como batida'
                                : `Suplementação ${formatBRL(d.abatimento)}`}{' '}
                              — {d.motivoAbatimento}
                            </p>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      <Modal
        open={verSuplementacoes}
        onClose={() => setVerSuplementacoes(false)}
        title="Histórico de Suplementações da Meta Diária"
        size="xl"
      >
        {suplementacoes && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-4">
              {[
                {
                  icone: Coins,
                  rotulo: 'Total suplementado',
                  valor: formatBRL(suplementacoes.resumo.total),
                  fundo: 'bg-[#4E8A1E]/10',
                  cor: COR.verdeEscuro,
                },
                {
                  icone: Calendar,
                  rotulo: 'Nº de suplementações',
                  valor: String(suplementacoes.resumo.quantidade),
                  fundo: 'bg-gray-50',
                  cor: 'text-gray-900',
                },
                {
                  icone: Percent,
                  rotulo: 'Taxa de correção',
                  valor: `${pct(suplementacoes.resumo.taxaAtual)} ao mês`,
                  fundo: 'bg-[#4E8A1E]/10',
                  cor: 'text-gray-900',
                },
                {
                  icone: TrendingDown,
                  rotulo: 'Perda total estimada',
                  valor: `− ${formatBRL(suplementacoes.resumo.perdaTotal)}`,
                  fundo: 'bg-red-50',
                  cor: 'text-red-600',
                },
              ].map(({ icone: Icone, rotulo, valor, fundo, cor }) => (
                <div
                  key={rotulo}
                  className={cn('flex items-center gap-3 rounded-xl px-4 py-3', fundo)}
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-white/70">
                    <Icone className={cn('h-5 w-5', cor)} />
                  </span>
                  <div>
                    <p className="text-xs text-gray-500">{rotulo}</p>
                    <p className={cn('text-lg font-bold', cor)}>{valor}</p>
                  </div>
                </div>
              ))}
            </div>
            <div className="overflow-x-auto rounded-xl border border-gray-100">
              <table className="w-full min-w-[820px] text-sm">
                <thead>
                  <tr className="bg-gray-50 text-left text-xs text-gray-500">
                    <th className="px-4 py-2.5 font-medium">#</th>
                    <th className="px-3 py-2.5 font-medium">Data da suplementação</th>
                    <th className="px-3 py-2.5 text-right font-medium">Valor suplementado</th>
                    <th className="px-3 py-2.5 font-medium">Data final</th>
                    <th className="px-3 py-2.5 font-medium">Duração</th>
                    <th className="px-3 py-2.5 text-right font-medium">
                      Perda estimada ({pct(suplementacoes.resumo.taxaAtual)} a.m.)
                    </th>
                    <th className="px-3 py-2.5 text-right font-medium">Valor real estimado</th>
                    <th className="px-4 py-2.5 font-medium">Observação</th>
                  </tr>
                </thead>
                <tbody>
                  {suplementacoes.itens.map((s, i) => (
                    <tr
                      key={s.data}
                      className={cn('border-t border-gray-50', s.emAndamento && 'bg-[#4E8A1E]/10')}
                    >
                      <td className="px-4 py-2.5 font-semibold text-gray-900">{i + 1}</td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-gray-400" />
                          {dataBR(s.data)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold whitespace-nowrap">
                        {formatBRL(s.valor)}
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        {/* Sem novo aporte ainda: vai até hoje (a próxima fecha o período) */}
                        <span className="inline-flex items-center gap-1.5">
                          <Calendar className="h-3.5 w-3.5 text-gray-400" />
                          {dataBR(s.dataFinal ?? suplementacoes.hoje)}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 whitespace-nowrap">
                        <span className="rounded-full bg-[#4E8A1E]/10 px-2 py-0.5 text-xs font-semibold text-[#4E8A1E]">
                          {s.dias} {s.dias === 1 ? 'dia' : 'dias'}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right whitespace-nowrap text-red-600">
                        − {formatBRL(s.perdaEstimada)}
                      </td>
                      <td
                        className={cn(
                          'px-3 py-2.5 text-right font-semibold whitespace-nowrap',
                          COR.verdeEscuro,
                        )}
                      >
                        {formatBRL(s.valorReal)}
                      </td>
                      <td className="px-4 py-2.5">
                        <span className="flex flex-wrap items-center justify-between gap-2">
                          {s.motivo}
                          {s.emAndamento && (
                            <span className="rounded-full bg-[#4E8A1E] px-2.5 py-0.5 text-[11px] font-semibold text-white">
                              Em andamento
                            </span>
                          )}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="text-xs text-gray-500">
              Cada suplementação vale até a próxima ser registrada, que preenche a data final. A
              última fica em andamento, com os dias contados até hoje. A perda estimada de poder de
              compra é a taxa mensal ({pct(suplementacoes.resumo.taxaAtual)}) proporcional aos dias
              de duração.
            </p>
          </div>
        )}
      </Modal>

      <Modal
        open={!!abatendo}
        onClose={() => setAbatendo(null)}
        title={abatendo ? `Abater meta — ${dataCurta(abatendo.data)}` : ''}
        size="sm"
      >
        {abatendo && (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              abater.mutate()
            }}
            className="space-y-3"
          >
            <p className="text-sm text-gray-600">
              Meta {formatBRL(abatendo.meta)} · lucro {formatBRL(abatendo.lucro)}
            </p>
            <label className="flex items-center gap-2 text-sm text-gray-800">
              <input
                type="checkbox"
                checked={formAbate.batida}
                onChange={(e) => setFormAbate((f) => ({ ...f, batida: e.target.checked }))}
              />
              Marcar como batida
            </label>
            {!formAbate.batida && (
              <MoneyInput
                label="Valor a abater (R$)"
                value={formAbate.valor}
                onValueChange={(valor) => setFormAbate((f) => ({ ...f, valor }))}
                required
              />
            )}
            <Input
              label="Motivo *"
              required
              maxLength={200}
              placeholder="Ex.: Aporte do Marcelo"
              value={formAbate.motivo}
              onChange={(e) => setFormAbate((f) => ({ ...f, motivo: e.target.value }))}
            />
            <p className="text-xs text-gray-500">
              O abatimento vale só para a meta (conta como lucro do dia no acúmulo). O lucro dos
              relatórios não muda.
            </p>
            {abater.isError && (
              <p className="text-xs text-red-600">
                {(abater.error as any)?.response?.data?.message ?? 'Não foi possível salvar.'}
              </p>
            )}
            <div className="flex justify-between gap-2 border-t border-gray-100 pt-3">
              {abatendo.motivoAbatimento ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={removerAbatimento.isPending}
                  onClick={() => removerAbatimento.mutate(abatendo.data)}
                >
                  Remover abatimento
                </Button>
              ) : (
                <span />
              )}
              <Button type="submit" disabled={abater.isPending}>
                {abater.isPending ? 'Salvando...' : 'Salvar'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  )
}
