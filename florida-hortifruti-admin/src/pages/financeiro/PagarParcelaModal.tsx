import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import {
  FORMA_PAGAMENTO_LABEL,
  FORMAS_PAGAMENTO,
  formatBRL,
  formatDate,
  hojeISO,
} from '../../lib/utils'
import { comprimirFoto } from '../../components/MarcarEntregueModal'
import { ContaBancariaSelect, comConta } from '../../components/ContaBancariaSelect'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input, Select } from '../../components/ui/Input'
import { descricaoParcela, mensagemErro } from './comum'

// O corpo da API aceita 6 MB; em base64 o arquivo cresce ~1/3
const PDF_MAX = 4 * 1024 * 1024

function lerArquivo(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(r.result as string)
    r.onerror = () => reject(r.error)
    r.readAsDataURL(file)
  })
}

/** Comprovante (obrigatório em todo pagamento): foto reduzida antes de enviar, ou PDF */
export function ComprovanteInput({
  value,
  onChange,
}: {
  value: string
  onChange: (dataUrl: string) => void
}) {
  const [erro, setErro] = useState('')
  return (
    <div className="space-y-1">
      <label className="block text-xs font-medium text-gray-700">
        Comprovante * (foto, imagem ou PDF)
        <input
          type="file"
          accept="image/*,application/pdf"
          className="mt-1 block w-full text-sm text-gray-600 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-2 file:text-sm"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            setErro('')
            if (!file) return onChange('')
            if (file.type === 'application/pdf' && file.size > PDF_MAX) {
              setErro('PDF muito grande (máximo 4 MB).')
              return onChange('')
            }
            try {
              onChange(
                file.type === 'application/pdf'
                  ? await lerArquivo(file)
                  : await comprimirFoto(file),
              )
            } catch {
              setErro('Não foi possível ler o arquivo. Envie uma foto (JPG ou PNG) ou um PDF.')
              onChange('')
            }
          }}
        />
      </label>
      {value.startsWith('data:application/pdf') ? (
        <p className="text-xs text-gray-600">PDF anexado</p>
      ) : (
        value && <img src={value} alt="Prévia do comprovante" className="h-24 rounded border" />
      )}
      {erro && <p className="text-xs text-red-600">{erro}</p>}
    </div>
  )
}

export type ParcelaAPagar = {
  id: string
  descricao: string
  numero: number
  totalParcelas: number
  valor: number
  vencimento: string
}

export function PagarParcelaModal({
  parcela,
  onClose,
}: {
  parcela: ParcelaAPagar | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [form, setForm] = useState({ data: hojeISO(), formaPagamento: 'PIX', comprovante: '' })
  const [conta, setConta] = useState('')

  function fechar() {
    setForm({ data: hojeISO(), formaPagamento: 'PIX', comprovante: '' })
    setConta('')
    pagar.reset()
    onClose()
  }

  const pagar = useMutation({
    mutationFn: () =>
      api.post(`/financeiro/parcelas/${parcela!.id}/pagar`, {
        data: form.data,
        formaPagamento: form.formaPagamento,
        comprovante: form.comprovante || undefined,
        ...comConta(conta),
      }),
    onSuccess: () => {
      for (const k of [
        'financeiro-pagar',
        'financeiro-gastos',
        'financeiro-fluxo',
        'financeiro-resumo-geral',
        'financeiro-despesa',
      ]) {
        qc.invalidateQueries({ queryKey: [k] })
      }
      fechar()
    },
  })

  return (
    <Modal
      open={!!parcela}
      onClose={fechar}
      title="Registrar pagamento"
      closeOnBackdropClick={false}
    >
      {parcela && (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault()
            pagar.mutate()
          }}
        >
          <div className="rounded-lg bg-gray-50 px-3 py-2 text-sm">
            <p className="font-medium text-gray-900">{descricaoParcela(parcela)}</p>
            <p className="text-gray-600">
              {formatBRL(parcela.valor)} · vence em {formatDate(parcela.vencimento)}
            </p>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Input
              label="Data do pagamento *"
              type="date"
              max={hojeISO()}
              value={form.data}
              onChange={(e) => setForm((f) => ({ ...f, data: e.target.value }))}
              required
            />
            <Select
              label="Forma de pagamento *"
              value={form.formaPagamento}
              onChange={(e) => setForm((f) => ({ ...f, formaPagamento: e.target.value }))}
            >
              {FORMAS_PAGAMENTO.map((f) => (
                <option key={f} value={f}>
                  {FORMA_PAGAMENTO_LABEL[f]}
                </option>
              ))}
            </Select>
          </div>
          <ContaBancariaSelect value={conta} onChange={setConta} />
          <ComprovanteInput
            value={form.comprovante}
            onChange={(comprovante) => setForm((f) => ({ ...f, comprovante }))}
          />
          <p className="text-xs text-gray-500">
            O pagamento entra automaticamente em Gastos Operacionais e no Fluxo de Caixa.
          </p>
          {pagar.error && <p className="text-sm text-red-600">{mensagemErro(pagar.error)}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={pagar.isPending || !form.comprovante}>
              {pagar.isPending
                ? 'Registrando...'
                : `Confirmar pagamento de ${formatBRL(parcela.valor)}`}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
