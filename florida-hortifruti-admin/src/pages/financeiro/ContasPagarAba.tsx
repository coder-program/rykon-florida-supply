import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  Coins,
  Download,
  Hourglass,
  Package,
  Plus,
  Settings2,
} from 'lucide-react'
import { api } from '../../lib/api'
import { FORMA_PAGAMENTO_LABEL, formatBRL, formatDate } from '../../lib/utils'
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
  PeriodoFiltro,
  SITUACAO_PARCELA,
  usePeriodo,
  type Total,
  useCadastros,
  useFornecedores,
  type Parcela,
} from './comum'
import { DespesaModal } from './DespesaModal'
import { DespesaDetalheModal } from './DespesaDetalheModal'
import { ExcluirParcelaModal, type ParcelaAExcluir } from './ExcluirParcelaModal'
import { PagarParcelaModal, type ParcelaAPagar } from './PagarParcelaModal'
import { PagarCompraModal, type CompraAPagar } from '../../components/PagarCompraModal'
import { CadastrosModal } from './CadastrosModal'

type Resposta = {
  parcelas: Parcela[]
  comprasEstoque: { id: string; fornecedor: string; data: string; valor: number }[]
  resumo: {
    total: Total
    pago: Total
    pendente: Total
    vencido: Total
    proximos7dias: Total
    comprasEstoque: Total
  }
}

