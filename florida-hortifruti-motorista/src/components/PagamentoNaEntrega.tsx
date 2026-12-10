import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Camera, Wallet } from 'lucide-react'
import { api } from '../lib/api'
import { comprimirFoto } from '../lib/foto'

// Formas que o motorista recebe na entrega (faturado não é recebimento na hora)
const FORMAS: Record<string, string> = {
  DINHEIRO: 'Dinheiro',
  PIX: 'Pix',
  CARTAO_DEBITO: 'Cartão de débito',
  CARTAO_CREDITO: 'Cartão de crédito',
  LINK_PAGAMENTO: 'Link de pagamento',
}

const formatBRL = (v: number) => v.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })

type Conta = { id: string; nome: string; banco: string | null }

// Motorista comercial: depois de confirmar a entrega, registra o que recebeu. Em dinheiro a
// foto do dinheiro em mãos é obrigatória (o financeiro confere no pagamento do pedido).
export function PagamentoNaEntrega({ pedidoId, saldo }: { pedidoId: string; saldo: number }) {
  const qc = useQueryClient()
  const [forma, setForma] = useState('')
  const [valor, setValor] = useState(saldo.toFixed(2).replace('.', ','))
  const [conta, setConta] = useState('')
  const [foto, setFoto] = useState<Blob | null>(null)
  const [preview, setPreview] = useState('')
  const [erro, setErro] = useState('')

  const { data: contas = [] } = useQuery<Conta[]>({
    queryKey: ['contas-bancarias-ativas'],
    queryFn: () => api.get('/financeiro/contas-bancarias/ativas').then((r) => r.data),
    staleTime: 60_000,
  })

  const valorNumero = Number(valor.replace(',', '.'))
  const valorOk = valorNumero > 0 && valorNumero <= saldo + 0.01
  const faltaFoto = forma === 'DINHEIRO' && !foto
  const faltaConta = contas.length > 0 && !conta

  const registrar = useMutation({
    mutationFn: () => {
      const body = new FormData()
      body.append('valor', String(valorNumero))
      body.append('formaPagamento', forma)
      if (conta) body.append('contaBancariaId', conta)
      if (foto) body.append('foto', foto, 'comprovante.jpg')
      return api.post(`/motorista/entregas/${pedidoId}/pagamento`, body)
    },
    onSuccess: (res) => {
      qc.setQueryData(['motorista-entrega', pedidoId], res.data)
      setErro('')
    },
    onError: (e: any) => {
      const msg = e?.response?.data?.message
      setErro(
        Array.isArray(msg) ? msg.join(' ') : (msg ?? 'Não foi possível registrar o pagamento.'),
      )
    },
  })

  const campo = 'mt-1 w-full min-h-11 rounded-xl border border-gray-300 bg-white px-3 text-base'

  return (
    <section className="space-y-3 rounded-3xl border border-amber-200 bg-amber-50/60 p-4 shadow-sm">
      <div className="flex items-center gap-2">
        <Wallet className="h-5 w-5 text-amber-700" />
        <p className="text-sm font-semibold text-amber-900">Registrar pagamento</p>
      </div>
      <p className="text-xs text-amber-900/80">Em aberto: {formatBRL(saldo)}</p>
      <label className="block">
        <span className="text-xs font-medium text-gray-700">Forma de pagamento *</span>
        <select value={forma} onChange={(e) => setForma(e.target.value)} className={campo}>
          <option value="">Selecione</option>
          {Object.entries(FORMAS).map(([id, label]) => (
            <option key={id} value={id}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label className="block">
        <span className="text-xs font-medium text-gray-700">Valor recebido (R$) *</span>
        <input
          inputMode="decimal"
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          className={campo}
        />
      </label>
      {!valorOk && valor && (
        <p className="text-xs text-red-600">
          O valor deve ser maior que zero e até o saldo em aberto.
        </p>
      )}
      {contas.length > 0 && (
        <label className="block">
          <span className="text-xs font-medium text-gray-700">Conta do recebimento *</span>
          <select value={conta} onChange={(e) => setConta(e.target.value)} className={campo}>
            <option value="">Selecione a conta</option>
            {contas.map((c) => (
              <option key={c.id} value={c.id}>
                {c.banco && c.banco !== c.nome ? `${c.nome} (${c.banco})` : c.nome}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed bg-white px-3 py-5">
        <Camera className="h-6 w-6 text-gray-500" />
        <span className="text-sm text-gray-600">
          {preview
            ? 'Trocar foto'
            : forma === 'DINHEIRO'
              ? 'Foto do dinheiro recebido (obrigatória)'
              : 'Foto do comprovante (opcional)'}
        </span>
        <input
          type="file"
          accept="image/*"
          capture="environment"
          aria-label="Foto do pagamento"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            if (!file) return
            try {
              const blob = await comprimirFoto(file)
              setFoto(blob)
              setPreview(URL.createObjectURL(blob))
            } catch {
              setErro('Não foi possível ler a foto.')
            }
          }}
        />
      </label>
      {preview && (
        <img
          src={preview}
          alt="Prévia do pagamento"
          className="max-h-48 w-full rounded-xl object-cover"
        />
      )}
      {faltaFoto && (
        <p className="text-xs text-red-600">No dinheiro, a foto do valor recebido é obrigatória.</p>
      )}
      {erro && <p className="text-sm text-red-600">{erro}</p>}
      <button
        type="button"
        disabled={!forma || !valorOk || faltaFoto || faltaConta || registrar.isPending}
        onClick={() => registrar.mutate()}
        className="flex min-h-12 w-full items-center justify-center rounded-2xl bg-amber-600 text-sm font-semibold text-white shadow-sm disabled:cursor-not-allowed disabled:opacity-50"
      >
        {registrar.isPending ? 'Registrando...' : 'Confirmar pagamento'}
      </button>
    </section>
  )
}
