import { useQuery } from '@tanstack/react-query'
import {
  AlertTriangle,
  ArrowDown,
  ArrowDownCircle,
  ArrowLeftRight,
  ArrowUp,
  ArrowUpCircle,
  BarChart3,
  Calendar,
  CalendarDays,
  Clock,
  Landmark,
  Layers,
  Percent,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import { api } from '../../lib/api'
import { ComparativoLojas } from '../../components/ComparativoLojas'
import { cn, formatBRL, formatDate } from '../../lib/utils'
import { Badge } from '../../components/ui/Badge'
import {
  BarrasEntradasSaidas,
  descricaoParcela,
  KpiCard,
  PeriodoFiltro,
  Rosca,
  usePeriodo,
  type Parcela,
  type Total,
} from './comum'

type Resposta = {
  aReceber: Total
  receberVencido: Total
  // aPagar e comissoesPendentes = todas as datas; *Periodo = só o período escolhido
  aPagar: Total
  aPagarPeriodo: Total
  pagarVencido: Total
  aPagar7dias: Total
  aPagar30dias: Total
  gastos: Total
  gastosPorCategoria: { nome: string; valor: number }[]
  comissoesPendentes: Total
  comissoesPendentesPeriodo: Total
  entradas: number
  saidas: number
  saldo: number
  resultado: {
    recebimentos: number
    outrasEntradas: number
    contasEGastos: number
    comprasEstoque: number
    comissoes: number
    operacional: number
    outrasSaidas: number
  }
  saldoAtual: number
  projecao30dias: { receber: number; pagar: number; saldo: number }
  meses: { mes: string; entradas: number; saidas: number; saldo: number }[]
  proximosVencimentos: Parcela[]
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']

function Atencao({
  titulo,
  total,
  icone: Icone,
  cor,
}: {
  titulo: string
  total?: Total
  icone: any
  cor: string
}) {
  return (
    <div className={cn('flex items-center gap-3 rounded-xl px-4 py-3', cor)}>
      <Icone className="h-7 w-7 shrink-0" />
      <div>
        <p className="text-sm font-medium">{titulo}</p>
        <p className="text-xl font-bold">{formatBRL(total?.valor ?? 0)}</p>
        <p className="text-xs opacity-80">{total?.quantidade ?? 0} conta(s)</p>
      </div>
    </div>
  )
}

// Visão consolidada: o que há a receber e a pagar hoje, e o resultado (caixa) do período
export function ResumoAba() {
  const [periodo, setPeriodo] = usePeriodo()
  const { data: r } = useQuery<Resposta>({
    queryKey: ['financeiro-resumo-geral', periodo],
    queryFn: () =>
      api.get('/financeiro/resumo-financeiro', { params: periodo }).then((x) => x.data),
  })
  // Operacional = vendas menos custos da operação; aportes e reembolsos vêm à parte
  const linhasResultado = r
    ? [
        ['Receitas (recebimentos de pedidos)', r.resultado.recebimentos],
        ['Contas a pagar e gastos (pagos)', -r.resultado.contasEGastos],
        ['Compras de estoque (pagas)', -r.resultado.comprasEstoque],
        ['Comissões (pagas)', -r.resultado.comissoes],
      ].filter(([, v], i) => i < 1 || v !== 0)
    : []
  const linhasNaoOperacionais = r
    ? [
        ['Aportes de sócios', r.resultado.outrasEntradas],
        ['Reembolsos e devoluções de aporte', -r.resultado.outrasSaidas],
      ].filter(([, v]) => v !== 0)
    : []
  const linha = ([rotulo, valor]: (string | number)[]) => (
    <div key={rotulo as string} className="flex justify-between gap-2 py-2">
      <dt className="text-gray-600">{rotulo}</dt>
      <dd className={cn('font-medium', (valor as number) < 0 ? 'text-red-600' : 'text-gray-900')}>
        {formatBRL(valor as number)}
      </dd>
    </div>
  )

  return (
    <div className="space-y-6">
      <PeriodoFiltro value={periodo} onChange={setPeriodo} />
      <ComparativoLojas inicio={periodo.inicio} fim={periodo.fim} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Contas a receber"
          value={formatBRL(r?.aReceber.valor ?? 0)}
          sub={`${r?.aReceber.quantidade ?? 0} pedido(s) · vencido ${formatBRL(r?.receberVencido.valor ?? 0)}`}
          icon={ArrowUpCircle}
          color="bg-green-100 text-green-700"
        />
        <KpiCard
          label="Contas a pagar (vencem no período)"
          value={formatBRL(r?.aPagarPeriodo?.valor ?? 0)}
          sub={`${r?.aPagarPeriodo?.quantidade ?? 0} conta(s) · Todas as datas: ${formatBRL(r?.aPagar.valor ?? 0)} (${r?.aPagar.quantidade ?? 0})`}
          icon={ArrowDownCircle}
          color="bg-red-100 text-red-600"
        />
        <KpiCard
          label="Gastos do período"
          value={formatBRL(r?.gastos.valor ?? 0)}
          sub={`${r?.gastos.quantidade ?? 0} lançamento(s)`}
          icon={Layers}
          color="bg-green-100 text-green-700"
        />
        <KpiCard
          label="Comissões pendentes (pedidos do período)"
          value={formatBRL(r?.comissoesPendentesPeriodo?.valor ?? 0)}
          sub={`${r?.comissoesPendentesPeriodo?.quantidade ?? 0} comissão(ões) · Todas as datas: ${formatBRL(r?.comissoesPendentes.valor ?? 0)} (${r?.comissoesPendentes.quantidade ?? 0})`}
          icon={Percent}
          color="bg-green-100 text-green-700"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
        <KpiCard
          label="Entradas no período"
          value={formatBRL(r?.entradas ?? 0)}
          icon={ArrowUp}
          color="bg-green-100 text-green-600"
        />
        <KpiCard
          label="Saídas no período"
          value={formatBRL(r?.saidas ?? 0)}
          icon={ArrowDown}
          color="bg-red-100 text-red-600"
        />
        <KpiCard
          label="Saldo do período"
          value={formatBRL(r?.saldo ?? 0)}
          icon={Wallet}
          color="bg-green-100 text-green-700"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <KpiCard
          label="Saldo atual nas contas"
          value={formatBRL(r?.saldoAtual ?? 0)}
          sub="Consolidado das contas bancárias"
          icon={Landmark}
          color="bg-sky-100 text-sky-700"
        />
        <KpiCard
          label="Saldo projetado (30 dias)"
          value={formatBRL(r?.projecao30dias.saldo ?? 0)}
          sub={`+ ${formatBRL(r?.projecao30dias.receber ?? 0)} a receber · − ${formatBRL(r?.projecao30dias.pagar ?? 0)} a pagar`}
          icon={TrendingUp}
          color="bg-green-100 text-green-700"
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <BarrasEntradasSaidas
          titulo="Fluxo de caixa (últimos 6 meses)"
          icone={BarChart3}
          dados={(r?.meses ?? []).map((m) => ({
            rotulo: `${MESES[Number(m.mes.slice(5, 7)) - 1]}/${m.mes.slice(2, 4)}`,
            entradas: m.entradas,
            saidas: m.saidas,
          }))}
        />
        <Rosca
          titulo="Gastos por categoria (período)"
          grupos={r?.gastosPorCategoria ?? []}
          icone={Layers}
        />
      </div>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <div className="rounded-xl border border-gray-200 bg-white p-4">
          <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-800">
            <ArrowLeftRight className="h-4 w-4 text-green-700" /> Resultado do período
          </p>
          <dl className="divide-y divide-gray-100 text-sm">
            {linhasResultado.map(linha)}
            <div className="flex justify-between gap-2 py-2">
              <dt className="font-semibold text-gray-800">Resultado operacional</dt>
              <dd
                className={cn(
                  'font-semibold',
                  (r?.resultado.operacional ?? 0) < 0 ? 'text-red-600' : 'text-gray-900',
                )}
              >
                {formatBRL(r?.resultado.operacional ?? 0)}
              </dd>
            </div>
            {linhasNaoOperacionais.map(linha)}
            <div className="flex justify-between gap-2 rounded-lg bg-green-50 px-2 py-2">
              <dt className="font-semibold text-gray-800">Resultado do período (caixa)</dt>
              <dd
                className={cn('font-bold', (r?.saldo ?? 0) < 0 ? 'text-red-600' : 'text-green-700')}
              >
                {formatBRL(r?.saldo ?? 0)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-gray-200 bg-white p-4">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-800">
              <CalendarDays className="h-4 w-4 text-green-700" /> Próximos vencimentos
            </p>
            {(r?.proximosVencimentos.length ?? 0) === 0 ? (
              <p className="text-sm text-gray-400">Nenhuma conta a vencer.</p>
            ) : (
              <table className="w-full text-sm">
                <thead className="text-left text-xs text-gray-500">
                  <tr>
                    <th className="py-1">Descrição</th>
                    <th className="py-1">Categoria</th>
                    <th className="py-1">Vencimento</th>
                    <th className="py-1 text-right">Valor</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {r!.proximosVencimentos.map((p) => (
                    <tr key={p.id}>
                      <td className="py-1.5">{descricaoParcela(p)}</td>
                      <td className="py-1.5">
                        <Badge className="bg-blue-50 text-blue-700">{p.categoria.nome}</Badge>
                      </td>
                      <td className="py-1.5">{formatDate(p.vencimento)}</td>
                      <td className="py-1.5 text-right font-medium">{formatBRL(p.valor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
          <div>
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold text-gray-800">
              <AlertTriangle className="h-4 w-4 text-orange-500" /> Contas em atenção
            </p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <Atencao
                titulo="Vencidas"
                total={r?.pagarVencido}
                icone={AlertTriangle}
                cor="bg-red-50 text-red-700"
              />
              <Atencao
                titulo="A vencer (7 dias)"
                total={r?.aPagar7dias}
                icone={Clock}
                cor="bg-yellow-50 text-yellow-800"
              />
              <Atencao
                titulo="A vencer (30 dias)"
                total={r?.aPagar30dias}
                icone={Calendar}
                cor="bg-green-50 text-green-800"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
