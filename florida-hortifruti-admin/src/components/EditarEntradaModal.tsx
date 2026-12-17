import { useEffect, useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { formatBRL, formatDate, formatQtd, unidadeVenda } from '../lib/utils'
import { previewRateio } from '../lib/rateio'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { Input, MoneyInput, Select } from './ui/Input'
import { FornecedorSelect } from './FornecedorSelect'

type Compra = {
  id: string
  fornecedor: string
  fornecedorId: string | null
  valorFrete: number
  valorComissao: number
  observacao: string | null
  data: string
  itens: {
    id: string
    produto: { id: string; nome: string }
    quantidade: number
    valorUnitario: number
    custoUnitarioFinal: number
    lote: { id: string; numero: string; dataEntrada: string; quantidadeVendida: number } | null
  }[]
}

// Frete e comissão muitas vezes são pagos depois da compra, com parte do lote já vendida.
// Aqui a entrada é corrigida e o custo da caixa de cada lote é recalculado.
export function EditarEntradaModal({
  compraId,
  onClose,
}: {
  compraId: string | null
  onClose: () => void
}) {
  const qc = useQueryClient()
  const [form, setForm] = useState({
    fornecedor: '',
    fornecedorId: '',
    valorFrete: 0,
    valorComissao: 0,
    observacao: '',
    valores: {} as Record<string, number>,
    quantidades: {} as Record<string, string>,
    produtos: {} as Record<string, string>,
  })
  const [erro, setErro] = useState('')

  const { data: produtos = [] } = useQuery({
    queryKey: ['produtos'],
    queryFn: () => api.get('/produtos').then((r) => r.data),
    enabled: !!compraId,
  })

  const { data: compra, isLoading } = useQuery<Compra>({
    queryKey: ['compra-estoque', compraId],
    queryFn: () => api.get(`/estoque/compras/${compraId}`).then((r) => r.data),
    enabled: !!compraId,
  })

  useEffect(() => {
    if (!compra) return
    setErro('')
    setForm({
      fornecedor: compra.fornecedor,
      fornecedorId: compra.fornecedorId ?? '',
      valorFrete: compra.valorFrete,
      valorComissao: compra.valorComissao,
      observacao: compra.observacao ?? '',
      valores: Object.fromEntries(compra.itens.map((item) => [item.id, item.valorUnitario])),
      quantidades: Object.fromEntries(
        compra.itens.map((item) => [item.id, String(item.quantidade)]),
      ),
      produtos: Object.fromEntries(compra.itens.map((item) => [item.id, item.produto.id])),
    })
  }, [compra])

  const quantidadeDe = (item: Compra['itens'][number]) =>
    Number(form.quantidades[item.id] ?? item.quantidade)

  const rateio = useMemo(
    () =>
      previewRateio(
        (compra?.itens ?? []).map((item) => ({
          produtoId: form.produtos[item.id] ?? item.produto.id,
          quantidade: Number(form.quantidades[item.id] ?? item.quantidade),
          valorProduto: form.valores[item.id] ?? item.valorUnitario,
        })),
        form.valorFrete,
        form.valorComissao,
      ),
    [compra, form],
  )

  const salvar = useMutation({
    mutationFn: () =>
      api.patch(`/estoque/compras/${compraId}`, {
        // Entrada antiga sem cadastro mantém o nome até alguém escolher um fornecedor
        ...(form.fornecedorId
          ? { fornecedorId: form.fornecedorId }
          : { fornecedor: form.fornecedor }),
        valorFrete: Number(form.valorFrete || 0),
        valorComissao: Number(form.valorComissao || 0),
        observacao: form.observacao,
        itens: (compra?.itens ?? []).map((item) => ({
          id: item.id,
          valorProduto: Number(form.valores[item.id] ?? item.valorUnitario),
          quantidade: quantidadeDe(item),
          produtoId: form.produtos[item.id] ?? item.produto.id,
        })),
      }),
    onSuccess: () => {
      for (const key of [
        'compra-estoque',
        'estoque-saldos',
        'produtos',
        'dashboard',
        'lotes',
        'historico',
        'metas-hoje',
        'metas-mes',
      ]) {
        qc.invalidateQueries({ queryKey: [key] })
      }
      onClose()
    },
    onError: (e: any) => {
      const msg = e?.response?.data?.message
      setErro(Array.isArray(msg) ? msg.join(' ') : (msg ?? 'Não foi possível salvar a entrada.'))
    },
  })

  const algumVendido = compra?.itens.some((item) => (item.lote?.quantidadeVendida ?? 0) > 0)

  return (
    <Modal
      open={!!compraId}
      onClose={onClose}
      title="Editar entrada de estoque"
      size="xl"
      closeOnBackdropClick={false}
    >
      {isLoading || !compra ? (
        <p className="py-6 text-center text-sm text-gray-400">Carregando...</p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault()
            setErro('')
            salvar.mutate()
          }}
          className="space-y-4"
        >
          <p className="text-xs text-gray-500">
            Entrada de {formatDate(compra.data)}. Ao salvar, o custo da caixa de cada lote é
            recalculado com o novo frete e a nova comissão
            {algumVendido ? ', inclusive das caixas que já foram vendidas' : ''}. A quantidade não
            pode ficar abaixo do que já saiu do lote, e o produto só pode ser trocado enquanto
            nenhuma caixa saiu.
          </p>
          <FornecedorSelect
            fornecedorId={form.fornecedorId}
            nomeAtual={form.fornecedor}
            onChange={({ id, nome }) =>
              setForm((f) => ({ ...f, fornecedorId: id, fornecedor: nome }))
            }
          />
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <MoneyInput
              label="Frete da compra"
              value={form.valorFrete}
              onValueChange={(valorFrete) => setForm((f) => ({ ...f, valorFrete }))}
            />
            <MoneyInput
              label="Comissão da compra"
              value={form.valorComissao}
              onValueChange={(valorComissao) => setForm((f) => ({ ...f, valorComissao }))}
            />
          </div>

          <div className="space-y-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-gray-500">
              Produtos da compra
            </p>
            {compra.itens.map((item, index) => {
              const novo = rateio[index]
              const mudou = novo && Math.abs(novo.custoCaixa - item.custoUnitarioFinal) >= 0.005
              const vendidas = item.lote?.quantidadeVendida ?? 0
              const produtoId = form.produtos[item.id] ?? item.produto.id
              const { fracionada } = unidadeVenda(
                produtos.find((p: any) => p.id === produtoId)?.unidadeVenda,
              )
              return (
                <div key={item.id} className="rounded-xl border border-gray-200 p-3 space-y-2">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <p className="text-sm font-semibold text-gray-800">{item.produto.nome}</p>
                    <p className="text-xs text-gray-500">
                      {item.lote
                        ? `${formatDate(item.lote.dataEntrada).slice(0, 5)} - lote ${item.lote.numero} · `
                        : ''}
                      {formatQtd(item.quantidade)} cx
                      {item.lote && item.lote.quantidadeVendida > 0
                        ? ` · ${formatQtd(item.lote.quantidadeVendida)} cx já vendidas`
                        : ''}
                    </p>
                  </div>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                    <Select
                      label="Produto"
                      value={form.produtos[item.id] ?? item.produto.id}
                      disabled={vendidas > 0}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          produtos: { ...f.produtos, [item.id]: e.target.value },
                        }))
                      }
                    >
                      {!(produtos as any[]).some((p) => p.id === item.produto.id) && (
                        <option value={item.produto.id}>{item.produto.nome}</option>
                      )}
                      {(produtos as any[]).map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome}
                        </option>
                      ))}
                    </Select>
                    <Input
                      type="number"
                      min={fracionada ? Math.max(0.01, vendidas) : Math.max(1, vendidas)}
                      step={fracionada ? '0.01' : '1'}
                      required
                      label="Quantidade (cx) *"
                      value={form.quantidades[item.id] ?? String(item.quantidade)}
                      onChange={(e) =>
                        setForm((f) => ({
                          ...f,
                          quantidades: { ...f.quantidades, [item.id]: e.target.value },
                        }))
                      }
                    />
                    <MoneyInput
                      label="Valor do produto (por caixa) *"
                      required
                      value={form.valores[item.id] ?? item.valorUnitario}
                      onValueChange={(valor) =>
                        setForm((f) => ({ ...f, valores: { ...f.valores, [item.id]: valor } }))
                      }
                    />
                  </div>
                  {novo && (
                    <p className="text-xs text-gray-600">
                      Custo da caixa: {formatBRL(item.custoUnitarioFinal)}
                      {mudou && (
                        <>
                          {' → '}
                          <strong className="text-green-700">{formatBRL(novo.custoCaixa)}</strong>
                        </>
                      )}
                      {(novo.rateioFrete > 0 || novo.rateioComissao > 0) &&
                        ` · rateio frete ${formatBRL(novo.rateioFrete)} · comissão ${formatBRL(novo.rateioComissao)}`}
                    </p>
                  )}
                </div>
              )
            })}
          </div>

          <Input
            label="Observação"
            value={form.observacao}
            onChange={(e) => setForm((f) => ({ ...f, observacao: e.target.value }))}
          />
          {erro && <p className="text-sm text-red-600">{erro}</p>}
          <div className="flex justify-end gap-2 pt-2 border-t border-gray-100">
            <Button type="button" variant="secondary" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvar.isPending}>
              {salvar.isPending ? 'Salvando...' : 'Salvar e recalcular custo'}
            </Button>
          </div>
        </form>
      )}
    </Modal>
  )
}
