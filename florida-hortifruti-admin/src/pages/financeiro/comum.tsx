import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import ExcelJS from 'exceljs'
import { api } from '../../lib/api'
import { formatBRL, hojeISO } from '../../lib/utils'
import { Input } from '../../components/ui/Input'

export function KpiCard({
  label,
  value,
  sub,
  icon: Icon,
  color,
}: {
  label: string
  value: string
  sub?: string
  icon: any
  color: string
}) {
  return (
    <div className="bg-white rounded-xl border border-gray-200 p-5 flex items-center gap-4">
      <div className={`w-11 h-11 rounded-xl flex items-center justify-center shrink-0 ${color}`}>
        <Icon className="w-5 h-5" />
      </div>
      <div>
        <p className="text-xs text-gray-500">{label}</p>
        <p className="text-lg font-bold text-gray-900 sm:text-xl">{value}</p>
        {sub && <p className="text-xs text-gray-400 mt-0.5">{sub}</p>}
      </div>
    </div>
  )
}

export type Periodo = { inicio: string; fim: string }

/** Período do dia 1º do mês até hoje */
export function usePeriodo() {
  const hoje = hojeISO()
  return useState<Periodo>({ inicio: `${hoje.slice(0, 7)}-01`, fim: hoje })
}

export function PeriodoFiltro({
  value,
  onChange,
}: {
  value: Periodo
  onChange: (p: Periodo) => void
}) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <div className="w-40">
        <Input
          label="De"
          type="date"
          value={value.inicio}
          max={value.fim}
          onChange={(e) => e.target.value && onChange({ ...value, inicio: e.target.value })}
        />
      </div>
      <div className="w-40">
        <Input
          label="Até"
          type="date"
          value={value.fim}
          min={value.inicio}
          onChange={(e) => e.target.value && onChange({ ...value, fim: e.target.value })}
        />
      </div>
    </div>
  )
}

export type Cadastro = { id: string; nome: string; ativo: boolean }

export function useCadastros() {
  const categorias = useQuery<Cadastro[]>({
    queryKey: ['financeiro-categorias'],
    queryFn: () => api.get('/financeiro/categorias-despesa').then((r) => r.data),
  })
  const centros = useQuery<Cadastro[]>({
    queryKey: ['financeiro-centros'],
    queryFn: () => api.get('/financeiro/centros-custo').then((r) => r.data),
  })
  return { categorias: categorias.data ?? [], centros: centros.data ?? [] }
}

export function useFornecedores() {
  return (
    useQuery<{ id: string; nome: string }[]>({
      queryKey: ['fornecedores', 'ativos'],
      queryFn: () => api.get('/fornecedores').then((r) => r.data),
    }).data ?? []
  )
}

export const SITUACAO_PARCELA: Record<string, { label: string; className: string }> = {
  A_VENCER: { label: 'A vencer', className: 'bg-blue-100 text-blue-700' },
  VENCIDA: { label: 'Vencida', className: 'bg-red-100 text-red-700' },
  PAGA: { label: 'Paga', className: 'bg-green-100 text-green-700' },
}

export type Parcela = {
  id: string
  despesaId: string
  descricao: string
  numero: number
  totalParcelas: number
  valor: number
  vencimento: string
  pagoEm: string | null
  formaPagamento: string | null
  comprovanteUrl: string | null
  pagoPor: string | null
  situacao: string
  categoria: { id: string; nome: string }
  centroCusto: { id: string; nome: string } | null
  fornecedor: { id: string; nome: string } | null
  responsavel: string | null
}

export function mensagemErro(e: unknown) {
  const m = (e as any)?.response?.data?.message
  return Array.isArray(m) ? m.join(' ') : (m ?? 'Não foi possível concluir. Tente de novo.')
}

/** Rótulo "Aluguel (2/3)" quando a conta tem mais de uma parcela */
/** Busca por fornecedor, descrição e valor (aceita 7.875,49, 7875,49 ou 7875.49) */
export function buscaParcela(p: Parcela, termo: string) {
  const t = termo.trim().toLowerCase()
  if (!t) return true
  const texto = [
    p.descricao,
    p.fornecedor?.nome ?? '',
    formatBRL(p.valor),
    p.valor.toFixed(2),
    p.valor.toFixed(2).replace('.', ','),
  ]
    .join(' ')
    .toLowerCase()
  return texto.includes(t)
}

export function descricaoParcela(p: Pick<Parcela, 'descricao' | 'numero' | 'totalParcelas'>) {
  return p.totalParcelas > 1 ? `${p.descricao} (${p.numero}/${p.totalParcelas})` : p.descricao
}

