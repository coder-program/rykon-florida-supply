import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api, resolveAssetUrl } from '../../lib/api'
import {
  FORMA_PAGAMENTO_LABEL,
  diaISO,
  formatBRL,
  formatDate,
  formatDateTime,
} from '../../lib/utils'
import { Modal } from '../../components/ui/Modal'
import { Badge } from '../../components/ui/Badge'
import { Button } from '../../components/ui/Button'
import { Input, MoneyInput } from '../../components/ui/Input'
import { mensagemErro, SITUACAO_PARCELA } from './comum'
import { CamposDespesa, dadosParaApi, erroItens, type DadosDespesa } from './DespesaModal'
import { PagarParcelaModal, type ParcelaAPagar } from './PagarParcelaModal'
import { CHAVES_FINANCEIRO, ExcluirParcelaModal, type ParcelaAExcluir } from './ExcluirParcelaModal'

type Detalhe = {
  id: string
  descricao: string
  categoriaId: string
  centroCustoId: string | null
  fornecedorId: string | null
  responsavel: string | null
  observacao: string | null
  categoria: { nome: string }
  centroCusto: { nome: string } | null
  fornecedor: { nome: string } | null
  registradoPor: string
  criadoEm: string
  itens?: {
    id: string
    categoriaId: string
    categoria: string
    descricao: string | null
    valor: number
  }[]
  parcelas: {
    id: string
    numero: number
    valor: number
    vencimento: string
    pagoEm: string | null
    formaPagamento: string | null
    comprovanteUrl: string | null
    pagoPor: string | null
    situacao: string
  }[]
  historico: { id: string; acao: string; data: string; usuario: string | null; detalhes: any }[]
}

const ACOES: Record<string, string> = {
  CRIAR_CONTA_PAGAR: 'Cadastrou a conta',
  LANCAR_GASTO: 'Lançou o gasto já pago',
  EDITAR_CONTA_PAGAR: 'Editou os dados da conta',
  EDITAR_PARCELA_CONTA: 'Alterou valor/vencimento da parcela',
  PAGAR_PARCELA_CONTA: 'Registrou o pagamento da parcela',
  ESTORNAR_PARCELA_CONTA: 'Estornou o pagamento da parcela',
  EXCLUIR_PARCELA_CONTA: 'Excluiu parcela(s)',
}

function descreverHistorico(h: Detalhe['historico'][number]) {
  const base = ACOES[h.acao] ?? h.acao
  const d = h.detalhes ?? {}
  if (d.parcela) {
    const extra = d.motivo ? ` — motivo: ${d.motivo}` : ''
    return `${base} ${d.parcela}${d.valor ? ` (${formatBRL(d.valor)})` : ''}${extra}`
  }
  return base
}

const paraForm = (d: Detalhe): DadosDespesa => ({
  descricao: d.descricao,
  categoriaId: d.categoriaId,
  centroCustoId: d.centroCustoId ?? '',
  fornecedorId: d.fornecedorId ?? '',
  responsavel: d.responsavel ?? '',
  observacao: d.observacao ?? '',
  itens: (d.itens ?? []).map((i) => ({
    categoriaId: i.categoriaId,
    descricao: i.descricao ?? '',
    valor: i.valor,
  })),
})

