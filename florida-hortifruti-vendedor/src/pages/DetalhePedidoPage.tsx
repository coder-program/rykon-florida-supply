import { useEffect, useState } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Camera, Minus, Plus, X } from 'lucide-react'
import { api, resolveAssetUrl } from '../lib/api'
import {
  FORMA_PAGAMENTO_LABEL,
  FORMAS_PAGAMENTO,
  formatBRL,
  formatDate,
  hojeISO,
  statusPedidoVisivel,
} from '../lib/utils'
import { useAuth } from '../contexts/useAuth'
import { ResumoRevenda } from '../components/ResumoRevenda'

const STATUS_PODE_SOLICITAR = ['APROVADO', 'EM_SEPARACAO', 'PRONTO_PARA_ENTREGA']
const STATUS_PODE_EDITAR_DIRETO = ['ENVIADO']

const SOLIC_LABEL: Record<string, string> = {
  PENDENTE: 'Pendente',
  APROVADA: 'Aprovada',
  NEGADA: 'Negada',
}

const SOLIC_COLOR: Record<string, string> = {
  PENDENTE: 'bg-amber-100 text-amber-800',
  APROVADA: 'bg-green-100 text-green-700',
  NEGADA: 'bg-red-100 text-red-700',
}

const DEVOL_LABEL: Record<string, string> = {
  PENDENTE: 'Pendente',
  APROVADA: 'Aguardando reembolso',
  CONCLUIDA: 'Concluída',
  NEGADA: 'Negada',
}

const DEVOL_COLOR: Record<string, string> = {
  PENDENTE: 'bg-amber-100 text-amber-800',
  APROVADA: 'bg-blue-100 text-blue-700',
  CONCLUIDA: 'bg-emerald-100 text-emerald-700',
  NEGADA: 'bg-red-100 text-red-700',
}

type ItemEdit = {
  produtoId: string
  loteId: string | null
  nome: string
  quantidade: number
  valorUnitario: number
  original: number
}

