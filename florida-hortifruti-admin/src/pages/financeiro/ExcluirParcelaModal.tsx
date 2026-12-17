import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { formatBRL, formatDate } from '../../lib/utils'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { descricaoParcela, mensagemErro, type Parcela } from './comum'

export type ParcelaAExcluir = Pick<
  Parcela,
  'id' | 'descricao' | 'numero' | 'totalParcelas' | 'valor' | 'vencimento' | 'pagoEm'
>

const ESCOPOS = [
  { valor: 'PARCELA', rotulo: 'Só esta parcela' },
  { valor: 'SEGUINTES', rotulo: 'Esta e as seguintes' },
  { valor: 'SERIE', rotulo: 'A série toda' },
] as const

export const CHAVES_FINANCEIRO = [
  'financeiro-despesa',
  'financeiro-pagar',
  'financeiro-gastos',
  'financeiro-fluxo',
  'financeiro-resumo-geral',
]

// Excluir conta/gasto: parcelada pergunta o escopo; paga pede o estorno antes
export function ExcluirParcelaModal({
  parcela,
  onClose,
  onExcluida,
}: {
  parcela: ParcelaAExcluir | null
  onClose: () => void
  // contaExcluida = não sobrou parcela, a conta toda sumiu
  onExcluida?: (contaExcluida: boolean) => void
}) {
  const qc = useQueryClient()
  const [escopo, setEscopo] = useState<(typeof ESCOPOS)[number]['valor']>('PARCELA')
  const [motivo, setMotivo] = useState('')
  // Depois do estorno a parcela continua aberta aqui para excluir em seguida
  const [estornada, setEstornada] = useState(false)

  const atualizar = () => {
    for (const k of CHAVES_FINANCEIRO) qc.invalidateQueries({ queryKey: [k] })
  }
  const estornar = useMutation({
    mutationFn: () =>
      api.post(`/financeiro/parcelas/${parcela!.id}/estornar`, { motivo: motivo.trim() }),
    onSuccess: () => {
      setEstornada(true)
      atualizar()
    },
  })
  const excluir = useMutation({
    mutationFn: () =>
      api
        .delete(`/financeiro/parcelas/${parcela!.id}`, { params: { escopo } })
        .then((r) => r.data as { contaExcluida: boolean }),
    onSuccess: (r) => {
      atualizar()
      fechar()
      onExcluida?.(r.contaExcluida)
    },
  })

  function fechar() {
    setEscopo('PARCELA')
    setMotivo('')
    setEstornada(false)
    estornar.reset()
    excluir.reset()
    onClose()
  }

  const paga = !!parcela?.pagoEm && !estornada
  const erro = estornar.error ?? excluir.error

  return (
    <Modal open={!!parcela} onClose={fechar} title="Excluir lançamento">
      {parcela && (
        <div className="space-y-4 text-sm">
          <p>
            <strong>{descricaoParcela(parcela)}</strong> · {formatBRL(parcela.valor)} · vence{' '}
            {formatDate(parcela.vencimento)}
          </p>

          {paga ? (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                estornar.mutate()
              }}
            >
              <p className="rounded-lg bg-orange-50 px-3 py-2 text-orange-800">
                Este lançamento está pago (em {formatDate(parcela.pagoEm!)}). Estorne o pagamento
                antes de excluir.
              </p>
              <Input
                label="Motivo do estorno *"
                value={motivo}
                onChange={(e) => setMotivo(e.target.value)}
                required
              />
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={fechar}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={!motivo.trim() || estornar.isPending}>
                  Estornar pagamento
                </Button>
              </div>
            </form>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault()
                excluir.mutate()
              }}
            >
              {estornada && (
                <p className="rounded-lg bg-green-50 px-3 py-2 text-green-800">
                  Pagamento estornado. Agora confirme a exclusão.
                </p>
              )}
              {parcela.totalParcelas > 1 && (
                <fieldset className="space-y-1.5">
                  <legend className="mb-1 font-medium text-gray-800">O que excluir?</legend>
                  {ESCOPOS.map((e) => (
                    <label key={e.valor} className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="escopo"
                        value={e.valor}
                        checked={escopo === e.valor}
                        onChange={() => setEscopo(e.valor)}
                      />
                      {e.rotulo}
                    </label>
                  ))}
                </fieldset>
              )}
              <p className="text-gray-600">
                O lançamento será apagado de vez. Fica registrado no histórico quem excluiu e
                quando.
              </p>
              <div className="flex justify-end gap-2">
                <Button type="button" variant="secondary" onClick={fechar}>
                  Cancelar
                </Button>
                <Button type="submit" variant="danger" disabled={excluir.isPending}>
                  Excluir
                </Button>
              </div>
            </form>
          )}

          {erro && <p className="text-red-600">{mensagemErro(erro)}</p>}
        </div>
      )}
    </Modal>
  )
}
