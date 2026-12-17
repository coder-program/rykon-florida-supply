import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BellRing, X } from 'lucide-react'
import { api } from '../../lib/api'
import { formatBRL, hojeISO } from '../../lib/utils'
import { useAuth } from '../../contexts/useAuth'
import { Button } from '../ui/Button'
import { descricaoParcela, type Parcela } from '../../pages/financeiro/comum'
import { PagarParcelaModal, type ParcelaAPagar } from '../../pages/financeiro/PagarParcelaModal'

type Lembrete = Parcela & { venceHoje: boolean }

// Guarda o dia em que foi fechado: com a aba aberta a noite toda, volta no dia seguinte
const CHAVE_FECHADO = 'lembrete-contas-pagar:fechado-em'

// Contas que vencem hoje e amanhã, no topo de todas as telas, só para o ADMINISTRATIVO
// (quem controla os pagamentos). Fechar esconde até o dia seguinte.
export function LembreteContasPagar() {
  const { usuario } = useAuth()
  const ativo = usuario?.papel === 'ADMINISTRATIVO'
  const [fechadoEm, setFechadoEm] = useState(() => localStorage.getItem(CHAVE_FECHADO))
  const [pagando, setPagando] = useState<ParcelaAPagar | null>(null)
  const { data: contas = [] } = useQuery<Lembrete[]>({
    queryKey: ['financeiro-pagar', 'lembretes'],
    queryFn: () => api.get('/financeiro/lembretes-vencimento').then((r) => r.data),
    enabled: ativo,
    refetchInterval: 30 * 60_000,
  })

  if (!ativo || fechadoEm === hojeISO() || contas.length === 0) return null
  const total = contas.reduce((s, c) => s + c.valor, 0)

  return (
    <div
      role="status"
      className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900"
    >
      <div className="flex items-start gap-2">
        <BellRing className="mt-0.5 h-4 w-4 shrink-0" />
        <div className="min-w-0 flex-1">
          <p className="font-semibold">
            {contas.length} conta(s) a pagar vencendo hoje ou amanhã · {formatBRL(total)}
          </p>
          <ul className="mt-1 space-y-1">
            {contas.map((c) => (
              <li key={c.id} className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className={c.venceHoje ? 'font-medium text-red-700' : ''}>
                  {c.venceHoje ? 'Hoje' : 'Amanhã'}
                </span>
                <span>
                  {descricaoParcela(c)}
                  {c.fornecedor ? ` · ${c.fornecedor.nome}` : ''} · {formatBRL(c.valor)}
                </span>
                <Button size="sm" variant="secondary" onClick={() => setPagando(c)}>
                  Pagar
                </Button>
              </li>
            ))}
          </ul>
        </div>
        <button
          type="button"
          className="rounded p-1 hover:bg-amber-100"
          aria-label="Fechar lembrete até amanhã"
          title="Fechar até amanhã"
          onClick={() => {
            localStorage.setItem(CHAVE_FECHADO, hojeISO())
            setFechadoEm(hojeISO())
          }}
        >
          <X className="h-4 w-4" />
        </button>
      </div>
      <PagarParcelaModal parcela={pagando} onClose={() => setPagando(null)} />
    </div>
  )
}
