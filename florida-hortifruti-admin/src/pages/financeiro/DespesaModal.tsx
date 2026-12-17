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
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input, MoneyInput, Select } from '../../components/ui/Input'
import { descricaoParcela, mensagemErro, useCadastros, useFornecedores } from './comum'
import { ComprovanteInput } from './PagarParcelaModal'
import { ContaBancariaSelect, comConta } from '../../components/ContaBancariaSelect'

type ParcelaForm = { valor: number; vencimento: string }

/** Mesmo dia nos meses seguintes (31/01 → 28/02); o centavo que sobra vai na última parcela */
export function gerarParcelas(total: number, qtd: number, primeiro: string): ParcelaForm[] {
  if (!(total > 0) || !(qtd >= 1) || !primeiro) return []
  const base = Math.floor((total * 100) / qtd) / 100
  const [ano, mes, dia] = primeiro.split('-').map(Number)
  return Array.from({ length: qtd }, (_, i) => {
    const ultimoDia = new Date(Date.UTC(ano, mes - 1 + i + 1, 0)).getUTCDate()
    const d = new Date(Date.UTC(ano, mes - 1 + i, Math.min(dia, ultimoDia)))
    const valor = i === qtd - 1 ? Math.round((total - base * (qtd - 1)) * 100) / 100 : base
    return { valor, vencimento: d.toISOString().slice(0, 10) }
  })
}

export type ItemDespesaForm = { categoriaId: string; descricao: string; valor: number }

export const DADOS_VAZIOS = {
  descricao: '',
  categoriaId: '',
  centroCustoId: '',
  fornecedorId: '',
  responsavel: '',
  observacao: '',
  // Detalhe por categoria (fatura do cartão); vazio = a conta toda na categoria dela
  itens: [] as ItemDespesaForm[],
}
export type DadosDespesa = typeof DADOS_VAZIOS

const centavos = (v: number) => Math.round(v * 100) / 100

/** Erro dos itens: categoria e valor em cada um e soma igual ao total da conta */
export function erroItens(itens: ItemDespesaForm[], total: number) {
  if (!itens.length) return null
  if (itens.some((i) => !i.categoriaId || !(i.valor > 0)))
    return 'Informe a categoria e o valor de cada item.'
  const soma = centavos(itens.reduce((s, i) => s + i.valor, 0))
  return Math.abs(soma - centavos(total)) > 0.001
    ? `A soma dos itens (${formatBRL(soma)}) deve ser igual ao total (${formatBRL(total)}).`
    : null
}

/** Itens da conta por categoria: cada compra da fatura do cartão na sua categoria */
function ItensDespesaCampos({
  itens,
  total,
  onChange,
}: {
  itens: ItemDespesaForm[]
  total?: number
  onChange: (itens: ItemDespesaForm[]) => void
}) {
  const { categorias } = useCadastros()
  const ativas = categorias.filter((c) => c.ativo || itens.some((i) => i.categoriaId === c.id))
  const mudar = (idx: number, parte: Partial<ItemDespesaForm>) =>
    onChange(itens.map((i, j) => (j === idx ? { ...i, ...parte } : i)))
  const novo = { categoriaId: '', descricao: '', valor: 0 }
  const soma = itens.reduce((s, i) => s + i.valor, 0)
  return (
    <div className="space-y-2 rounded-lg border border-gray-200 p-3 sm:col-span-2">
      <label className="flex items-center gap-2 text-sm font-medium text-gray-800">
        <input
          type="checkbox"
          checked={itens.length > 0}
          onChange={(e) => onChange(e.target.checked ? [novo] : [])}
        />
        Detalhar por categoria (ex.: fatura do cartão)
      </label>
      {itens.map((item, idx) => (
        <div key={idx} className="grid grid-cols-[1fr_1fr_8rem_auto] items-end gap-2">
          <Select
            aria-label={`Categoria do item ${idx + 1}`}
            value={item.categoriaId}
            onChange={(e) => mudar(idx, { categoriaId: e.target.value })}
          >
            <option value="">Categoria</option>
            {ativas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.nome}
              </option>
            ))}
          </Select>
          <Input
            aria-label={`Descrição do item ${idx + 1}`}
            placeholder="Descrição (opcional)"
            value={item.descricao}
            onChange={(e) => mudar(idx, { descricao: e.target.value })}
          />
          <MoneyInput
            aria-label={`Valor do item ${idx + 1}`}
            value={item.valor}
            onValueChange={(valor) => mudar(idx, { valor })}
          />
          <Button
            type="button"
            size="sm"
            variant="ghost"
            aria-label={`Remover item ${idx + 1}`}
            onClick={() => onChange(itens.filter((_, j) => j !== idx))}
          >
            ✕
          </Button>
        </div>
      ))}
      {itens.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <Button
            type="button"
            size="sm"
            variant="secondary"
            onClick={() => onChange([...itens, novo])}
          >
            Adicionar item
          </Button>
          <span className="text-gray-600">
            Soma dos itens: <strong>{formatBRL(soma)}</strong>
            {total !== undefined && <> de {formatBRL(total)}</>}
          </span>
        </div>
      )}
    </div>
  )
}

