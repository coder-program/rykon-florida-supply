import { useQuery } from '@tanstack/react-query'
import { api } from '../lib/api'
import { formatBRL } from '../lib/utils'
import { Input, Select } from './ui/Input'

export type ComissaoForm = {
  representanteId: string
  percentual: string
  outro: boolean
  /** Modalidade: valor fixo em reais no lugar do percentual */
  fixo: boolean
  valorFixo: string
}

export const COMISSAO_VAZIA: ComissaoForm = {
  representanteId: '',
  percentual: '',
  outro: false,
  fixo: false,
  valorFixo: '',
}

const OPCOES = ['3', '4', '5']

type Representante = { id: string; nome: string; papel: string; tambemMotorista?: boolean }

const ROTULO_PAPEL: Record<string, string> = {
  VENDEDOR: 'vendedor',
  SUPERVISOR: 'supervisor',
  MOTORISTA: 'motorista',
  REVENDEDOR: 'revendedor',
}

const numero = (s: string) => Number(s.replace(',', '.'))

/** Percentual digitado ("4,5") como número; inválido = NaN */
export function percentualComissao(form: ComissaoForm) {
  return numero(form.percentual)
}

/** Corpo do PUT /comissoes/pedido/:id: percentual ou valor fixo */
export function payloadComissao(form: ComissaoForm) {
  if (!form.representanteId) return { representanteId: null }
  return form.fixo
    ? { representanteId: form.representanteId, valorFixo: numero(form.valorFixo.trim()) }
    : { representanteId: form.representanteId, percentual: percentualComissao(form) }
}

/** Valor da comissão sobre o valor final da venda (não muda o que o cliente paga) */
export function valorDaComissao(valorVenda: number, form: ComissaoForm) {
  if (!form.representanteId) return 0
  if (form.fixo) return numero(form.valorFixo) > 0 ? numero(form.valorFixo) : 0
  const pct = percentualComissao(form)
  if (!(pct > 0)) return 0
  return Math.round(valorVenda * pct) / 100
}

/** Erro do formulário de comissão, ou null se estiver ok (vazio = sem comissão) */
export function erroComissao(form: ComissaoForm) {
  if (!form.representanteId) return null
  if (form.fixo) {
    const ok = /^\d+([.,]\d{1,2})?$/.test(form.valorFixo.trim()) && numero(form.valorFixo) > 0
    return ok ? null : 'Informe o valor fixo da comissão em reais.'
  }
  const pct = percentualComissao(form)
  if (!(pct > 0) || pct > 100) return 'Informe um percentual de comissão entre 0 e 100.'
  return null
}

// Representante e comissão (percentual ou valor fixo), opcionais. Administrador, financeiro e
// supervisor veem.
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
          Opcional · não aparece para o cliente
        </span>
      </p>
      <Select
        label="Representante responsável"
        value={value.representanteId}
        onChange={(e) =>
          onChange({
            ...value,
            representanteId: e.target.value,
            ...(e.target.value ? {} : { percentual: '', outro: false, fixo: false, valorFixo: '' }),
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
          <fieldset>
            <legend className="mb-1 text-xs font-medium text-gray-700">Modalidade *</legend>
            <div className="flex flex-wrap items-center gap-4 text-sm text-gray-700">
              {[
                { fixo: false, label: 'Percentual (%)' },
                { fixo: true, label: 'Valor fixo (R$)' },
              ].map((m) => (
                <label key={m.label} className="flex min-h-10 items-center gap-1.5">
                  <input
                    type="radio"
                    name="modalidade-comissao"
                    className="h-4 w-4 accent-green-600"
                    checked={value.fixo === m.fixo}
                    onChange={() => onChange({ ...value, fixo: m.fixo })}
                  />
                  {m.label}
                </label>
              ))}
            </div>
          </fieldset>
          {value.fixo ? (
            <div className="w-48">
              <Input
                label="Valor da comissão (R$) *"
                inputMode="decimal"
                placeholder="Ex.: 25,00"
                value={value.valorFixo}
                onChange={(e) => onChange({ ...value, valorFixo: e.target.value })}
              />
            </div>
          ) : (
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
          )}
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
                  Valor da comissão (
                  {value.fixo ? 'fixo' : `${percentualComissao(value).toLocaleString('pt-BR')}%`})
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
