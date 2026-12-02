import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import {
  FORMA_PAGAMENTO_LABEL,
  FORMAS_PAGAMENTO,
  formatBRL,
  formatDate,
  formatDateTime,
  hojeISO,
} from '../lib/utils'
import {
  descreverHistorico,
  numeroPedido,
  pct,
  STATUS_COMISSAO,
  tipoRepresentante,
  type HistoricoComissao,
  type LinhaComissao,
} from '../lib/comissoes'
import { useAuth } from '../contexts/useAuth'
import { Badge } from './ui/Badge'
import { Button } from './ui/Button'
import { Input, Select } from './ui/Input'
import {
  ComissaoCampos,
  COMISSAO_VAZIA,
  erroComissao,
  percentualComissao,
  type ComissaoForm,
} from './ComissaoCampos'

type Detalhe = { comissao: LinhaComissao | null; historico: HistoricoComissao[] }

const OPCOES = ['3', '4', '5']

function formDaComissao(c: LinhaComissao | null): ComissaoForm {
  if (!c) return COMISSAO_VAZIA
  const p = String(c.percentual)
  return { representanteId: c.representante.id, percentual: p, outro: !OPCOES.includes(p) }
}

function mensagemErro(e: unknown) {
  const m = (e as any)?.response?.data?.message
  return Array.isArray(m) ? m.join(' ') : (m ?? 'Não foi possível concluir. Tente de novo.')
}