/** Campos comuns da conta e do gasto (também usados na edição) */
export function CamposDespesa({
  value,
  onChange,
  total,
}: {
  value: DadosDespesa
  onChange: (v: DadosDespesa) => void
  // Total da conta, para conferir a soma dos itens por categoria
  total?: number
}) {
  const { categorias, centros } = useCadastros()
  const fornecedores = useFornecedores()
  const set = (campo: keyof DadosDespesa) => (e: { target: { value: string } }) =>
    onChange({ ...value, [campo]: e.target.value })
  // Cadastro inativo continua aparecendo na conta que já o usa
  const visiveis = <T extends { id: string; ativo: boolean }>(lista: T[], atual: string) =>
    lista.filter((c) => c.ativo || c.id === atual)
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <Input
          label="Descrição *"
          value={value.descricao}
          onChange={set('descricao')}
          placeholder="Ex.: Aluguel do galpão"
          required
        />
      </div>
      <Select label="Categoria *" value={value.categoriaId} onChange={set('categoriaId')} required>
        <option value="">Selecione</option>
        {visiveis(categorias, value.categoriaId).map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </Select>
      <Select label="Centro de custo" value={value.centroCustoId} onChange={set('centroCustoId')}>
        <option value="">Nenhum</option>
        {visiveis(centros, value.centroCustoId).map((c) => (
          <option key={c.id} value={c.id}>
            {c.nome}
          </option>
        ))}
      </Select>
      <Select label="Fornecedor" value={value.fornecedorId} onChange={set('fornecedorId')}>
        <option value="">Nenhum</option>
        {fornecedores.map((f) => (
          <option key={f.id} value={f.id}>
            {f.nome}
          </option>
        ))}
      </Select>
      <Input
        label="Responsável"
        value={value.responsavel}
        onChange={set('responsavel')}
        placeholder="Quem responde pelo gasto"
      />
      <div className="sm:col-span-2">
        <Input label="Observação" value={value.observacao} onChange={set('observacao')} />
      </div>
      <ItensDespesaCampos
        itens={value.itens}
        total={total}
        onChange={(itens) => onChange({ ...value, itens })}
      />
    </div>
  )
}

export function dadosParaApi(d: DadosDespesa) {
  return {
    descricao: d.descricao,
    categoriaId: d.categoriaId,
    centroCustoId: d.centroCustoId || null,
    fornecedorId: d.fornecedorId || null,
    responsavel: d.responsavel || null,
    observacao: d.observacao || null,
    itens: d.itens.map((i) => ({
      categoriaId: i.categoriaId,
      descricao: i.descricao.trim() || null,
      valor: i.valor,
    })),
  }
}

