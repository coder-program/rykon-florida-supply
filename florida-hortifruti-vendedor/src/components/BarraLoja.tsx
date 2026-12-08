import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Store } from 'lucide-react'
import { api } from '../lib/api'
import { type Loja, escolherLoja, lojaEscolhida, lojaValida } from '../lib/loja'

/** Barra no topo para quem trabalha em mais de uma loja; com uma loja só, não aparece */
export function BarraLoja() {
  const { data: lojas = [] } = useQuery<Loja[]>({
    queryKey: ['lojas-minhas'],
    queryFn: () => api.get('/lojas/minhas').then((r) => r.data),
    staleTime: 5 * 60_000,
  })

  // Primeiro acesso ou loja que não vale mais: fica na primeira e recarrega uma vez
  useEffect(() => {
    if (lojas.length === 0) return
    const valida = lojaValida(lojas, lojaEscolhida())
    if (valida !== lojaEscolhida()) {
      escolherLoja(valida)
      window.location.reload()
    }
  }, [lojas])

  if (lojas.length <= 1) return null
  return (
    <label className="flex items-center gap-2 bg-green-900 px-4 py-2 text-sm text-white">
      <Store className="h-4 w-4 shrink-0 text-amber-300" aria-hidden />
      <span className="text-green-100">Loja:</span>
      <select
        value={lojaEscolhida() ?? lojas[0].id}
        onChange={(e) => {
          // Recarrega para nenhuma tela ficar com dados da loja anterior
          escolherLoja(e.target.value)
          window.location.reload()
        }}
        className="min-w-0 flex-1 bg-transparent font-semibold outline-none [&>option]:text-gray-900"
      >
        {lojas.map((l) => (
          <option key={l.id} value={l.id}>
            {l.nome}
          </option>
        ))}
      </select>
    </label>
  )
}