export function ContasPagarAba() {
  const [periodo, setPeriodo] = usePeriodo()
  const [filtros, setFiltros] = useState({ situacao: '', categoriaId: '', fornecedorId: '' })
  const [novo, setNovo] = useState(false)
  const [cadastros, setCadastros] = useState(false)
  const [detalhe, setDetalhe] = useState<{ id: string; editar?: boolean } | null>(null)
  const [excluindo, setExcluindo] = useState<ParcelaAExcluir | null>(null)
  const [busca, setBusca] = useState('')
  const [pagando, setPagando] = useState<ParcelaAPagar | null>(null)
  const [pagandoCompra, setPagandoCompra] = useState<CompraAPagar | null>(null)
  const { categorias } = useCadastros()
  const fornecedores = useFornecedores()

  const { data, isLoading } = useQuery<Resposta>({
    queryKey: ['financeiro-pagar', periodo, filtros],
    queryFn: () =>
      api
        .get('/financeiro/contas-a-pagar', {
          params: {
            ...periodo,
            ...Object.fromEntries(Object.entries(filtros).filter(([, v]) => v)),
          },
        })
        .then((r) => r.data),
  })
  const parcelas = (data?.parcelas ?? []).filter((p) => buscaParcela(p, busca))
  const r = data?.resumo
  const pagina = usePaginado(parcelas)
  const set = (campo: keyof typeof filtros) => (e: { target: { value: string } }) =>
    setFiltros((f) => ({ ...f, [campo]: e.target.value }))

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-5">
        <KpiCard
          label="Total no período"
          value={formatBRL(r?.total.valor ?? 0)}
          sub={`${r?.total.quantidade ?? 0} conta(s)`}
          icon={Coins}
          color="bg-green-100 text-green-700"
        />
        <KpiCard
          label="Total pago"
          value={formatBRL(r?.pago.valor ?? 0)}
          sub={`${r?.pago.quantidade ?? 0} conta(s)`}
          icon={CheckCircle2}
          color="bg-green-100 text-green-600"
        />
        <KpiCard
          label="Total pendente"
          value={formatBRL(r?.pendente.valor ?? 0)}
          sub={`${r?.pendente.quantidade ?? 0} conta(s)`}
          icon={Hourglass}
          color="bg-yellow-100 text-yellow-600"
        />
        <KpiCard
          label="Total vencido (todas as datas)"
          value={formatBRL(r?.vencido.valor ?? 0)}
          sub={`${r?.vencido.quantidade ?? 0} conta(s)`}
          icon={AlertTriangle}
          color="bg-red-100 text-red-600"
        />
        <KpiCard
          label="Próximos vencimentos (7 dias)"
          value={formatBRL(r?.proximos7dias.valor ?? 0)}
          sub={`${r?.proximos7dias.quantidade ?? 0} conta(s)`}
          icon={CalendarClock}
          color="bg-blue-100 text-blue-600"
        />
      </div>
      {(r?.comprasEstoque.quantidade ?? 0) > 0 && (
        <p className="flex items-center gap-2 rounded-lg bg-orange-50 px-3 py-2 text-sm text-orange-800">
          <Package className="h-4 w-4 shrink-0" />
          {r!.comprasEstoque.quantidade} compra(s) de estoque ainda sem pagamento ao fornecedor:{' '}
          {formatBRL(r!.comprasEstoque.valor)} (lista no fim da página).
        </p>
      )}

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
          <div className="w-36">
            <Select label="Status" value={filtros.situacao} onChange={set('situacao')}>
              <option value="">Todos</option>
              <option value="A_VENCER">Pendente</option>
              <option value="VENCIDA">Vencido</option>
              <option value="PAGA">Pago</option>
            </Select>
          </div>
          <div className="w-44">
            <Select label="Categoria" value={filtros.categoriaId} onChange={set('categoriaId')}>
              <option value="">Todas</option>
              {categorias.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.nome}
                </option>
              ))}
            </Select>
          </div>
          <div className="w-44">
            <Select label="Fornecedor" value={filtros.fornecedorId} onChange={set('fornecedorId')}>
              <option value="">Todos</option>
              {fornecedores.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.nome}
                </option>
              ))}
            </Select>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            disabled={parcelas.length === 0}
            onClick={() =>
              exportarExcel(
                'contas-a-pagar',
                [
                  { header: 'Fornecedor', key: 'fornecedor', width: 24 },
                  { header: 'Descrição', key: 'descricao', width: 32 },
                  { header: 'Categoria', key: 'categoria' },
                  { header: 'Centro de custo', key: 'centro' },
                  { header: 'Vencimento', key: 'vencimento', width: 14 },
                  { header: 'Valor', key: 'valor', width: 14 },
                  { header: 'Status', key: 'status', width: 12 },
                  { header: 'Pago em', key: 'pagoEm', width: 14 },
                  { header: 'Forma', key: 'forma' },
                ],
                parcelas.map((p) => ({
                  fornecedor: p.fornecedor?.nome ?? '',
                  descricao: descricaoParcela(p),
                  categoria: p.categoria.nome,
                  centro: p.centroCusto?.nome ?? '',
                  vencimento: formatDate(p.vencimento),
                  valor: p.valor,
                  status: SITUACAO_PARCELA[p.situacao]?.label ?? p.situacao,
                  pagoEm: p.pagoEm ? formatDate(p.pagoEm) : '',
                  forma: p.formaPagamento ? FORMA_PAGAMENTO_LABEL[p.formaPagamento] : '',
                })),
              )
            }
          >
            <Download className="h-4 w-4" /> Exportar (Excel)
          </Button>
          <Button variant="secondary" onClick={() => setCadastros(true)}>
            <Settings2 className="h-4 w-4" /> Categorias
          </Button>
          <Button onClick={() => setNovo(true)}>
            <Plus className="h-4 w-4" /> Nova conta a pagar
          </Button>
        </div>
      </div>

      <TableScroll>
        <table className="w-full min-w-[820px] text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-4 py-3">Fornecedor</th>
              <th className="px-4 py-3">Descrição</th>
              <th className="px-4 py-3">Categoria</th>
              <th className="px-4 py-3">Vencimento</th>
              <th className="px-4 py-3 text-right">Valor</th>
              <th className="px-4 py-3">Situação</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                  Carregando...
                </td>
              </tr>
            ) : parcelas.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-6 text-center text-gray-400">
                  Nenhuma conta no período.
                </td>
              </tr>
            ) : (
              pagina.itens.map((p) => (
                <tr key={p.id} className={p.situacao === 'VENCIDA' ? 'bg-red-50' : ''}>
                  <td className="px-4 py-3 font-medium">{p.fornecedor?.nome ?? '—'}</td>
                  <td className="px-4 py-3">
                    <button
                      className="text-left font-medium text-gray-900 hover:text-green-700 hover:underline"
                      onClick={() => setDetalhe({ id: p.despesaId })}
                    >
                      {descricaoParcela(p)}
                    </button>
                    {p.responsavel && (
                      <p className="text-xs text-gray-500">Resp.: {p.responsavel}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <Badge className="bg-gray-100 text-gray-700">{p.categoria.nome}</Badge>
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(p.vencimento)}</td>
                  <td className="px-4 py-3 text-right font-medium">{formatBRL(p.valor)}</td>
                  <td className="px-4 py-3">
                    <Badge className={SITUACAO_PARCELA[p.situacao]?.className}>
                      {SITUACAO_PARCELA[p.situacao]?.label ?? p.situacao}
                    </Badge>
                    {p.pagoEm && (
                      <p className="mt-0.5 text-xs text-gray-500">em {formatDate(p.pagoEm)}</p>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-1">
                      {!p.pagoEm && (
                        <Button size="sm" onClick={() => setPagando(p)}>
                          Pagar
                        </Button>
                      )}
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => setDetalhe({ id: p.despesaId, editar: true })}
                      >
                        Editar
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setExcluindo(p)}>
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

      {(data?.comprasEstoque.length ?? 0) > 0 && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-gray-800">
              Compras de estoque não pagas ao fornecedor
            </h3>
            <span className="text-xs text-gray-500">
              Pagar aqui ou no Estoque dá no mesmo: as duas telas ficam iguais
            </span>
          </div>
          <TableScroll>
            <table className="w-full min-w-[480px] text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500">
                <tr>
                  <th className="px-4 py-2">Data da compra</th>
                  <th className="px-4 py-2">Fornecedor</th>
                  <th className="px-4 py-2 text-right">Valor</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {data!.comprasEstoque.map((c) => (
                  <tr key={c.id}>
                    <td className="px-4 py-2">{formatDate(c.data)}</td>
                    <td className="px-4 py-2">{c.fornecedor}</td>
                    <td className="px-4 py-2 text-right font-medium">{formatBRL(c.valor)}</td>
                    <td className="px-4 py-2 text-right">
                      <Button size="sm" variant="secondary" onClick={() => setPagandoCompra(c)}>
                        Registrar pagamento
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}

      <DespesaModal modo={novo ? 'conta' : null} onClose={() => setNovo(false)} />
      <CadastrosModal open={cadastros} onClose={() => setCadastros(false)} />
      <DespesaDetalheModal
        id={detalhe?.id ?? null}
        editar={detalhe?.editar}
        onClose={() => setDetalhe(null)}
      />
      <ExcluirParcelaModal parcela={excluindo} onClose={() => setExcluindo(null)} />
      <PagarParcelaModal parcela={pagando} onClose={() => setPagando(null)} />
      <PagarCompraModal compra={pagandoCompra} onClose={() => setPagandoCompra(null)} />
    </div>
  )
}