export function DetalhePedidoPage() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [itens, setItens] = useState<ItemEdit[]>([])
  const [erro, setErro] = useState('')
  const [modalEntrega, setModalEntrega] = useState(false)
  const [recebidoPor, setRecebidoPor] = useState('')
  const [observacaoEntrega, setObservacaoEntrega] = useState('')
  const [fotoEntrega, setFotoEntrega] = useState('')
  const { usuario } = useAuth()
  const [modalPago, setModalPago] = useState(false)
  const [dataPagamento, setDataPagamento] = useState(hojeISO)
  const [formaPagamento, setFormaPagamento] = useState('')
  const [contaPagamento, setContaPagamento] = useState('')
  const [erroPago, setErroPago] = useState('')

  const { data: p, isLoading } = useQuery({
    queryKey: ['pedido', id],
    queryFn: () => api.get(`/pedidos/${id}`).then((r) => r.data),
  })

  const { data: produtos = [] } = useQuery({
    queryKey: ['produtos'],
    queryFn: () => api.get('/produtos').then((r) => r.data),
    enabled:
      !!p &&
      (STATUS_PODE_SOLICITAR.includes(p.status) || STATUS_PODE_EDITAR_DIRETO.includes(p.status)),
  })

  // Saldo dos lotes: limite para aumentar a quantidade de cada linha (produto + lote)
  const { data: lotesDisponiveis = [] } = useQuery<{ id: string; quantidadeDisponivel: number }[]>({
    queryKey: ['lotes-disponiveis'],
    queryFn: () => api.get('/estoque/lotes/disponiveis').then((r) => r.data),
    enabled:
      !!p &&
      (STATUS_PODE_SOLICITAR.includes(p.status) || STATUS_PODE_EDITAR_DIRETO.includes(p.status)),
  })

  const { data: solicitacoes = [] } = useQuery({
    queryKey: ['solicitacoes-pedido', id],
    queryFn: () => api.get(`/pedidos/${id}/solicitacoes-alteracao`).then((r) => r.data),
    enabled: !!id && !!p,
    refetchInterval: (query) =>
      (query.state.data as any[] | undefined)?.some((s) => s.status === 'PENDENTE') ? 10000 : false,
  })

  useEffect(() => {
    if (!p?.itens) return
    setItens(
      p.itens.map((item: any) => ({
        produtoId: item.produtoId,
        loteId: item.loteId ?? null,
        nome: item.produto?.nome ?? '',
        quantidade: Math.max(1, Math.round(Number(item.quantidade) || 0)),
        valorUnitario: Number(item.valorUnitario),
        original: Math.max(1, Math.round(Number(item.quantidade) || 0)),
      })),
    )
    setErro('')
  }, [p])

  // Conta em que o valor entrou (dinheiro: "Caixa físico"); com contas cadastradas é obrigatória
  const { data: contas = [] } = useQuery<{ id: string; nome: string; banco: string | null }[]>({
    queryKey: ['contas-bancarias-ativas'],
    queryFn: () => api.get('/financeiro/contas-bancarias/ativas').then((r) => r.data),
    enabled: modalPago,
    staleTime: 60_000,
  })
  const faltaConta = contas.length > 0 && !contaPagamento

  // Quitação total com a data em que o cliente realmente pagou. Vendedor só nos próprios
  // pedidos; o parcial fica com o financeiro e o supervisor no painel
  const marcarPago = useMutation({
    mutationFn: () =>
      api.post(`/financeiro/marcar-pago/${id}`, {
        data: dataPagamento,
        formaPagamento,
        ...(contaPagamento ? { contaBancariaId: contaPagamento } : {}),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['pedido', id] })
      qc.invalidateQueries({ queryKey: ['meus-pedidos'] })
      qc.invalidateQueries({ queryKey: ['pedidos'] })
      setModalPago(false)
      setErroPago('')
    },
    onError: (e: any) => {
      const msg = e?.response?.data?.message
      setErroPago(
        Array.isArray(msg) ? msg.join(' ') : (msg ?? 'Não foi possível marcar como pago.'),
      )
    },
  })

  const marcarEntregue = useMutation({
    mutationFn: () => {
      if (!fotoEntrega) throw new Error('A foto da entrega é obrigatória')
      return api.post(`/pedidos/${id}/entregue`, {
        recebidoPor: recebidoPor.trim() || undefined,
        observacaoEntrega: observacaoEntrega.trim() || undefined,
        fotoEntrega,
      })
    },
    onSuccess: (res) => {
      const atualizado = res.data
      qc.setQueryData(['pedido', id], atualizado)
      qc.setQueryData(['meus-pedidos'], (lista: any[] | undefined) =>
        Array.isArray(lista)
          ? lista.map((item) => (item.id === atualizado?.id ? { ...item, ...atualizado } : item))
          : lista,
      )
      qc.invalidateQueries({ queryKey: ['pedidos'] })
      qc.invalidateQueries({ queryKey: ['meus-pedidos'] })
      qc.invalidateQueries({ queryKey: ['pedido', id] })
      setModalEntrega(false)
      setRecebidoPor('')
      setObservacaoEntrega('')
      setFotoEntrega('')
      setErro('')
    },
    onError: (e: any) => {
      const msg = e?.response?.data?.message
      setErro(
        Array.isArray(msg) ? msg.join(' ') : (msg ?? 'Não foi possível marcar como entregue.'),
      )
    },
  })

  const solicitar = useMutation({
    mutationFn: () =>
      api.post(`/pedidos/${id}/solicitacoes-alteracao`, {
        itens: itens.map((i) => ({
          produtoId: i.produtoId,
          loteId: i.loteId ?? undefined,
          quantidade: i.quantidade,
        })),
      }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['solicitacoes-pedido', id] })
      setErro('')
      setItens((lista) => lista.map((i) => ({ ...i, quantidade: i.original })))
    },
    onError: (e: any) => {
      const msg = e?.response?.data?.message
      setErro(
        Array.isArray(msg) ? msg.join(' ') : (msg ?? 'Não foi possível enviar a solicitação.'),
      )
    },
  })

  const atualizarDireto = useMutation({
    mutationFn: () =>
      api.patch(`/pedidos/${id}`, {
        itens: itens.map((i) => ({
          produtoId: i.produtoId,
          loteId: i.loteId ?? undefined,
          quantidade: i.quantidade,
          valorUnitario: i.valorUnitario,
        })),
      }),
    onSuccess: (res) => {
      const atualizado = res.data
      qc.setQueryData(['pedido', id], atualizado)
      qc.invalidateQueries({ queryKey: ['pedidos'] })
      qc.invalidateQueries({ queryKey: ['meus-pedidos'] })
      qc.invalidateQueries({ queryKey: ['pedido', id] })
      setItens((lista) => lista.map((i) => ({ ...i, original: i.quantidade })))
      setErro('')
    },
    onError: (e: any) => {
      const msg = e?.response?.data?.message
      setErro(
        Array.isArray(msg) ? msg.join(' ') : (msg ?? 'Não foi possível salvar as alterações.'),
      )
    },
  })

  if (isLoading) {
    return (
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin w-8 h-8 border-2 border-green-600 border-t-transparent rounded-full" />
      </div>
    )
  }

  if (!p) {
    return (
      <div className="min-h-screen bg-gray-50 flex flex-col items-center justify-center gap-3">
        <p className="text-4xl">📦</p>
        <p className="text-gray-500 text-sm">Pedido não encontrado.</p>
        <button onClick={() => navigate('/')} className="text-green-600 font-medium text-sm">
          Voltar
        </button>
      </div>
    )
  }

  const status = p.status as string
  const podeSolicitar = STATUS_PODE_SOLICITAR.includes(status)
  const podeEditarDireto = STATUS_PODE_EDITAR_DIRETO.includes(status)
  // Vendedor não marca entrega; o supervisor marca (com foto) quando ele mesmo entrega
  const podeEntregar =
    usuario?.papel === 'SUPERVISOR' &&
    ['APROVADO', 'EM_SEPARACAO', 'PRONTO_PARA_ENTREGA', 'EM_ENTREGA'].includes(status)
  const pendente =
    (solicitacoes as any[]).some((s) => s.status === 'PENDENTE') || !!p.aguardandoAlteracao
  const jaBaixou = podeSolicitar
  const alterou = itens.some((i) => i.quantidade !== i.original)
  const subtotal = Number(p.subtotal ?? 0)
  const frete = Number(p.valorFrete ?? 0)
  const desconto = Number(p.descontoValor ?? 0)
  const total = Number(p.totalFinal ?? 0)
  const previewSubtotal = itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0)

  function estoqueLivre(produtoId: string) {
    const prod = produtos.find((x: any) => x.id === produtoId)
    return Number(prod?.estoqueAtual ?? 0)
  }

  // Com lote, o limite é o saldo do próprio lote (mais o que este pedido já tirou dele)
  function maxQtd(item: ItemEdit) {
    const livre = item.loteId
      ? (lotesDisponiveis.find((l) => l.id === item.loteId)?.quantidadeDisponivel ?? 0)
      : estoqueLivre(item.produtoId)
    return jaBaixou ? livre + item.original : livre
  }

  function alterar(index: number, delta: number) {
    setErro('')
    setItens((lista) =>
      lista.map((item, idx) => {
        if (idx !== index) return item
        const proxima = item.quantidade + delta
        if (proxima < 1) return item
        if (delta > 0 && proxima > maxQtd(item)) return item
        return { ...item, quantidade: proxima }
      }),
    )
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col max-w-lg mx-auto">
      <div className="bg-green-600 px-4 pt-10 pb-5">
        <div className="flex items-center gap-3 mb-3">
          <button
            onClick={() => navigate('/')}
            className="w-8 h-8 bg-green-500 rounded-full flex items-center justify-center text-white shrink-0"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div>
            <h1 className="text-white font-bold leading-tight">
              Pedido #{String(p.numero).padStart(6, '0')}
            </h1>
            <p className="text-green-300 text-xs">{formatDate(p.data)}</p>
          </div>
        </div>
        <span
          className={`text-xs px-3 py-1 rounded-full font-medium ${
            statusPedidoVisivel({
              status,
              aguardandoAlteracao: pendente || p.aguardandoAlteracao,
              aguardandoAutorizacaoPreco: p.aguardandoAutorizacaoPreco,
            }).className
          }`}
        >
          {
            statusPedidoVisivel({
              status,
              aguardandoAlteracao: pendente || p.aguardandoAlteracao,
              aguardandoAutorizacaoPreco: p.aguardandoAutorizacaoPreco,
            }).label
          }
        </span>
      </div>

      <div className="flex-1 overflow-y-auto px-4 pt-4 pb-6 space-y-4">
        <div className="bg-white rounded-xl border border-gray-100 p-4 text-sm space-y-2.5">
          <Row label="Cliente" value={p.cliente?.razaoSocialOuNome} bold />
          {p.vendedor && <Row label="Vendedor" value={p.vendedor?.nome} />}
          <Row
            label="Pagamento"
            value={FORMA_PAGAMENTO_LABEL[p.formaPagamento] ?? p.formaPagamento}
          />
          <Row
            label="Situação"
            value={
              p.statusPagamento === 'PAGO'
                ? `Pago${p.pagamentos?.length ? ` em ${formatDate(p.pagamentos.at(-1).data)}` : ''}`
                : p.statusPagamento === 'VENCIDO'
                  ? 'Vencido'
                  : p.pagamentos?.some((x: any) => Number(x.valor) > 0)
                    ? 'Em aberto · pago parcialmente'
                    : 'Em aberto'
            }
          />
          {p.statusPagamento !== 'PAGO' &&
            !['CANCELADO', 'REJEITADO'].includes(p.status) &&
            usuario?.papel !== 'REVENDEDOR' &&
            (usuario?.papel === 'SUPERVISOR' || p.vendedorId === usuario?.id) && (
              <button
                type="button"
                onClick={() => {
                  setDataPagamento(hojeISO())
                  setErroPago('')
                  // Vem a forma do pedido; Boleto/Outros antigos obrigam a escolher uma atual
                  setFormaPagamento(
                    FORMAS_PAGAMENTO.includes(p.formaPagamento) ? p.formaPagamento : '',
                  )
                  setModalPago(true)
                }}
                className="w-full cursor-pointer rounded-lg bg-green-50 py-2 text-sm font-medium text-green-700"
              >
                Marcar como pago
              </button>
            )}
          <Row
            label="Nota fiscal"
            value={typeof p.necessitaNF === 'boolean' ? (p.necessitaNF ? 'Sim' : 'Não') : undefined}
          />
          {p.necessitaRecibo && <Row label="Recibo de venda" value="Sim" />}
          {p.dataVencimento && (
            <Row
              label="Vencimento"
              value={new Date(p.dataVencimento).toLocaleDateString('pt-BR', { timeZone: 'UTC' })}
            />
          )}
          {p.observacoes && (
            <div className="pt-2 border-t border-gray-100">
              <p className="text-gray-400 text-xs mb-1">Observações</p>
              <p className="text-gray-700">{p.observacoes}</p>
            </div>
          )}
        </div>

        {(p.entregueEm || p.recebidoPor || p.fotoEntrega || p.observacaoEntrega) && (
          <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-2 text-sm">
            <p className="text-xs font-semibold text-gray-500">COMPROVANTE DE ENTREGA</p>
            {p.entregueEm && <Row label="Quando" value={formatDate(p.entregueEm)} />}
            {p.recebidoPor && <Row label="Recebido por" value={p.recebidoPor} />}
            {p.observacaoEntrega && (
              <div className="pt-2 border-t border-gray-100">
                <p className="text-gray-400 text-xs mb-1">Observação</p>
                <p className="text-gray-700">{p.observacaoEntrega}</p>
              </div>
            )}
            {p.fotoEntrega && (
              <img
                src={resolveAssetUrl(p.fotoEntrega)}
                alt="Foto da entrega"
                className="mt-2 w-full rounded-lg border border-gray-100"
              />
            )}
          </div>
        )}

        {(solicitacoes as any[]).length > 0 && (
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100">
              <p className="text-xs font-semibold text-gray-500">SOLICITAÇÕES DE ALTERAÇÃO</p>
            </div>
            {(solicitacoes as any[]).map((s) => (
              <div key={s.id} className="px-4 py-3 border-b border-gray-50 last:border-b-0 text-sm">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-gray-800">
                    {s.quantidadeOriginal} cx → {s.quantidadeSolicitada} cx
                  </p>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${SOLIC_COLOR[s.status]}`}
                  >
                    {SOLIC_LABEL[s.status]}
                  </span>
                </div>
                {s.status === 'NEGADA' && s.resposta && (
                  <p className="text-xs text-red-600 mt-1">Motivo: {s.resposta}</p>
                )}
                {s.status === 'APROVADA' && (
                  <p className="text-xs text-green-700 mt-1">
                    Pedido atualizado com a nova quantidade.
                  </p>
                )}
                {s.status === 'PENDENTE' && (
                  <p className="text-xs text-amber-700 mt-1">Aguardando o administrador.</p>
                )}
              </div>
            ))}
          </div>
        )}

        {(p.devolucoes as any[] | undefined)?.length > 0 && (
          <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
            <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100">
              <p className="text-xs font-semibold text-gray-500">HISTÓRICO DE DEVOLUÇÕES</p>
            </div>
            {(p.devolucoes as any[]).map((d) => (
              <div key={d.id} className="px-4 py-3 border-b border-gray-50 last:border-b-0 text-sm">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-gray-800 font-medium">
                      {new Date(d.data).toLocaleDateString('pt-BR')} · Etiqueta{' '}
                      {d.etiquetaToken ?? '—'}
                    </p>
                    {d.registradoPor && (
                      <p className="text-xs text-gray-500">Registrado por: {d.registradoPor}</p>
                    )}
                  </div>
                  <span
                    className={`text-xs px-2 py-0.5 rounded-full font-medium ${DEVOL_COLOR[d.status] ?? 'bg-gray-100 text-gray-700'}`}
                  >
                    {DEVOL_LABEL[d.status] ?? d.status}
                  </span>
                </div>

                {Array.isArray(d.itens) && d.itens.length > 0 ? (
                  <div className="mt-2 space-y-1">
                    {d.itens.map((item: any) => (
                      <p key={`${d.id}-${item.produtoId}`} className="text-xs text-gray-700">
                        {Number(item.quantidade).toFixed(0)}x {item.nome} ·{' '}
                        {formatBRL(Number(item.valorTotal ?? 0))}
                      </p>
                    ))}
                  </div>
                ) : (
                  d.itensDevolvidos && (
                    <p className="mt-2 text-xs text-gray-700">{d.itensDevolvidos}</p>
                  )
                )}

                <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-500">
                  {d.quantidadeCaixas ? <span>Caixas: {d.quantidadeCaixas}</span> : null}
                  {d.valorDevolucao ? <span>Valor: {formatBRL(d.valorDevolucao)}</span> : null}
                  <span>Fotos: {Array.isArray(d.fotos) ? d.fotos.length : 0}</span>
                </div>

                {d.observacao && <p className="mt-1 text-xs text-gray-600">Obs.: {d.observacao}</p>}
                {d.resposta && (
                  <p className="mt-1 text-xs text-gray-600">Resposta admin: {d.resposta}</p>
                )}
              </div>
            ))}
          </div>
        )}

        {usuario?.papel === 'REVENDEDOR' && <ResumoRevenda pedido={p} />}

        <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
          <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100">
            <p className="text-xs font-semibold text-gray-500">
              {usuario?.papel === 'REVENDEDOR' ? 'PRODUTOS (PREÇO DA FLÓRIDA)' : 'PRODUTOS'}
            </p>
            {podeEditarDireto && (
              <p className="text-xs text-gray-400 mt-0.5">
                Você pode ajustar as quantidades agora. As alterações serão salvas direto no pedido.
              </p>
            )}
            {podeSolicitar && (
              <p className="text-xs text-gray-400 mt-0.5">
                Se o cliente mudar a quantidade, solicite a alteração. O admin aprova ou nega.
              </p>
            )}
          </div>
          {(podeSolicitar || podeEditarDireto ? itens : (p.itens ?? [])).map(
            (item: any, index: number) => {
              const edit = podeSolicitar || podeEditarDireto ? (item as ItemEdit) : null
              const lote = edit
                ? p.itens?.find(
                    (i: any) => i.produtoId === edit.produtoId && i.loteId === edit.loteId,
                  )?.lote
                : item.lote
              const qtd = edit ? edit.quantidade : Math.round(Number(item.quantidade))
              const unit = edit ? edit.valorUnitario : Number(item.valorUnitario)
              const nome = edit ? edit.nome : item.produto?.nome
              const noLimite = edit ? qtd >= maxQtd(edit) : false
              return (
                <div
                  key={edit ? `${edit.produtoId}-${edit.loteId ?? index}` : item.id}
                  className="px-4 py-3 border-b border-gray-50 text-sm last:border-b-0"
                >
                  <div className="flex justify-between items-start gap-2">
                    <span className="font-medium text-gray-900 flex-1">
                      {nome}
                      {lote && (
                        <span className="block text-xs font-normal text-gray-400">
                          {new Date(lote.dataEntrada).toLocaleDateString('pt-BR', {
                            day: '2-digit',
                            month: '2-digit',
                          })}{' '}
                          - lote {lote.numero}
                        </span>
                      )}
                    </span>
                    <span className="font-semibold shrink-0">{formatBRL(qtd * unit)}</span>
                  </div>
                  {edit && !pendente ? (
                    <div className="mt-2 flex items-center justify-between">
                      <p className="text-xs text-gray-400">{formatBRL(unit)} / cx</p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => alterar(index, -1)}
                          disabled={qtd <= 1}
                          className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center disabled:opacity-40"
                        >
                          <Minus className="w-4 h-4" />
                        </button>
                        <span className="w-8 text-center font-semibold">{qtd}</span>
                        <button
                          type="button"
                          onClick={() => alterar(index, 1)}
                          disabled={noLimite}
                          className="w-8 h-8 rounded-lg border border-gray-200 flex items-center justify-center disabled:opacity-40"
                        >
                          <Plus className="w-4 h-4" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <p className="text-xs text-gray-400 mt-0.5">
                      {qtd} cx × {formatBRL(unit)}
                    </p>
                  )}
                </div>
              )
            },
          )}

          <div className="px-4 pt-3 pb-4 space-y-1.5 text-sm border-t border-gray-100">
            <div className="flex justify-between text-gray-500">
              <span>Subtotal</span>
              <span>{formatBRL(alterou ? previewSubtotal : subtotal)}</span>
            </div>
            {frete > 0 && (
              <div className="flex justify-between text-gray-500">
                <span>Frete</span>
                <span>+{formatBRL(frete)}</span>
              </div>
            )}
            {desconto > 0 && (
              <div className="flex justify-between text-red-500">
                <span>Desconto</span>
                <span>-{formatBRL(desconto)}</span>
              </div>
            )}
            <div className="flex justify-between font-bold text-base pt-2 border-t border-gray-100">
              <span>Total</span>
              <span className="text-green-700">
                {formatBRL(alterou ? previewSubtotal + frete - desconto : total)}
              </span>
            </div>
          </div>
        </div>

        {status !== 'AGUARDANDO_APROVACAO' && <RastreioLotes pedidoId={id!} />}

        {(podeSolicitar || podeEditarDireto || podeEntregar) && (
          <div className="space-y-2">
            {erro && <p className="text-xs text-red-600">{erro}</p>}
            {podeSolicitar && !pendente && (
              <button
                type="button"
                disabled={!alterou || solicitar.isPending}
                onClick={() => solicitar.mutate()}
                className="w-full min-h-11 rounded-xl border border-green-600 text-green-700 text-sm font-medium disabled:opacity-50"
              >
                {solicitar.isPending ? 'Enviando...' : 'Solicitar alteração'}
              </button>
            )}
            {podeEditarDireto && (
              <button
                type="button"
                disabled={!alterou || atualizarDireto.isPending}
                onClick={() => atualizarDireto.mutate()}
                className="w-full min-h-11 rounded-xl bg-green-600 text-white text-sm font-medium disabled:opacity-50"
              >
                {atualizarDireto.isPending ? 'Salvando...' : 'Salvar alterações'}
              </button>
            )}
            {podeEntregar && !pendente && (
              <button
                type="button"
                disabled={alterou}
                onClick={() => {
                  setErro('')
                  setModalEntrega(true)
                }}
                className="w-full min-h-11 rounded-xl bg-green-600 text-white text-sm font-medium disabled:opacity-50"
              >
                Marcar como entregue
              </button>
            )}
            {pendente && (
              <p className="text-xs text-amber-700">
                Aguarde o administrador aprovar ou negar a alteração para marcar a entrega.
              </p>
            )}
          </div>
        )}
      </div>

      {modalPago && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center bg-black/40">
          <div className="w-full max-w-lg rounded-t-2xl bg-white p-4 sm:rounded-2xl">
            <div className="flex items-center justify-between mb-3">
              <p className="font-semibold text-gray-900">Marcar como pago</p>
              <button
                type="button"
                onClick={() => setModalPago(false)}
                className="p-2 text-gray-400"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-500 mb-3">
              Só marque quando o cliente pagou o pedido inteiro. Informe o dia em que ele pagou.
            </p>
            <label className="block mb-3">
              <span className="text-xs font-medium text-gray-600">Data do pagamento</span>
              <input
                type="date"
                value={dataPagamento}
                max={hojeISO()}
                onChange={(e) => setDataPagamento(e.target.value)}
                className="mt-1 w-full min-h-11 rounded-lg border border-gray-300 px-3 text-base"
              />
            </label>
            <label className="block mb-3">
              <span className="text-xs font-medium text-gray-600">Forma de pagamento *</span>
              <select
                value={formaPagamento}
                onChange={(e) => setFormaPagamento(e.target.value)}
                className="mt-1 w-full min-h-11 rounded-lg border border-gray-300 bg-white px-3 text-base"
              >
                <option value="">Selecione</option>
                {FORMAS_PAGAMENTO.map((f) => (
                  <option key={f} value={f}>
                    {FORMA_PAGAMENTO_LABEL[f]}
                  </option>
                ))}
              </select>
            </label>
            {contas.length > 0 && (
              <label className="block mb-3">
                <span className="text-xs font-medium text-gray-600">Conta do recebimento *</span>
                <select
                  value={contaPagamento}
                  onChange={(e) => setContaPagamento(e.target.value)}
                  className="mt-1 w-full min-h-11 rounded-lg border border-gray-300 bg-white px-3 text-base"
                >
                  <option value="">Selecione a conta</option>
                  {contas.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.banco && c.banco !== c.nome ? `${c.nome} (${c.banco})` : c.nome}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {erroPago && <p className="text-xs text-red-600 mb-3">{erroPago}</p>}
            <button
              type="button"
              disabled={!dataPagamento || !formaPagamento || faltaConta || marcarPago.isPending}
              onClick={() => marcarPago.mutate()}
              className="w-full cursor-pointer rounded-xl bg-green-600 py-3 text-sm font-semibold text-white disabled:opacity-50"
            >
              {marcarPago.isPending
                ? 'Salvando...'
                : `Confirmar pagamento de ${formatBRL(
                    Math.max(
                      0,
                      Number(p.totalFinal) -
                        (p.pagamentos ?? []).reduce(
                          (acc: number, pg: any) => acc + Number(pg.valor),
                          0,
                        ),
                    ),
                  )}`}
            </button>
          </div>
        </div>
      )}

      {modalEntrega && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center bg-black/40">
          <div className="w-full max-w-lg rounded-t-2xl bg-white p-4 sm:rounded-2xl">
            <div className="flex items-center justify-between mb-3">
              <p className="font-semibold text-gray-900">Confirmar entrega</p>
              <button
                type="button"
                onClick={() => setModalEntrega(false)}
                className="p-2 text-gray-400"
                aria-label="Fechar"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <p className="text-xs text-gray-500 mb-3">
              A foto da entrega é obrigatória. Quem recebeu e observação são opcionais.
            </p>
            <label className="block mb-3">
              <span className="text-xs font-medium text-gray-600">Quem recebeu</span>
              <input
                value={recebidoPor}
                onChange={(e) => setRecebidoPor(e.target.value)}
                className="mt-1 w-full min-h-11 rounded-lg border border-gray-300 px-3 text-sm"
                placeholder="Nome de quem pegou as caixas"
              />
            </label>
            <label className="block mb-3">
              <span className="text-xs font-medium text-gray-600">Observação</span>
              <textarea
                value={observacaoEntrega}
                onChange={(e) => setObservacaoEntrega(e.target.value)}
                rows={2}
                className="mt-1 w-full rounded-lg border border-gray-300 px-3 py-2 text-sm"
                placeholder="Ex.: deixei na porta, cliente pediu para deixar no fundo"
              />
            </label>
            <label className="mb-3 flex cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-gray-300 bg-gray-50 px-3 py-4">
              <Camera className="w-6 h-6 text-gray-500" />
              <span className="text-sm text-gray-600">
                {fotoEntrega ? 'Trocar foto' : 'Tirar ou enviar foto (obrigatório)'}
              </span>
              <input
                type="file"
                accept="image/*"
                capture="environment"
                className="hidden"
                onChange={async (e) => {
                  const file = e.target.files?.[0]
                  if (!file) return
                  try {
                    setFotoEntrega(await comprimirFoto(file))
                  } catch {
                    setErro('Não foi possível ler a foto.')
                  }
                }}
              />
            </label>
            {fotoEntrega && (
              <img
                src={fotoEntrega}
                alt="Prévia"
                className="mb-3 max-h-48 w-full rounded-lg object-cover"
              />
            )}
            <button
              type="button"
              disabled={marcarEntregue.isPending || !fotoEntrega}
              onClick={() => marcarEntregue.mutate()}
              className="w-full min-h-11 rounded-xl bg-green-600 text-white text-sm font-medium disabled:opacity-50"
            >
              {marcarEntregue.isPending ? 'Confirmando...' : 'Confirmar entrega'}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

async function comprimirFoto(file: File): Promise<string> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = reject
      image.src = url
    })
    const max = 960
    const scale = Math.min(1, max / Math.max(img.width, img.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(img.width * scale)
    canvas.height = Math.round(img.height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('canvas')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas.toDataURL('image/jpeg', 0.62)
  } finally {
    URL.revokeObjectURL(url)
  }
}

function Row({ label, value, bold }: { label: string; value?: string; bold?: boolean }) {
  if (!value) return null
  return (
    <div className="flex justify-between gap-3">
      <span className="text-gray-500 shrink-0">{label}</span>
      <span className={`text-right ${bold ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>
        {value}
      </span>
    </div>
  )
}

// De qual lote saiu cada caixa do pedido e como ficou o saldo do lote
function RastreioLotes({ pedidoId }: { pedidoId: string }) {
  const { data } = useQuery({
    queryKey: ['pedido-lotes', pedidoId],
    queryFn: () => api.get(`/pedidos/${pedidoId}/lotes`).then((r) => r.data),
  })
  const movimentos = (data?.movimentos ?? []) as any[]
  if (movimentos.length === 0) return null

  const dataLote = (d: string) =>
    new Date(d).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit' })

  return (
    <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
      <div className="px-4 py-2.5 bg-gray-50 border-b border-gray-100">
        <p className="text-xs font-semibold text-gray-500">LOTES UTILIZADOS</p>
      </div>
      {movimentos.map((m) => (
        <div key={m.id} className="px-4 py-2.5 border-b border-gray-50 text-sm last:border-b-0">
          <p className="text-gray-900">
            {m.tipo === 'SAIDA' ? '' : '↩ '}
            {m.quantidade} cx {m.produtoNome} → {dataLote(m.loteData)} - lote {m.loteNumero}
          </p>
          <p className="text-xs text-gray-400">
            {m.origem}
            {m.saldoAntes != null && ` • saldo do lote ${m.saldoAntes} → ${m.saldoDepois} cx`}
          </p>
        </div>
      ))}
    </div>
  )
}