export function DespesaDetalheModal({
  id,
  editar,
  onClose,
}: {
  id: string | null
  // Aberto pelo botão "Editar" da lista: já começa no formulário
  editar?: boolean
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [editando, setEditando] = useState<DadosDespesa | null>(null)
  const [parcelaEditando, setParcelaEditando] = useState<{
    id: string
    valor: number
    vencimento: string
  } | null>(null)
  const [pagando, setPagando] = useState<ParcelaAPagar | null>(null)
  const [excluindo, setExcluindo] = useState<ParcelaAExcluir | null>(null)

  const { data: d, isLoading } = useQuery<Detalhe>({
    queryKey: ['financeiro-despesa', id],
    queryFn: () => api.get(`/financeiro/despesas/${id}`).then((r) => r.data),
    enabled: !!id,
  })

  useEffect(() => {
    if (editar && d && d.id === id) setEditando(paraForm(d))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editar, d?.id, id])

  const atualizar = () => {
    for (const k of CHAVES_FINANCEIRO) qc.invalidateQueries({ queryKey: [k] })
  }
  const salvar = useMutation({
    mutationFn: () => api.put(`/financeiro/despesas/${id}`, dadosParaApi(editando!)),
    onSuccess: () => {
      setEditando(null)
      atualizar()
    },
  })
  const salvarParcela = useMutation({
    mutationFn: () =>
      api.patch(`/financeiro/parcelas/${parcelaEditando!.id}`, {
        valor: parcelaEditando!.valor,
        vencimento: parcelaEditando!.vencimento,
      }),
    onSuccess: () => {
      setParcelaEditando(null)
      atualizar()
    },
  })
  const estornar = useMutation({
    mutationFn: (v: { parcelaId: string; motivo: string }) =>
      api.post(`/financeiro/parcelas/${v.parcelaId}/estornar`, { motivo: v.motivo }),
    onSuccess: atualizar,
  })
  const erro = [salvar, salvarParcela, estornar].find((m) => m.error)?.error

  function fechar() {
    setEditando(null)
    setParcelaEditando(null)
    for (const m of [salvar, salvarParcela, estornar]) m.reset()
    onClose()
  }

  const total = d?.parcelas.reduce((s, p) => s + p.valor, 0) ?? 0
  const pago = d?.parcelas.filter((p) => p.pagoEm).reduce((s, p) => s + p.valor, 0) ?? 0

  return (
    <>
      <Modal open={!!id} onClose={fechar} title="Conta a pagar" size="lg">
        {isLoading || !d ? (
          <p className="text-sm text-gray-400">Carregando...</p>
        ) : (
          <div className="space-y-4">
            {editando ? (
              <form
                className="space-y-3"
                onSubmit={(e) => {
                  e.preventDefault()
                  salvar.mutate()
                }}
              >
                <CamposDespesa value={editando} onChange={setEditando} total={total} />
                {erroItens(editando.itens, total) && (
                  <p className="text-xs text-gray-500">{erroItens(editando.itens, total)}</p>
                )}
                <div className="flex justify-end gap-2">
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    onClick={() => setEditando(null)}
                  >
                    Cancelar
                  </Button>
                  <Button
                    type="submit"
                    size="sm"
                    disabled={
                      salvar.isPending ||
                      !editando.descricao.trim() ||
                      !editando.categoriaId ||
                      !!erroItens(editando.itens, total)
                    }
                  >
                    Salvar
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex flex-wrap items-start justify-between gap-3">
                <dl className="grid flex-1 grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
                  <dt className="text-gray-500">Descrição</dt>
                  <dd className="font-medium">{d.descricao}</dd>
                  <dt className="text-gray-500">Categoria</dt>
                  <dd>{d.categoria.nome}</dd>
                  <dt className="text-gray-500">Centro de custo</dt>
                  <dd>{d.centroCusto?.nome ?? '—'}</dd>
                  <dt className="text-gray-500">Fornecedor</dt>
                  <dd>{d.fornecedor?.nome ?? '—'}</dd>
                  <dt className="text-gray-500">Responsável</dt>
                  <dd>{d.responsavel ?? '—'}</dd>
                  {d.observacao && (
                    <>
                      <dt className="text-gray-500">Observação</dt>
                      <dd>{d.observacao}</dd>
                    </>
                  )}
                  {!!d.itens?.length && (
                    <>
                      <dt className="text-gray-500">Por categoria</dt>
                      <dd>
                        <ul className="space-y-0.5">
                          {d.itens.map((i) => (
                            <li key={i.id}>
                              {i.categoria}
                              {i.descricao ? ` · ${i.descricao}` : ''}: {formatBRL(i.valor)}
                            </li>
                          ))}
                        </ul>
                      </dd>
                    </>
                  )}
                  <dt className="text-gray-500">Total / pago</dt>
                  <dd>
                    {formatBRL(total)} / <span className="text-green-700">{formatBRL(pago)}</span>
                  </dd>
                  <dt className="text-gray-500">Cadastrada por</dt>
                  <dd>
                    {d.registradoPor} em {formatDate(d.criadoEm)}
                  </dd>
                </dl>
                <div className="flex gap-2">
                  <Button size="sm" variant="secondary" onClick={() => setEditando(paraForm(d))}>
                    Editar
                  </Button>
                </div>
              </div>
            )}

            <div>
              <p className="mb-1 text-sm font-semibold text-gray-800">Parcelas</p>
              <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 text-sm">
                {d.parcelas.map((p) => (
                  <li key={p.id} className="space-y-2 px-3 py-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="font-medium">
                          {p.numero}ª · {formatBRL(p.valor)}
                        </span>{' '}
                        <span className="text-gray-500">vence {formatDate(p.vencimento)}</span>{' '}
                        <Badge className={SITUACAO_PARCELA[p.situacao]?.className}>
                          {SITUACAO_PARCELA[p.situacao]?.label ?? p.situacao}
                        </Badge>
                        {p.pagoEm && (
                          <p className="text-xs text-gray-500">
                            Paga em {formatDate(p.pagoEm)}
                            {p.formaPagamento
                              ? ` (${FORMA_PAGAMENTO_LABEL[p.formaPagamento]})`
                              : ''}
                            {p.pagoPor ? ` por ${p.pagoPor}` : ''}
                            {p.comprovanteUrl && (
                              <>
                                {' · '}
                                <a
                                  href={resolveAssetUrl(p.comprovanteUrl)}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="text-green-700 underline"
                                >
                                  ver comprovante
                                </a>
                              </>
                            )}
                          </p>
                        )}
                      </div>
                      <div className="flex gap-2">
                        {p.pagoEm ? (
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={estornar.isPending}
                            onClick={() => {
                              const motivo = window.prompt(
                                'Motivo do estorno. A parcela volta para "em aberto" e sai dos gastos e do fluxo de caixa.',
                              )
                              if (motivo?.trim())
                                estornar.mutate({ parcelaId: p.id, motivo: motivo.trim() })
                            }}
                          >
                            Estornar
                          </Button>
                        ) : (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setParcelaEditando({
                                  id: p.id,
                                  valor: p.valor,
                                  vencimento: diaISO(p.vencimento),
                                })
                              }
                            >
                              Alterar
                            </Button>
                            <Button
                              size="sm"
                              onClick={() =>
                                setPagando({
                                  id: p.id,
                                  descricao: d.descricao,
                                  numero: p.numero,
                                  totalParcelas: d.parcelas.length,
                                  valor: p.valor,
                                  vencimento: p.vencimento,
                                })
                              }
                            >
                              Pagar
                            </Button>
                          </>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() =>
                            setExcluindo({
                              ...p,
                              descricao: d.descricao,
                              totalParcelas: d.parcelas.length,
                            })
                          }
                        >
                          Excluir
                        </Button>
                      </div>
                    </div>
                    {parcelaEditando?.id === p.id && (
                      <form
                        className="flex flex-wrap items-end gap-2"
                        onSubmit={(e) => {
                          e.preventDefault()
                          salvarParcela.mutate()
                        }}
                      >
                        <div className="w-36">
                          <MoneyInput
                            label="Valor"
                            value={parcelaEditando.valor}
                            onValueChange={(valor) =>
                              setParcelaEditando({ ...parcelaEditando, valor })
                            }
                          />
                        </div>
                        <div className="w-40">
                          <Input
                            label="Vencimento"
                            type="date"
                            value={parcelaEditando.vencimento}
                            onChange={(e) =>
                              setParcelaEditando({ ...parcelaEditando, vencimento: e.target.value })
                            }
                          />
                        </div>
                        <Button
                          type="button"
                          size="sm"
                          variant="secondary"
                          onClick={() => setParcelaEditando(null)}
                        >
                          Cancelar
                        </Button>
                        <Button
                          type="submit"
                          size="sm"
                          disabled={
                            salvarParcela.isPending ||
                            !(parcelaEditando.valor > 0) ||
                            !parcelaEditando.vencimento
                          }
                        >
                          Salvar
                        </Button>
                      </form>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {erro && <p className="text-sm text-red-600">{mensagemErro(erro)}</p>}

            {d.historico.length > 0 && (
              <div>
                <p className="mb-1 text-xs font-semibold text-gray-600">Histórico</p>
                <ul className="divide-y divide-gray-100 rounded-lg border border-gray-100 text-xs">
                  {d.historico.map((h) => (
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
        )}
      </Modal>
      <PagarParcelaModal parcela={pagando} onClose={() => setPagando(null)} />
      <ExcluirParcelaModal
        parcela={excluindo}
        onClose={() => setExcluindo(null)}
        // Se a conta inteira sumiu, o detalhe fecha junto
        onExcluida={(contaExcluida) => contaExcluida && fechar()}
      />
    </>
  )
}
