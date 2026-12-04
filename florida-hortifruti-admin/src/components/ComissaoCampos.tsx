import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { formatBRL } from '../lib/utils'
import { Input, Select } from './ui/Input'

export type ComissaoForm = { representanteId: string; percentual: string; outro: boolean }

export const COMISSAO_VAZIA: ComissaoForm = { representanteId: '', percentual: '', outro: false }

const OPCOES = ['3', '4', '5']

type Representante = { id: string; nome: string; papel: string; tambemMotorista?: boolean }

const ROTULO_PAPEL: Record<string, string> = {
  VENDEDOR: 'vendedor',
  SUPERVISOR: 'supervisor',
  MOTORISTA: 'motorista',
  REVENDEDOR: 'revendedor',
}

/** Percentual digitado ("4,5") como número; inválido = NaN */
export function percentualComissao(form: ComissaoForm) {
  return Number(form.percentual.replace(',', '.'))
}

/** Valor da comissão sobre o valor final da venda (não muda o que o cliente paga) */
export function valorDaComissao(valorVenda: number, form: ComissaoForm) {
  const pct = percentualComissao(form)
  if (!form.representanteId || !(pct > 0)) return 0
  return Math.round(valorVenda * pct) / 100
}

/** Erro do formulário de comissão, ou null se estiver ok (vazio = sem comissão) */
export function erroComissao(form: ComissaoForm) {
  if (!form.representanteId) return null
  const pct = percentualComissao(form)
  if (!(pct > 0) || pct > 100) return 'Informe um percentual de comissão entre 0 e 100.'
  return null
}

// Representante e percentual da comissão (opcionais). Só administrador e financeiro veem.
export function ComissaoCampos({
  value,
  onChange,
  valorVenda,
  aviso,
}: {
  value: ComissaoForm
  onChange: (v: ComissaoForm) => void
  valorVenda: number
  aviso?: string
}) {
  const { data: representantes = [] } = useQuery<Representante[]>({
    queryKey: ['comissoes-representantes'],
    queryFn: () => api.get('/comissoes/representantes').then((r) => r.data),
  })
  const erro = erroComissao(value)

  return (
    <div className="space-y-3 rounded-lg border border-gray-200 p-3">
      <p className="flex flex-wrap items-center gap-2 text-sm font-semibold text-gray-800">
        Comissão do representante
        <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
          Opcional · só administrador e financeiro veem
        </span>
      </p>
      <Select
        label="Representante responsável"
        value={value.representanteId}
        onChange={(e) =>
          onChange({
            ...value,
            representanteId: e.target.value,
            ...(e.target.value ? {} : { percentual: '', outro: false }),
          })
        }
      >
        <option value="">Sem comissão</option>
        {representantes.map((r) => (
          <option key={r.id} value={r.id}>
            {r.nome} (
            {r.papel === 'REVENDEDOR' && r.tambemMotorista
              ? 'motorista comercial'
              : (ROTULO_PAPEL[r.papel] ?? r.papel)}
            )
          </option>
        ))}
      </Select>
      {value.representanteId && (
        <>
          <div className="flex flex-wrap items-end gap-x-4 gap-y-2">
            <fieldset>
              <legend className="mb-1 text-xs font-medium text-gray-700">
                Percentual de comissão *
              </legend>
              <div className="flex flex-wrap items-center gap-3 text-sm text-gray-700">
                {OPCOES.map((p) => (
                  <label key={p} className="flex min-h-10 items-center gap-1.5">
                    <input
                      type="radio"
                      name="percentual-comissao"
                      className="h-4 w-4 accent-green-600"
                      checked={!value.outro && value.percentual === p}
                      onChange={() => onChange({ ...value, percentual: p, outro: false })}
                    />
                    {p}%
                  </label>
                ))}
                <label className="flex min-h-10 items-center gap-1.5">
                  <input
                    type="radio"
                    name="percentual-comissao"
                    className="h-4 w-4 accent-green-600"
                    checked={value.outro}
                    onChange={() => onChange({ ...value, percentual: '', outro: true })}
                  />
                  Outro
                </label>
              </div>
            </fieldset>
            <div className="w-32">
              <Input
                label="Outro percentual (%)"
                inputMode="decimal"
                placeholder="Ex.: 4,5"
                disabled={!value.outro}
                value={value.outro ? value.percentual : ''}
                onChange={(e) => onChange({ ...value, percentual: e.target.value })}
              />
            </div>
          </div>
          {erro ? (
            <p className="text-xs text-red-600">{erro}</p>
          ) : (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <div className="rounded-lg bg-gray-50 px-3 py-2">
                <p className="text-xs text-gray-500">Valor dos produtos (sem entrega)</p>
                <p className="font-semibold text-gray-900">{formatBRL(valorVenda)}</p>
              </div>
              <div className="rounded-lg bg-green-50 px-3 py-2">
                <p className="text-xs text-gray-500">
                  Valor da comissão ({percentualComissao(value).toLocaleString('pt-BR')}%)
                </p>
                <p className="font-semibold text-green-700">
                  {formatBRL(valorDaComissao(valorVenda, value))}
                </p>
              </div>
              <p className="flex items-center rounded-lg bg-green-50 px-3 py-2 text-xs text-green-800">
                A comissão não altera o total cobrado do cliente.
              </p>
            </div>
          )}
          {aviso && (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{aviso}</p>
          )}
        </>
      )}
    </div>
  )
}