/** Baixa uma planilha .xlsx com as colunas e linhas dadas */
export async function exportarExcel(
  arquivo: string,
  colunas: { header: string; key: string; width?: number }[],
  linhas: Record<string, unknown>[],
) {
  const workbook = new ExcelJS.Workbook()
  const planilha = workbook.addWorksheet('Planilha')
  planilha.columns = colunas.map((c) => ({ width: 18, ...c }))
  planilha.addRows(linhas)
  const buffer = await workbook.xlsx.writeBuffer()
  const url = URL.createObjectURL(
    new Blob([buffer], {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = `${arquivo}-${hojeISO()}.xlsx`
  link.click()
  URL.revokeObjectURL(url)
}

const CORES = [
  '#15803d',
  '#f97316',
  '#86efac',
  '#facc15',
  '#166534',
  '#fdba74',
  '#60a5fa',
  '#a78bfa',
]

/** Rosca com o total no meio e a legenda com % e valor (ex.: gastos por categoria) */
export function Rosca({
  titulo,
  grupos,
  icone: Icone,
}: {
  titulo: string
  grupos: { nome: string; valor: number }[]
  icone?: any
}) {
  const total = grupos.reduce((s, g) => s + g.valor, 0)
  // Até 8 fatias; passando disso, o resto vira "Outros" junto com a categoria "Outros" (se
  // existir), para não aparecer duas vezes na legenda
  const categoriaOutros = grupos.filter((g) => g.nome === 'Outros')
  const demais = grupos.filter((g) => g.nome !== 'Outros')
  const resto = demais.length + categoriaOutros.length > 8 ? demais.slice(7) : []
  const valorOutros = [...categoriaOutros, ...resto].reduce((s, g) => s + g.valor, 0)
  const fatias = [
    ...demais.slice(0, demais.length - resto.length),
    ...(categoriaOutros.length || resto.length ? [{ nome: 'Outros', valor: valorOutros }] : []),
  ]
  const gradiente = fatias
    .map((g, i) => {
      const antes = fatias.slice(0, i).reduce((s, x) => s + x.valor, 0)
      return `${CORES[i % CORES.length]} ${(antes / total) * 100}% ${((antes + g.valor) / total) * 100}%`
    })
    .join(', ')
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="mb-3 flex items-center gap-2 text-sm font-semibold text-gray-800">
        {Icone && <Icone className="h-4 w-4 text-green-700" />}
        {titulo}
      </p>
      {total <= 0 ? (
        <p className="text-sm text-gray-400">Sem valores no período.</p>
      ) : (
        <div className="flex flex-wrap items-center gap-4">
          <div
            className="relative h-36 w-36 shrink-0 rounded-full"
            style={{ background: `conic-gradient(${gradiente})` }}
            role="img"
            aria-label={`${titulo}: total ${formatBRL(total)}`}
          >
            <div className="absolute inset-5 flex flex-col items-center justify-center rounded-full bg-white text-center">
              <span className="text-sm font-bold text-gray-900">{formatBRL(total)}</span>
              <span className="text-[11px] text-gray-500">Total</span>
            </div>
          </div>
          <ul className="min-w-[12rem] flex-1 space-y-1.5 text-sm">
            {fatias.map((g, i) => (
              <li key={g.nome} className="flex items-center gap-2">
                <span
                  className="h-3 w-3 shrink-0 rounded-sm"
                  style={{ background: CORES[i % CORES.length] }}
                />
                <span className="flex-1 text-gray-700">{g.nome}</span>
                <span className="w-12 text-right text-gray-500">
                  {((g.valor / total) * 100).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}%
                </span>
                <span className="w-24 text-right font-medium">{formatBRL(g.valor)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

export type Total = { valor: number; quantidade: number }

/** Barras lado a lado de entradas (verde) e saídas (laranja) por dia ou mês */
export function BarrasEntradasSaidas({
  titulo,
  dados,
  icone: Icone,
}: {
  titulo: string
  dados: { rotulo: string; entradas: number; saidas: number }[]
  icone?: any
}) {
  const max = Math.max(1, ...dados.flatMap((d) => [d.entradas, d.saidas]))
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-gray-800">
          {Icone && <Icone className="h-4 w-4 text-green-700" />}
          {titulo}
        </p>
        <p className="flex gap-3 text-xs text-gray-600">
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-green-600" /> Entradas
          </span>
          <span className="flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm bg-orange-500" /> Saídas
          </span>
        </p>
      </div>
      {dados.length === 0 ? (
        <p className="text-sm text-gray-400">Sem movimentos no período.</p>
      ) : (
        <div className="overflow-x-auto">
          <div className="flex h-44 min-w-full items-end gap-2">
            {dados.map((d) => (
              <div
                key={d.rotulo}
                className="flex min-w-[2.5rem] flex-1 flex-col items-center gap-1"
                title={`${d.rotulo}: entradas ${formatBRL(d.entradas)}, saídas ${formatBRL(d.saidas)}`}
              >
                <div className="flex h-36 w-full items-end justify-center gap-0.5">
                  <div
                    className="w-1/2 max-w-6 rounded-t bg-green-600"
                    style={{ height: `${(d.entradas / max) * 100}%` }}
                  />
                  <div
                    className="w-1/2 max-w-6 rounded-t bg-orange-500"
                    style={{ height: `${(d.saidas / max) * 100}%` }}
                  />
                </div>
                <span className="text-[11px] text-gray-500">{d.rotulo}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
