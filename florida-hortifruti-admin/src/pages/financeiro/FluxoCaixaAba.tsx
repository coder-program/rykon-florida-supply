import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  ArrowDown,
  ArrowLeftRight,
  ArrowUp,
  Download,
  Landmark,
  PieChart,
  Wallet,
} from 'lucide-react'
import { api } from '../../lib/api'
import { FORMA_PAGAMENTO_LABEL, formatBRL, formatDate } from '../../lib/utils'
import { usePaginado } from '../../lib/usePaginado'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Select } from '../../components/ui/Input'
import { Paginacao } from '../../components/ui/Paginacao'
import { TableScroll } from '../../components/ui/TableScroll'
import { useContasAtivas } from '../../components/ContaBancariaSelect'
import {
  BarrasEntradasSaidas,
  exportarExcel,
  KpiCard,
  PeriodoFiltro,
  Rosca,
  usePeriodo,
} from './comum'

type Movimento = {
  id: string
  fonte: string
  data: string
  tipo: 'ENTRADA' | 'SAIDA'
  origem: string
  categoria: string
  descricao: string
  valor: number
  formaPagamento: string | null
  saldo: number
  // Antes da data do saldo de abertura: aparece, mas não soma de novo
  foraDoSaldo: boolean
  conciliado: boolean
}
type Resposta = {
  conta: { id: string; nome: string } | null
  saldoInicial: number
  entradas: number
  saidas: number
  saldo: number
  saldoFinal: number
  porDia: { dia: string; entradas: number; saidas: number }[]
  porOrigem: { origem: string; tipo: string; valor: number }[]
  saidasPorCategoria: { nome: string; valor: number }[]
  movimentos: Movimento[]
}

