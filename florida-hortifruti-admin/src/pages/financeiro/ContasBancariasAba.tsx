import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftRight, Landmark, Plus, Wallet } from 'lucide-react'
import { api } from '../../lib/api'
import { formatBRL, formatDate, hojeISO } from '../../lib/utils'
import { Button } from '../../components/ui/Button'
import { Input, MoneyInput, Select } from '../../components/ui/Input'
import { Modal } from '../../components/ui/Modal'
import { TableScroll } from '../../components/ui/TableScroll'
import { KpiCard, mensagemErro } from './comum'

export type ContaSaldo = {
  id: string
  nome: string
  banco: string | null
  ativo: boolean
  saldoInicial: number
  dataSaldoInicial: string
  saldo: number
}
type Saldos = { contas: ContaSaldo[]; semConta: number; consolidado: number }
type Transferencia = {
  id: string
  data: string
  valor: number
  descricao: string | null
  origem: { nome: string }
  destino: { nome: string }
  estornadoEm: string | null
  motivoEstorno: string | null
}

export function useSaldosContas() {
  return useQuery<Saldos>({
    queryKey: ['financeiro-contas'],
    queryFn: () => api.get('/financeiro/contas-bancarias').then((r) => r.data),
  })
}

// Tudo que depende do saldo das contas
function atualizarSaldos(qc: ReturnType<typeof useQueryClient>) {
  for (const k of [
    'financeiro-contas',
    'contas-bancarias-ativas',
    'financeiro-transferencias',
    'financeiro-fluxo',
    'financeiro-resumo-geral',
  ]) {
    qc.invalidateQueries({ queryKey: [k] })
  }
}

// "1.234,56" ou "1234.56" (o sinal de menos vale: cheque especial)
export function lerValor(texto: string) {
  const t = texto.trim()
  return Number(t.includes(',') ? t.replace(/\./g, '').replace(',', '.') : t)
}

const CONTA_VAZIA = {
  nome: '',
  banco: '',
  saldoInicial: '',
  dataSaldoInicial: hojeISO(),
  ativo: true,
}