// Comissão do pedido: informações, edição (só administrador), pagamento, estorno e histórico.
// Só aparece para administrador e financeiro (quem chama confere veComissoes).
export function ComissaoPedido({ pedidoId, valorVenda }: { pedidoId: string; valorVenda: number }) {
  const qc = useQueryClient()
  const isAdmin = useAuth().usuario?.papel === 'ADMINISTRADOR'
  const [form, setForm] = useState<ComissaoForm | null>(null)
  const [pagamento, setPagamento] = useState({ data: hojeISO(), formaPagamento: 'PIX' })

  const { data, isLoading } = useQuery<Detalhe>({
    queryKey: ['comissao-pedido', pedidoId],
    queryFn: () => api.get(`/comissoes/pedido/${pedidoId}`).then((r) => r.data),
  })
  const c = data?.comissao ?? null
  const editando = form ?? formDaComissao(c)

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ['comissao-pedido', pedidoId] })
    qc.invalidateQueries({ queryKey: ['comissoes'] })
    qc.invalidateQueries({ queryKey: ['comissoes-historico'] })
  }
  const salvar = useMutation({
    mutationFn: () =>
      api.put(`/comissoes/pedido/${pedidoId}`, {
        representanteId: editando.representanteId || null,
        percentual: editando.representanteId ? percentualComissao(editando) : undefined,
      }),
    onSuccess: () => {
      setForm(null)
      atualizar()
    },
  })
  const pagar = useMutation({
    mutationFn: () =>
      api.post('/comissoes/pagamentos', {
        representanteId: c!.representante.id,
        comissaoIds: [c!.id],
        ...pagamento,
      }),
    onSuccess: atualizar,
  })
  const estornar = useMutation({
    mutationFn: (motivo: string) =>
      api.post(`/comissoes/pagamentos/${c!.pagamentoId}/estornar`, { motivo }),
    onSuccess: atualizar,
  })

  if (isLoading) return <p className="text-sm text-gray-400">Carregando comissão...</p>

  // Vincular: admin e financeiro; editar depois de vinculada: só o administrador
  const podeEditar = !c || isAdmin
  const paga = c?.status === 'PAGA' || c?.status === 'AJUSTE_NECESSARIO'
  const erroForm = erroComissao(editando)
  const erro = [salvar, pagar, estornar].find((m) => m.error)?.error

  function pedirEstorno() {
    const motivo = window.prompt(
      'Motivo do estorno. As comissões deste pagamento voltam para "Pendente" e o pagamento fica no histórico.',
    )
    if (motivo?.trim()) estornar.mutate(motivo.trim())
  }

  return (
    <div className="space-y-4 rounded-xl border border-gray-200 p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-gray-900">Comissão do representante</p>
        {c && (
          <Badge className={STATUS_COMISSAO[c.status]?.className}>
            {STATUS_COMISSAO[c.status]?.label ?? c.status}
          </Badge>
        )}
      </div>

      {c && (
        <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-gray-500">Pedido vinculado</dt>
          <dd className="font-medium">{numeroPedido(c.pedidoNumero)}</dd>
          <dt className="text-gray-500">Cliente</dt>
          <dd>{c.cliente}</dd>
          <dt className="text-gray-500">Representante</dt>
          <dd>{c.representante.nome}</dd>
          <dt className="text-gray-500">Tipo de representante</dt>
          <dd>{tipoRepresentante(c.representante)}</dd>
          <dt className="text-gray-500">Percentual de comissão</dt>
          <dd>{pct(c.percentual)}</dd>
          <dt className="text-gray-500">Valor da venda (pedido)</dt>
          <dd>{formatBRL(c.valorVenda)}</dd>
          <dt className="font-semibold text-gray-700">Valor da comissão</dt>
          <dd className="font-semibold text-green-700">{formatBRL(c.valor)}</dd>
        </dl>
      )}
      {c?.status === 'AJUSTE_NECESSARIO' && (
        <p className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-800">
          Esta comissão foi paga, mas depois o pedido foi cancelado ou mudou de valor (comissão
          atual: {formatBRL(c.valorAtual)}). Confira e, se preciso, estorne o pagamento.
        </p>
      )}

      {podeEditar && !paga ? (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!erroForm) salvar.mutate()
          }}
          className="space-y-2"
        >
          <ComissaoCampos value={editando} onChange={setForm} valorVenda={valorVenda} />
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={!!erroForm || salvar.isPending || !form}>
              {salvar.isPending ? 'Salvando...' : c ? 'Salvar alterações' : 'Vincular comissão'}
            </Button>
          </div>
        </form>
      ) : (
        c &&
        !paga && (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Edição do representante e do percentual: somente administradores.
          </p>
        )
      )}
      {paga && isAdmin && (
        <p className="text-xs text-gray-500">
          Comissão paga não pode ser editada. Estorne o pagamento para corrigir.
        </p>
      )}

      {c?.status === 'PENDENTE' && (
        <div className="space-y-2 rounded-lg border border-gray-100 p-3">
          <p className="text-sm font-medium text-gray-800">Registrar pagamento da comissão</p>
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <Input
              label="Data do pagamento *"
              type="date"
              max={hojeISO()}
              value={pagamento.data}
              onChange={(e) => setPagamento((p) => ({ ...p, data: e.target.value }))}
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
          </div>
          <div className="flex justify-end">
            <Button size="sm" disabled={pagar.isPending} onClick={() => pagar.mutate()}>
              {pagar.isPending ? 'Registrando...' : `Confirmar pagamento de ${formatBRL(c.valor)}`}
            </Button>
          </div>
        </div>
      )}
      {c?.status === 'AGUARDANDO_APROVACAO' && (
        <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs text-blue-800">
          A comissão só pode ser paga depois que o pedido for aprovado.
        </p>
      )}
      {paga && c && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-green-50 px-3 py-2 text-sm text-green-900">
          <span>
            Comissão já paga em {c.dataPagamento ? formatDate(c.dataPagamento) : '—'}
            {c.formaPagamento ? ` (${FORMA_PAGAMENTO_LABEL[c.formaPagamento]})` : ''} e não pode ser
            paga novamente.
          </span>
          {isAdmin && (
            <Button
              size="sm"
              variant="secondary"
              disabled={estornar.isPending}
              onClick={pedirEstorno}
            >
              Estornar pagamento
            </Button>
          )}
        </div>
      )}

      {erro && <p className="text-sm text-red-600">{mensagemErro(erro)}</p>}

      {(data?.historico.length ?? 0) > 0 && (
        <div>
          <p className="mb-1 text-xs font-semibold text-gray-600">Histórico de alterações</p>
          <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100 text-xs">
            {data!.historico.map((h) => (
              <li key={h.id} className="flex flex-wrap gap-x-3 px-3 py-2">
                <span className="text-gray-500">{formatDateTime(h.data)}</span>
                <span className="font-medium text-gray-700">{h.usuario ?? 'Sistema'}</span>
                <span className="text-gray-800">{descreverHistorico(h)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}
