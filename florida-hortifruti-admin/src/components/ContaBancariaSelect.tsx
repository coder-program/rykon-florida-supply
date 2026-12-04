import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { Select } from './ui/Input'

type ContaAtiva = { id: string; nome: string; banco: string | null }

export function useContasAtivas() {
  return useQuery<ContaAtiva[]>({
    queryKey: ['contas-bancarias-ativas'],
    queryFn: () => api.get('/financeiro/contas-bancarias/ativas').then((r) => r.data),
    staleTime: 60_000,
  })
}

/** Só manda a conta quando foi escolhida (lançamentos sem conta continuam aceitos) */
export const comConta = (contaBancariaId: string) => (contaBancariaId ? { contaBancariaId } : {})

// Conta bancária de um recebimento ou pagamento; sem contas cadastradas, não aparece
export function ContaBancariaSelect({
  value,
  onChange,
  label = 'Conta bancária',
}: {
  value: string
  onChange: (id: string) => void
  label?: string
}) {
  const { data: contas = [] } = useContasAtivas()
  if (contas.length === 0) return null
  return (
    <Select label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Selecione a conta</option>
      {contas.map((c) => (
        <option key={c.id} value={c.id}>
          {c.banco && c.banco !== c.nome ? `${c.nome} (${c.banco})` : c.nome}
        </option>
      ))}
    </Select>
  )
}