// Nova conta a pagar (parcelada ou não) ou gasto já pago. Os dois viram o mesmo registro:
// a parcela paga aparece em Gastos Operacionais e no Fluxo de Caixa, sem lançar de novo.
export function DespesaModal({
  modo,
  onClose,
}: {
  modo: 'conta' | 'gasto' | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [dados, setDados] = useState(DADOS_VAZIOS)
  const [total, setTotal] = useState(0)
  const [qtd, setQtd] = useState(2)
  // Única = 1 parcela; parcelada = total dividido; recorrente = o mesmo valor todo mês
  const [tipo, setTipo] = useState<'unica' | 'parcelada' | 'recorrente'>('unica')
  const [primeiro, setPrimeiro] = useState(hojeISO())
  const [parcelas, setParcelas] = useState<ParcelaForm[] | null>(null)
  const [conta, setConta] = useState('')
  const [conferindo, setConferindo] = useState(false)
  const [pagamento, setPagamento] = useState({
    data: hojeISO(),
    formaPagamento: 'PIX',
    comprovante: '',
  })
  const gasto = modo === 'gasto'
  const quantidade = tipo === 'unica' ? 1 : qtd
  const lista = gasto
    ? [{ valor: total, vencimento: pagamento.data }]
    : (parcelas ??
      gerarParcelas(tipo === 'recorrente' ? total * quantidade : total, quantidade, primeiro))

  function fechar() {
    setDados(DADOS_VAZIOS)
    setTotal(0)
    setQtd(2)
    setTipo('unica')
    setParcelas(null)
    setPagamento({ data: hojeISO(), formaPagamento: 'PIX', comprovante: '' })
    setConta('')
    salvar.reset()
    onClose()
  }

  const salvar = useMutation({
    mutationFn: () =>
      api.post('/financeiro/despesas', {
        ...dadosParaApi(dados),
        parcelas: lista,
        ...(gasto
          ? {
              pagamento: {
                data: pagamento.data,
                formaPagamento: pagamento.formaPagamento,
                comprovante: pagamento.comprovante || undefined,
                ...comConta(conta),
              },
            }
          : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['financeiro-pagar'] })
      qc.invalidateQueries({ queryKey: ['financeiro-gastos'] })
      qc.invalidateQueries({ queryKey: ['financeiro-fluxo'] })
      qc.invalidateQueries({ queryKey: ['financeiro-resumo-geral'] })
      fechar()
    },
  })

  const erro =
    !dados.descricao.trim() || !dados.categoriaId
      ? 'Preencha a descrição e a categoria.'
      : lista.length === 0 || lista.some((p) => !(p.valor > 0) || !p.vencimento)
        ? 'Informe o valor e o vencimento de cada parcela.'
        : (erroItens(
            dados.itens,
            lista.reduce((s, p) => s + p.valor, 0),
          ) ?? (gasto && !pagamento.comprovante ? 'Anexe o comprovante do pagamento.' : null))

  // Aviso (não bloqueia): já existe conta/gasto com o mesmo fornecedor, valor e dia
  async function confirmarDuplicadas() {
    setConferindo(true)
    try {
      const { data } = await api.post<
        {
          descricao: string
          numero: number
          totalParcelas: number
          valor: number
          vencimento: string
          pagoEm: string | null
        }[]
      >('/financeiro/despesas/possiveis-duplicadas', {
        fornecedorId: dados.fornecedorId || undefined,
        itens: lista.map((p) => ({ valor: p.valor, data: p.vencimento })),
      })
      if (!data.length) return true
      const linhas = data.map(
        (p) =>
          `• ${descricaoParcela(p)}: ${formatBRL(p.valor)}, ${p.pagoEm ? `paga em ${formatDate(p.pagoEm)}` : `vence ${formatDate(p.vencimento)}`}`,
      )
      return window.confirm(
        `Possível lançamento duplicado: já existe com o mesmo fornecedor, valor e data:\n\n${linhas.join('\n')}\n\nLançar mesmo assim?`,
      )
    } catch {
      // A conferência é só um aviso: se falhar, não impede o lançamento
      return true
    } finally {
      setConferindo(false)
    }
  }

  return (
    <Modal
      open={!!modo}
      onClose={fechar}
      title={gasto ? 'Lançar gasto operacional (já pago)' : 'Nova conta a pagar'}
      size="lg"
      closeOnBackdropClick={false}
    >
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault()
          if (!erro) confirmarDuplicadas().then((ok) => ok && salvar.mutate())
        }}
      >
        <CamposDespesa
          value={dados}
          onChange={setDados}
          total={lista.reduce((s, p) => s + p.valor, 0)}
        />

        {gasto ? (
          <div className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-3">
            <MoneyInput label="Valor pago *" value={total} onValueChange={setTotal} required />
            <Input
              label="Data do pagamento *"
              type="date"
              max={hojeISO()}
              value={pagamento.data}
              onChange={(e) => setPagamento((p) => ({ ...p, data: e.target.value }))}
              required
            />
            <Select
              label="Forma de pagamento *"
              value={pagamento.formaPagamento}
              onChange={(e) => setPagamento((p) => ({ ...p, formaPagamento: e.target.value }))}
            >
              {FORMAS_PAGAMENTO.map((f) => (
                <option key={f} value={f}>
                  {FORMA_PAGAMENTO_LABEL[f]}
                </option>
              ))}
            </Select>
            <ContaBancariaSelect value={conta} onChange={setConta} />
            <div className="sm:col-span-3">
              <ComprovanteInput
                value={pagamento.comprovante}
                onChange={(comprovante) => setPagamento((p) => ({ ...p, comprovante }))}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3 rounded-lg border border-gray-200 p-3">
            <div
              className="flex gap-1 rounded-lg bg-gray-100 p-1"
              role="radiogroup"
              aria-label="Tipo de conta"
            >
              {(
                [
                  ['unica', 'Conta única'],
                  ['parcelada', 'Parcelada'],
                  ['recorrente', 'Recorrente (mensal)'],
                ] as const
              ).map(([valor, rotulo]) => (
                <button
                  key={valor}
                  type="button"
                  role="radio"
                  aria-checked={tipo === valor}
                  onClick={() => {
                    setTipo(valor)
                    setParcelas(null)
                  }}
                  className={`flex-1 rounded-md px-3 py-1.5 text-xs font-medium ${
                    tipo === valor
                      ? 'bg-green-700 text-white shadow-sm'
                      : 'text-gray-600 hover:text-gray-800'
                  }`}
                >
                  {rotulo}
                </button>
              ))}
            </div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <MoneyInput
                label={tipo === 'recorrente' ? 'Valor mensal *' : 'Valor total *'}
                value={total}
                onValueChange={(v) => {
                  setTotal(v)
                  setParcelas(null)
                }}
                required
              />
              {tipo !== 'unica' && (
                <Input
                  label={tipo === 'recorrente' ? 'Quantidade de meses' : 'Nº de parcelas'}
                  type="number"
                  min={2}
                  max={60}
                  value={qtd}
                  onChange={(e) => {
                    setQtd(Math.min(60, Math.max(2, Number(e.target.value) || 2)))
                    setParcelas(null)
                  }}
                />
              )}
              <Input
                label={tipo === 'unica' ? 'Vencimento *' : '1º vencimento *'}
                type="date"
                value={primeiro}
                onChange={(e) => {
                  setPrimeiro(e.target.value)
                  setParcelas(null)
                }}
                required
              />
            </div>
            {lista.length > 0 && (
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100">
                {lista.map((p, i) => (
                  <li key={i} className="grid grid-cols-[3rem_1fr_1fr] items-end gap-2 px-3 py-2">
                    <span className="pb-2 text-sm text-gray-500">{i + 1}ª</span>
                    <MoneyInput
                      value={p.valor}
                      onValueChange={(valor) =>
                        setParcelas(lista.map((x, j) => (j === i ? { ...x, valor } : x)))
                      }
                    />
                    <Input
                      type="date"
                      aria-label={`Vencimento da parcela ${i + 1}`}
                      value={p.vencimento}
                      onChange={(e) =>
                        setParcelas(
                          lista.map((x, j) => (j === i ? { ...x, vencimento: e.target.value } : x)),
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            )}
            {lista.length > 1 && (
              <p className="text-right text-xs text-gray-500">
                Soma das parcelas:{' '}
                <strong>{formatBRL(lista.reduce((s, p) => s + p.valor, 0))}</strong>
              </p>
            )}
          </div>
        )}

        {erro && <p className="text-xs text-gray-500">{erro}</p>}
        {salvar.error && <p className="text-sm text-red-600">{mensagemErro(salvar.error)}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={fechar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!!erro || salvar.isPending || conferindo}>
            {salvar.isPending ? 'Salvando...' : gasto ? 'Lançar gasto' : 'Salvar conta'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
