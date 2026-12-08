import { useQuery } from '@tanstack/react-query'
import { Store } from 'lucide-react'
import { api } from '../lib/api'
import { formatBRL } from '../lib/utils'
import { TODAS_AS_LOJAS, lojaEscolhida } from '../lib/loja'
import { useMinhasLojas } from './layout/SeletorLoja'
import { TableScroll } from './ui/TableScroll'

type Linha = {
  vendas: number
  pedidos: number
  caixas: number
  aReceber: number
  receberVencido: number
  aPagar: number
  entradas: number
  saidas: number
  saldo: number
}
type Resposta = { lojas: (Linha & { lojaId: string; nome: string })[]; total: Linha }

const COLUNAS: [keyof Linha, string, 'dinheiro' | 'numero'][] = [
  ['vendas', 'Vendas', 'dinheiro'],
  ['pedidos', 'Pedidos', 'numero'],
  ['caixas', 'Caixas', 'numero'],
  ['aReceber', 'A receber', 'dinheiro'],
  ['receberVencido', 'Vencido', 'dinheiro'],
  ['aPagar', 'A pagar', 'dinheiro'],
  ['entradas', 'Entradas', 'dinheiro'],
  ['saidas', 'Saídas', 'dinheiro'],
  ['saldo', 'Saldo do período', 'dinheiro'],
]

const formatar = (v: number, tipo: 'dinheiro' | 'numero') =>
  tipo === 'dinheiro' ? formatBRL(v) : v.toLocaleString('pt-BR')

/**
 * Quadro "Por loja": só no modo "Todas as lojas", para comparar as lojas no mesmo período.
 * Cada linha usa as mesmas contas do dashboard e do resumo financeiro da própria loja.
 */
export function ComparativoLojas({ inicio, fim }: { inicio: string; fim: string }) {
  const lojas = useMinhasLojas()
  const ativo = lojas.length > 1 && lojaEscolhida() === TODAS_AS_LOJAS
  const { data, isLoading, isError } = useQuery<Resposta>({
    queryKey: ['comparativo-lojas', inicio, fim],
    queryFn: () => api.get('/relatorios/por-loja', { params: { inicio, fim } }).then((r) => r.data),
    enabled: ativo,
  })
  if (!ativo) return null

  return (
    <section className="rounded-xl border border-gray-200 bg-white">
      <h2 className="flex items-center gap-2 border-b border-gray-100 px-4 py-3 text-sm font-semibold text-gray-800">
        <Store className="h-4 w-4 text-ember" aria-hidden /> Por loja
      </h2>
      {isLoading && <p className="brand-loading p-4 text-sm text-gray-400">Carregando...</p>}
      {isError && (
        <p className="p-4 text-sm text-red-600">Não foi possível carregar o comparativo.</p>
      )}
      {data && (
        <TableScroll>
          <table className="w-full text-sm">
            <thead className="border-b border-gray-200 bg-gray-50">
              <tr>
                <th className="px-4 py-2 text-left text-xs font-medium text-gray-500">Loja</th>
                {COLUNAS.map(([campo, titulo]) => (
                  <th
                    key={campo}
                    className="whitespace-nowrap px-4 py-2 text-right text-xs font-medium text-gray-500"
                  >
                    {titulo}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {data.lojas.map((l) => (
                <tr key={l.lojaId}>
                  <td className="whitespace-nowrap px-4 py-2 font-medium text-gray-900">
                    {l.nome}
                  </td>
                  {COLUNAS.map(([campo, , tipo]) => (
                    <td
                      key={campo}
                      className="whitespace-nowrap px-4 py-2 text-right text-gray-700"
                    >
                      {formatar(l[campo], tipo)}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
            <tfoot className="border-t-2 border-gray-200 bg-gray-50 font-semibold">
              <tr>
                <td className="px-4 py-2 text-gray-900">Total</td>
                {COLUNAS.map(([campo, , tipo]) => (
                  <td key={campo} className="whitespace-nowrap px-4 py-2 text-right text-gray-900">
                    {formatar(data.total[campo], tipo)}
                  </td>
                ))}
              </tr>
            </tfoot>
          </table>
        </TableScroll>
      )}
    </section>
  )
}