function ContaModal({
  conta,
  onClose,
}: {
  conta: ContaSaldo | 'nova' | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const editando = conta && conta !== 'nova' ? conta : null
  const [form, setForm] = useState(CONTA_VAZIA)
  const [aberta, setAberta] = useState<typeof conta>(null)
  // Abriu outra conta: carrega os dados dela no formulário
  if (conta !== aberta) {
    setAberta(conta)
    setForm(
      editando
        ? {
            nome: editando.nome,
            banco: editando.banco ?? '',
            saldoInicial: String(editando.saldoInicial),
            dataSaldoInicial: editando.dataSaldoInicial,
            ativo: editando.ativo,
          }
        : { ...CONTA_VAZIA, dataSaldoInicial: hojeISO() },
    )
  }

  const salvar = useMutation({
    mutationFn: () => {
      const corpo = {
        nome: form.nome,
        banco: form.banco || null,
        saldoInicial: lerValor(form.saldoInicial),
        dataSaldoInicial: form.dataSaldoInicial,
        ...(editando && { ativo: form.ativo }),
      }
      return editando
        ? api.put(`/financeiro/contas-bancarias/${editando.id}`, corpo)
        : api.post('/financeiro/contas-bancarias', corpo)
    },
    onSuccess: () => {
      atualizarSaldos(qc)
      onClose()
    },
  })

  return (
    <Modal
      open={!!conta}
      onClose={onClose}
      title={editando ? 'Editar conta bancária' : 'Nova conta bancária'}
      size="sm"
    >
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          salvar.mutate()
        }}
      >
        <Input
          label="Nome *"
          value={form.nome}
          maxLength={80}
          onChange={(e) => setForm((f) => ({ ...f, nome: e.target.value }))}
          required
        />
        <Input
          label="Banco"
          value={form.banco}
          maxLength={80}
          onChange={(e) => setForm((f) => ({ ...f, banco: e.target.value }))}
        />
        <div className="grid grid-cols-2 gap-3">
          {/* Aceita negativo (cheque especial), por isso não é o campo de dinheiro padrão */}
          <Input
            label="Saldo de abertura (R$) *"
            inputMode="decimal"
            value={form.saldoInicial}
            onChange={(e) => setForm((f) => ({ ...f, saldoInicial: e.target.value }))}
            placeholder="0,00"
            required
          />
          <Input
            label="Data de referência *"
            type="date"
            value={form.dataSaldoInicial}
            onChange={(e) => setForm((f) => ({ ...f, dataSaldoInicial: e.target.value }))}
            required
          />
        </div>
        <p className="text-xs text-gray-500">
          O saldo vale nesta data. O que foi lançado antes dela continua no fluxo para consulta, mas
          não soma de novo no saldo.
        </p>
        {editando && (
          <label className="flex items-center gap-2 text-sm text-gray-700">
            <input
              type="checkbox"
              checked={form.ativo}
              onChange={(e) => setForm((f) => ({ ...f, ativo: e.target.checked }))}
              className="h-4 w-4 accent-green-600"
            />
            Conta ativa (aparece para escolher nos recebimentos e pagamentos)
          </label>
        )}
        {salvar.error && <p className="text-sm text-red-600">{mensagemErro(salvar.error)}</p>}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={onClose}>
            Cancelar
          </Button>
          <Button type="submit" disabled={salvar.isPending}>
            {salvar.isPending ? 'Salvando...' : 'Salvar'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

const TRANSF_VAZIA = {
  origemId: '',
  destinoId: '',
  valor: 0 as number | '',
  data: '',
  descricao: '',
}

function TransferenciaModal({
  open,
  contas,
  onClose,
}: {
  open: boolean
  contas: ContaSaldo[]
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [form, setForm] = useState(TRANSF_VAZIA)
  function fechar() {
    setForm(TRANSF_VAZIA)
    transferir.reset()
    onClose()
  }
  const transferir = useMutation({
    mutationFn: () =>
      api.post('/financeiro/transferencias', {
        origemId: form.origemId,
        destinoId: form.destinoId,
        valor: Number(form.valor || 0),
        data: form.data || hojeISO(),
        descricao: form.descricao || undefined,
      }),
    onSuccess: () => {
      atualizarSaldos(qc)
      fechar()
    },
  })
  const ativas = contas.filter((c) => c.ativo)
  const opcoes = (
    <>
      <option value="">Selecione</option>
      {ativas.map((c) => (
        <option key={c.id} value={c.id}>
          {c.nome}
        </option>
      ))}
    </>
  )

  return (
    <Modal open={open} onClose={fechar} title="Transferência entre contas" size="sm">
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault()
          transferir.mutate()
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Select
            label="De *"
            value={form.origemId}
            onChange={(e) => setForm((f) => ({ ...f, origemId: e.target.value }))}
            required
          >
            {opcoes}
          </Select>
          <Select
            label="Para *"
            value={form.destinoId}
            onChange={(e) => setForm((f) => ({ ...f, destinoId: e.target.value }))}
            required
          >
            {opcoes}
          </Select>
          <MoneyInput
            label="Valor (R$) *"
            value={form.valor}
            onValueChange={(valor) => setForm((f) => ({ ...f, valor }))}
            required
          />
          <Input
            label="Data"
            type="date"
            max={hojeISO()}
            value={form.data}
            onChange={(e) => setForm((f) => ({ ...f, data: e.target.value }))}
          />
        </div>
        <Input
          label="Descrição"
          maxLength={200}
          value={form.descricao}
          onChange={(e) => setForm((f) => ({ ...f, descricao: e.target.value }))}
        />
        <p className="text-xs text-gray-500">
          Só troca o dinheiro de conta: não entra como receita nem como despesa.
        </p>
        {transferir.error && (
          <p className="text-sm text-red-600">{mensagemErro(transferir.error)}</p>
        )}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="secondary" onClick={fechar}>
            Cancelar
          </Button>
          <Button type="submit" disabled={transferir.isPending}>
            {transferir.isPending ? 'Salvando...' : 'Transferir'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}

// Contas bancárias: saldo de cada conta e consolidado, transferências entre elas
export function ContasBancariasAba() {
  const qc = useQueryClient()
  const { data, isLoading } = useSaldosContas()
  const { data: transferencias = [] } = useQuery<Transferencia[]>({
    queryKey: ['financeiro-transferencias'],
    queryFn: () => api.get('/financeiro/transferencias').then((r) => r.data),
  })
  const [editando, setEditando] = useState<ContaSaldo | 'nova' | null>(null)
  const [transferindo, setTransferindo] = useState(false)
  const estornar = useMutation({
    mutationFn: (v: { id: string; motivo: string }) =>
      api.post(`/financeiro/transferencias/${v.id}/estornar`, { motivo: v.motivo }),
    onSuccess: () => atualizarSaldos(qc),
  })
  function pedirEstorno(id: string) {
    const motivo = window.prompt('Motivo do estorno da transferência:')?.trim()
    if (motivo) estornar.mutate({ id, motivo })
  }

  const contas = data?.contas ?? []

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="secondary"
          onClick={() => setTransferindo(true)}
          disabled={contas.filter((c) => c.ativo).length < 2}
        >
          <ArrowLeftRight className="h-4 w-4" />
          Transferência
        </Button>
        <Button onClick={() => setEditando('nova')}>
          <Plus className="h-4 w-4" />
          Nova conta
        </Button>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard
          label="Saldo consolidado"
          value={formatBRL(data?.consolidado ?? 0)}
          sub="Todas as contas"
          icon={Wallet}
          color="bg-green-50 text-green-700"
        />
        {contas.map((c) => (
          <KpiCard
            key={c.id}
            label={c.ativo ? c.nome : `${c.nome} (inativa)`}
            value={formatBRL(c.saldo)}
            sub={c.banco ?? undefined}
            icon={Landmark}
            color="bg-sky-50 text-sky-700"
          />
        ))}
        {(data?.semConta ?? 0) !== 0 && (
          <KpiCard
            label="Lançamentos sem conta"
            value={formatBRL(data!.semConta)}
            sub="Recebimentos e pagamentos sem conta escolhida"
            icon={Wallet}
            color="bg-gray-100 text-gray-600"
          />
        )}
      </div>

      <TableScroll>
        <table className="w-full min-w-[560px] text-sm">
          <thead className="bg-gray-50 text-left text-xs text-gray-500">
            <tr>
              <th className="px-4 py-2">Conta</th>
              <th className="px-4 py-2">Banco</th>
              <th className="px-4 py-2 text-right">Saldo de abertura</th>
              <th className="px-4 py-2 text-right">Saldo atual</th>
              <th className="px-4 py-2" />
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {isLoading && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-400">
                  Carregando...
                </td>
              </tr>
            )}
            {!isLoading && contas.length === 0 && (
              <tr>
                <td colSpan={5} className="px-4 py-6 text-center text-gray-400">
                  Nenhuma conta cadastrada
                </td>
              </tr>
            )}
            {contas.map((c) => (
              <tr key={c.id} className={c.ativo ? '' : 'text-gray-400'}>
                <td className="px-4 py-2 font-medium">{c.nome}</td>
                <td className="px-4 py-2">{c.banco ?? '—'}</td>
                <td className="px-4 py-2 text-right">
                  {formatBRL(c.saldoInicial)}
                  <span className="block text-xs text-gray-400">
                    em {formatDate(`${c.dataSaldoInicial}T12:00:00`)}
                  </span>
                </td>
                <td className="px-4 py-2 text-right font-semibold">{formatBRL(c.saldo)}</td>
                <td className="px-4 py-2 text-right">
                  <Button size="sm" variant="ghost" onClick={() => setEditando(c)}>
                    Editar
                  </Button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </TableScroll>

      {transferencias.length > 0 && (
        <div className="space-y-2">
          <h3 className="text-sm font-semibold text-gray-800">Transferências entre contas</h3>
          <TableScroll>
            <table className="w-full min-w-[560px] text-sm">
              <thead className="bg-gray-50 text-left text-xs text-gray-500">
                <tr>
                  <th className="px-4 py-2">Data</th>
                  <th className="px-4 py-2">De → Para</th>
                  <th className="px-4 py-2">Descrição</th>
                  <th className="px-4 py-2 text-right">Valor</th>
                  <th className="px-4 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {transferencias.map((t) => (
                  <tr key={t.id} className={t.estornadoEm ? 'text-gray-400 line-through' : ''}>
                    <td className="px-4 py-2">{formatDate(t.data)}</td>
                    <td className="px-4 py-2">
                      {t.origem.nome} → {t.destino.nome}
                    </td>
                    <td className="px-4 py-2">
                      {t.estornadoEm ? `Estornada: ${t.motivoEstorno}` : (t.descricao ?? '—')}
                    </td>
                    <td className="px-4 py-2 text-right font-medium">{formatBRL(t.valor)}</td>
                    <td className="px-4 py-2 text-right">
                      {!t.estornadoEm && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={estornar.isPending}
                          onClick={() => pedirEstorno(t.id)}
                        >
                          Estornar
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      )}
      {estornar.error && <p className="text-sm text-red-600">{mensagemErro(estornar.error)}</p>}

      <ContaModal conta={editando} onClose={() => setEditando(null)} />
      <TransferenciaModal
        open={transferindo}
        contas={contas}
        onClose={() => setTransferindo(false)}
      />
    </div>
  )
}
