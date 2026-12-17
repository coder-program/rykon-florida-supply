import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { formatBRL, hojeISO } from '../lib/utils'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { Input } from './ui/Input'
import { ContaBancariaSelect, comConta, useFaltaConta } from './ContaBancariaSelect'

export type CompraAPagar = { id: string; fornecedor: string; valor?: number }

// Telas que mostram o pagamento da compra: o mesmo registro no Estoque e em Contas a Pagar
export function atualizarTelasDaCompra(qc: ReturnType<typeof useQueryClient>) {
  for (const k of [
    'rel-compras',
    'financeiro-pagar',
    'financeiro-fluxo',
    'financeiro-resumo-geral',
  ]) {
    qc.invalidateQueries({ queryKey: [k] })
  }
}

// Pagamento ao fornecedor de uma compra de estoque (vale para todos os lotes da compra)
export function PagarCompraModal({
  compra,
  onClose,
}: {
  compra: CompraAPagar | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [data, setData] = useState(hojeISO)
  const [conta, setConta] = useState('')
  const faltaConta = useFaltaConta(conta)

  function fechar() {
    setData(hojeISO())
    setConta('')
    pagar.reset()
    onClose()
  }

  const pagar = useMutation({
    mutationFn: () =>
      api.patch(`/estoque/compras/${compra!.id}/pagamento`, {
        pago: true,
        dataPagamento: data,
        ...comConta(conta),
      }),
    onSuccess: () => {
      atualizarTelasDaCompra(qc)
      fechar()
    },
  })

  return (
    <Modal open={!!compra} onClose={fechar} title="Pagamento da compra de estoque" size="sm">
      {compra && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            pagar.mutate()
          }}
        >
          <p className="text-sm text-gray-600">
            {compra.fornecedor}
            {compra.valor !== undefined && (
              <strong className="ml-1 text-gray-900">{formatBRL(compra.valor)}</strong>
            )}
          </p>
          <Input
            label="Data do pagamento *"
            type="date"
            max={hojeISO()}
            value={data}
            onChange={(e) => setData(e.target.value)}
            required
          />
          <ContaBancariaSelect value={conta} onChange={setConta} obrigatoria />
          <p className="text-xs text-gray-500">
            Fica igual no Estoque e em Contas a Pagar, e entra uma vez só no Fluxo de Caixa.
          </p>
          {pagar.isError && (
            <p className="text-xs text-red-600">
              {(pagar.error as any)?.response?.data?.message ??
                'Não foi possível registrar o pagamento.'}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pagar.isPending || faltaConta}>
              {pagar.isPending ? 'Salvando...' : 'Confirmar pagamento'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
