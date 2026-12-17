import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, CheckCircle2, Clock, Coins, Download, Layers, Plus } from 'lucide-react'
import { api, resolveAssetUrl } from '../../lib/api'
import { FORMA_PAGAMENTO_LABEL, FORMAS_PAGAMENTO, formatBRL, formatDate } from '../../lib/utils'
import { usePaginado } from '../../lib/usePaginado'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/Input'
import { Paginacao } from '../../components/ui/Paginacao'
import { TableScroll } from '../../components/ui/TableScroll'
import {
  buscaParcela,
  descricaoParcela,
  exportarExcel,
  KpiCard,
  Rosca,
  PeriodoFiltro,
  useCadastros,
  usePeriodo,
  type Parcela,
} from './comum'
import { DespesaModal } from './DespesaModal'
import { DespesaDetalheModal } from './DespesaDetalheModal'
import { ExcluirParcelaModal, type ParcelaAExcluir } from './ExcluirParcelaModal'

type Grupo = { nome: string; valor: number }
type Resposta = {
  itens: Parcela[]
  total: number
  pendente: number
  vencido: number
  porCategoria: Grupo[]
  porCentroCusto: Grupo[]
  porFormaPagamento: Grupo[]
}

function Resumo({
  titulo,
  grupos,
  rotulo,
}: {
  titulo: string
  grupos: Grupo[]
  rotulo?: (n: string) => string
}) {
  const max = Math.max(1, ...grupos.map((g) => g.valor))
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-4">
      <p className="mb-2 text-sm font-semibold text-gray-800">{titulo}</p>
      {grupos.length === 0 ? (
        <p className="text-sm text-gray-400">Sem gastos no período.</p>
      ) : (
        <ul className="space-y-2 text-sm">
          {grupos.map((g) => (
            <li key={g.nome}>
              <div className="flex justify-between gap-2">
                <span className="text-gray-700">{rotulo ? rotulo(g.nome) : g.nome}</span>
                <span className="font-medium">{formatBRL(g.valor)}</span>
              </div>
              <div className="mt-1 h-1.5 rounded bg-gray-100">
                <div
                  className="h-1.5 rounded bg-green-500"
                  style={{ width: `${(g.valor / max) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Gastos operacionais = parcelas pagas (das contas a pagar ou lançadas já pagas) no período
export function GastosAba() {
  const [periodo, setPeriodo] = usePeriodo()
  const [filtros, setFiltros] = useState({ categoriaId: '', centroCustoId: '', formaPagamento: '' })
  const [novo, setNovo] = useState(false)
  const [detalhe, setDetalhe] = useState<{ id: string; editar?: boolean } | null>(null)
  const [excluindo, setExcluindo] = useState<ParcelaAExcluir | null>(null)
  const [busca, setBusca] = useState('')
  const { categorias, centros } = useCadastros()

  const { data, isLoading } = useQuery<Resposta>({
    queryKey: ['financeiro-gastos', periodo, filtros],
    queryFn: () =>
      api
        .get('/financeiro/gastos', {
          params: {
            ...periodo,
            ...Object.fromEntries(Object.entries(filtros).filter(([, v]) => v)),
          },
        })
        .then((r) => r.data),
  })
  const itens = data?.itens ?? []
  const lista = itens.filter((g) => buscaParcela(g, busca))
  const pagina = usePaginado(lista)
  const set = (campo: keyof typeof filtros) => (e: { target: { value: string } }) =>
    setFiltros((f) => ({ ...f, [campo]: e.target.value }))

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <PeriodoFiltro value={periodo} onChange={setPeriodo} />
          <div className="w-56">
            <Input
              label="Pesquisar"
              placeholder="Fornecedor, descrição ou valor"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          <div className="w-40">
            <Select label="Categoria" value={filtros.categoriaId} onChange={set('categoriaId')}>
              <option value="">Todas</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-40">
            <Select
              label="Centro de custo"
              value={filtros.centroCustoId}
              onChange={set('centroCustoId')}
            >
              <option value="">Todos</option>
              {centros.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-40">
            <Select
              label="Forma de pagamento"
              value={filtros.formaPagamento}
              onChange={set('formaPagamento')}
            >
              <option value="">Todas</option>
              {FORMAS_PAGAMENTO.map((f) => (
                <option key={f} value={f}>
                  {FORMA_PAGAMENTO_LABEL[f]}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={itens.length === 0}
            onClick={() =>
              exportarExcel(
                'gastos-operacionais',
                [
                  { header: 'Data', key: 'data', width: 12 },
                  { header: 'Categoria', key: 'categoria' },
                  { header: 'Descrição', key: 'descricao', width: 32 },
                  { header: 'Responsável', key: 'responsavel' },
                  { header: 'Centro de custo', key: 'centro' },
                  { header: 'Forma de pagamento', key: 'forma' },
                  { header: 'Valor', key: 'valor', width: 14 },
                ],
                itens.map((g) => ({
                  data: formatDate(g.pagoEm!),
                  categoria: g.categoria.nome,
                  descricao: descricaoParcela(g),
                  responsavel: g.responsavel ?? '',
                  centro: g.centroCusto?.nome ?? '',
                  forma: g.formaPagamento ? FORMA_PAGAMENTO_LABEL[g.formaPagamento] : '',
                  valor: g.valor,
                })),
              )
            }
          >
            <Download className="h-4 w-4" /> Exportar (Excel)
          </Button>
          <Button onClick={() => setNovo(true)}>
            <Plus className="h-4 w-4" /> Novo gasto
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[1fr_1fr]">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <KpiCard
            label="Total de gastos"
            value={formatBRL((data?.total ?? 0) + (data?.pendente ?? 0) + (data?.vencido ?? 0))}
            sub="Pagos + a pagar no período"
            icon={Coins}
            color="bg-green-100 text-green-700"
          />
          <KpiCard
            label="Pago"
            value={formatBRL(data?.total ?? 0)}
            sub={`${itens.length} pagamento(s)`}
            icon={CheckCircle2}
            color="bg-green-100 text-green-600"
          />
          <KpiCard
            label="Pendente"
            value={formatBRL(data?.pendente ?? 0)}
            sub="Vence no período, ainda não pago"
            icon={Clock}
            color="bg-orange-100 text-orange-600"
          />
          <KpiCard
            label="Vencido"
            value={formatBRL(data?.vencido ?? 0)}
            sub="Venceu no período e não foi pago"
            icon={AlertTriangle}
            color="bg-red-100 text-red-600"
          />
        </div>
        <Rosca titulo="Gastos por categoria" grupos={data?.porCategoria ?? []} icone={Layers} />
      </div>
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        <Resumo titulo="Por centro de custo" grupos={data?.porCentroCusto ?? []} />
        <Resumo
          titulo="Por forma de pagamento"
          grupos={data?.porFormaPagamento ?? []}
          rotulo={(f) => FORMA_PAGAMENTO_LABEL[f] ?? f}
        />
      </div>

      <TableScroll>
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Categoria</th>
              <th className="px-4 py-3">Descrição</th>
              <th className="px-4 py-3">Centro de custo</th>
              <th className="px-4 py-3">Responsável</th>
              <th className="px-4 py-3">Forma</th>
              <th className="px-4 py-3 text-right">Valor</th>
              <th className="px-4 py-3">Comprovante</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading ? (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-gray-400">
                  Carregando...
                </td>
              </tr>
            ) : lista.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-6 text-center text-gray-400">
                  Nenhum gasto no período.
                </td>
              </tr>
            ) : (
              pagina.itens.map((g) => (
                <tr key={g.id}>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(g.pagoEm!)}</td>
                  <td className="px-4 py-3">
                    <Badge className="bg-gray-100 text-gray-700">{g.categoria.nome}</Badge>
                  </td>
                  <td className="px-4 py-3">
                    <button
                      className="text-left font-medium text-gray-900 hover:text-green-700 hover:underline"
                      onClick={() => setDetalhe({ id: g.despesaId })}
                    >
                      {descricaoParcela(g)}
                    </button>
                  </td>
                  <td className="px-4 py-3">{g.centroCusto?.nome ?? '—'}</td>
                  <td className="px-4 py-3">{g.responsavel ?? '—'}</td>
                  <td className="px-4 py-3">
                    {g.formaPagamento ? FORMA_PAGAMENTO_LABEL[g.formaPagamento] : '—'}
                  </td>
                  <td className="px-4 py-3 text-right font-medium">{formatBRL(g.valor)}</td>
                  <td className="px-4 py-3">
                    {g.comprovanteUrl ? (
                      <a
                        href={resolveAssetUrl(g.comprovanteUrl)}
                        target="_blank"
                        rel="noreferrer"
                        className="text-green-700 underline"
                      >
                        Ver
                      </a>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDetalhe({ id: g.despesaId, editar: true })}
                      >
                        Editar
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setExcluindo(g)}>
                        Excluir
                      </Button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <Paginacao pagina={pagina.pagina} total={pagina.total} onChange={pagina.setPagina} />
      </TableScroll>

      <DespesaModal modo={novo ? 'gasto' : null} onClose={() => setNovo(false)} />
      <DespesaDetalheModal
        id={detalhe?.id ?? null}
        editar={detalhe?.editar}
        onClose={() => setDetalhe(null)}
      />
      <ExcluirParcelaModal parcela={excluindo} onClose={() => setExcluindo(null)} />
    </div>
  )
}