// Entradas e saídas realizadas, lidas de cada lugar onde o dinheiro já é registrado:
// recebimentos dos pedidos, contas pagas, comissões, compras de estoque, aportes e reembolsos
export function FluxoCaixaAba() {
  const [periodo, setPeriodo] = usePeriodo()
  const qc = useQueryClient()
  const [tipo, setTipo] = useState('')
  const [conta, setConta] = useState('')
  const [conciliacao, setConciliacao] = useState('')
  const { data: contas = [] } = useContasAtivas()
  const { data, isLoading } = useQuery<Resposta>({
    queryKey: ['financeiro-fluxo', periodo, conta],
    queryFn: () =>
      api
        .get('/financeiro/fluxo-caixa', {
          params: { ...periodo, contaBancariaId: conta || undefined },
        })
        .then((r) => r.data),
  })
  // Conciliação bancária manual: marca o movimento como conferido no extrato
  const conciliar = useMutation({
    mutationFn: (m: Movimento) =>
      api.post('/financeiro/conciliacao', {
        fonte: m.fonte,
        registroId: m.id,
        conciliado: !m.conciliado,
      }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['financeiro-fluxo'] }),
  })
  const movimentos = (data?.movimentos ?? [])
    .filter((m) => !tipo || m.tipo === tipo)
    .filter((m) => !conciliacao || m.conciliado === (conciliacao === 'SIM'))
  const pendentes = (data?.movimentos ?? []).filter((m) => !m.conciliado).length
  const pagina = usePaginado(movimentos)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <PeriodoFiltro value={periodo} onChange={setPeriodo} />
          <div className="w-36">
            <Select label="Tipo" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              <option value="">Todos</option>
              <option value="ENTRADA">Entradas</option>
              <option value="SAIDA">Saídas</option>
            </Select>
          </div>
          {contas.length > 0 && (
            <div className="w-44">
              <Select label="Conta" value={conta} onChange={(e) => setConta(e.target.value)}>
                <option value="">Todas (consolidado)</option>
                {contas.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="w-40">
            <Select
              label="Conciliação"
              value={conciliacao}
              onChange={(e) => setConciliacao(e.target.value)}
            >
              <option value="">Todos</option>
              <option value="NAO">Não conciliados</option>
              <option value="SIM">Conciliados</option>
            </Select>
          </div>
        </div>
        <Button
          variant="secondary"
          disabled={movimentos.length === 0}
          onClick={() =>
            exportarExcel(
              'fluxo-de-caixa',
              [
                { header: 'Data', key: 'data', width: 12 },
                { header: 'Tipo', key: 'tipo', width: 10 },
                { header: 'Descrição', key: 'descricao', width: 40 },
                { header: 'Categoria', key: 'categoria' },
                { header: 'Entrada', key: 'entrada', width: 14 },
                { header: 'Saída', key: 'saida', width: 14 },
                { header: 'Saldo', key: 'saldo', width: 14 },
                { header: 'Conciliado', key: 'conciliado', width: 12 },
              ],
              [...movimentos].reverse().map((m) => ({
                data: formatDate(m.data),
                tipo: m.tipo === 'ENTRADA' ? 'Entrada' : 'Saída',
                descricao: m.descricao,
                categoria: m.categoria,
                entrada: m.tipo === 'ENTRADA' ? m.valor : '',
                saida: m.tipo === 'SAIDA' ? m.valor : '',
                saldo: m.saldo,
                conciliado: m.conciliado ? 'Sim' : 'Não',
              })),
            )
          }
        >
          <Download className="h-4 w-4" /> Exportar (Excel)
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Saldo inicial"
          value={formatBRL(data?.saldoInicial ?? 0)}
          sub={
            data?.conta
              ? `Abertura da conta ${data.conta.nome} e movimentos anteriores`
              : 'Saldos de abertura e movimentos antes do período'
          }
          icon={Landmark}
          color="bg-gray-100 text-gray-600"
        />
        <KpiCard
          label="Entradas no período"
          value={formatBRL(data?.entradas ?? 0)}
          icon={ArrowUp}
          color="bg-green-100 text-green-600"
        />
        <KpiCard
          label="Saídas no período"
          value={formatBRL(data?.saidas ?? 0)}
          icon={ArrowDown}
          color="bg-red-100 text-red-600"
        />
        <KpiCard
          label="Saldo final"
          value={formatBRL(data?.saldoFinal ?? 0)}
          sub={`Saldo do período: ${formatBRL(data?.saldo ?? 0)}`}
          icon={Wallet}
          color="bg-green-100 text-green-700"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[3fr_2fr]">
        <BarrasEntradasSaidas
          titulo="Entradas x Saídas no período"
          icone={ArrowLeftRight}
          dados={(data?.porDia ?? []).map((d) => ({
            rotulo: `${d.dia.slice(8, 10)}/${d.dia.slice(5, 7)}`,
            entradas: d.entradas,
            saidas: d.saidas,
          }))}
        />
        <Rosca
          titulo="Saídas por categoria"
          grupos={data?.saidasPorCategoria ?? []}
          icone={PieChart}
        />
      </div>

      <TableScroll>
        <table className="w-full min-w-[900px] text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-4 py-3">Data</th>
              <th className="px-4 py-3">Tipo</th>
              <th className="px-4 py-3">Descrição</th>
              <th className="px-4 py-3">Categoria</th>
              <th className="px-4 py-3 text-right">Entrada (R$)</th>
              <th className="px-4 py-3 text-right">Saída (R$)</th>
              <th className="px-4 py-3 text-right">Saldo (R$)</th>
              <th className="px-4 py-3 text-center" title={`${pendentes} não conciliado(s)`}>
                Conciliado
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-400">
                  Carregando...
                </td>
              </tr>
            ) : movimentos.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-6 text-center text-gray-400">
                  Nenhum movimento no período.
                </td>
              </tr>
            ) : (
              pagina.itens.map((m) => (
                <tr key={`${m.fonte}-${m.id}`} className={m.foraDoSaldo ? 'text-gray-400' : ''}>
                  <td className="px-4 py-3 whitespace-nowrap">{formatDate(m.data)}</td>
                  <td className="px-4 py-3">
                    <Badge
                      className={
                        m.tipo === 'ENTRADA'
                          ? 'bg-green-100 text-green-700'
                          : 'bg-red-100 text-red-700'
                      }
                    >
                      {m.tipo === 'ENTRADA' ? '↑ Entrada' : '↓ Saída'}
                    </Badge>
                  </td>
                  <td className="px-4 py-3">
                    {m.descricao}
                    {m.formaPagamento && (
                      <span className="block text-xs text-gray-500">
                        {FORMA_PAGAMENTO_LABEL[m.formaPagamento] ?? m.formaPagamento}
                      </span>
                    )}
                    {m.foraDoSaldo && (
                      <span className="block text-xs text-amber-700">
                        Antes do saldo de abertura: não soma no saldo
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3">{m.categoria}</td>
                  <td className="px-4 py-3 text-right font-medium text-green-700">
                    {m.tipo === 'ENTRADA' ? formatBRL(m.valor) : '–'}
                  </td>
                  <td className="px-4 py-3 text-right font-medium text-red-600">
                    {m.tipo === 'SAIDA' ? formatBRL(m.valor) : '–'}
                  </td>
                  <td className="px-4 py-3 text-right">{formatBRL(m.saldo)}</td>
                  <td className="px-4 py-3 text-center">
                    <input
                      type="checkbox"
                      aria-label={`Conciliado: ${m.descricao}`}
                      checked={m.conciliado}
                      disabled={conciliar.isPending}
                      onChange={() => conciliar.mutate(m)}
                      className="h-4 w-4 accent-green-600"
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        <Paginacao pagina={pagina.pagina} total={pagina.total} onChange={pagina.setPagina} />
      </TableScroll>
    </div>
  )
}
