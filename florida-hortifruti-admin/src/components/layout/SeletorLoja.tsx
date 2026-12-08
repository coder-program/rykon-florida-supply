import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Store } from 'lucide-react'
import { api } from '../../lib/api'
import {
  TODAS_AS_LOJAS,
  type Loja,
  escolherLoja,
  lojaEscolhida,
  lojaValida,
  pagina,
  trocarLoja,
} from '../../lib/loja'

/** Lojas que o usuário pode escolher; com uma só, o painel nem mostra o seletor */
export function useMinhasLojas() {
  const { data: lojas = [] } = useQuery<Loja[]>({
    queryKey: ['lojas-minhas'],
    queryFn: () => api.get('/lojas/minhas').then((r) => r.data),
    staleTime: 5 * 60_000,
  })
  return lojas
}

/** Corrige a loja guardada (primeiro acesso ou loja que não vale mais) e recarrega uma vez */
export function useLojaValida() {
  const lojas = useMinhasLojas()
  useEffect(() => {
    if (lojas.length === 0) return
    const valida = lojaValida(lojas, lojaEscolhida())
    if (valida !== lojaEscolhida()) {
      escolherLoja(valida)
      pagina.recarregar()
    }
  }, [lojas])
  return lojas
}

export function SeletorLoja() {
  const lojas = useMinhasLojas()
  if (lojas.length <= 1) return null
  const atual = lojaEscolhida() ?? lojas[0].id

  return (
    <label className="mx-3 mt-3 flex items-center gap-2 rounded-lg bg-white/10 px-3 py-2 text-sm text-white">
      <Store className="h-4 w-4 shrink-0 text-ember" aria-hidden />
      <span className="sr-only">Loja</span>
      <select
        value={atual}
        onChange={(e) => trocarLoja(e.target.value)}
        className="min-w-0 flex-1 cursor-pointer bg-transparent font-medium outline-none [&>option]:text-gray-900"
      >
        {lojas.map((l) => (
          <option key={l.id} value={l.id}>
            {l.nome}
          </option>
        ))}
        <option value={TODAS_AS_LOJAS}>Todas as lojas (consulta)</option>
      </select>
    </label>
  )
}

/** Aviso fixo no modo "Todas": dá para consultar, não para cadastrar ou alterar */
export function AvisoTodasAsLojas() {
  const lojas = useMinhasLojas()
  if (lojas.length <= 1 || lojaEscolhida() !== TODAS_AS_LOJAS) return null
  return (
    <div
      role="status"
      className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900"
    >
      Você está vendo <strong>todas as lojas</strong>, só para consulta. Para cadastrar ou alterar,
      escolha uma loja no menu.
    </div>
  )
}
