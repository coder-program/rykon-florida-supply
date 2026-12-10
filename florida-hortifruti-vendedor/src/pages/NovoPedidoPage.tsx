import { useState, useCallback, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search, Plus, Minus, ChevronRight, ArrowLeft, Check, AlertTriangle, X } from 'lucide-react'
import { api } from '../lib/api'
import { useAuth } from '../contexts/useAuth'
import {
  FORMA_PAGAMENTO_LABEL,
  FORMAS_PAGAMENTO,
  formatBRL,
  formatDate,
  hojeISO,
} from '../lib/utils'
import { salvarRascunho, carregarRascunho, limparRascunho } from '../lib/draft'
import {
  HorarioFuncionamentoCampos,
  type PeriodoFuncionamento,
} from '../components/HorarioFuncionamentoCampos'

type Etapa = 'cliente' | 'produtos' | 'extras' | 'confirmar'

interface Item {
  produtoId: string
  nome: string
  quantidade: number
  valorUnitario: number
  loteId?: string
  loteLabel?: string
}

interface LoteDisponivel {
  id: string
  produtoId: string
  numero: string
  dataEntrada: string
  quantidadeDisponivel: number
  precoSugeridoVenda?: number | null
}

function rotuloLote(l: LoteDisponivel) {
  const data = new Date(l.dataEntrada).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
  })
  return `${data} - lote ${l.numero}`
}
interface DadosPedido {
  clienteId: string
  clienteNome: string
  // Dia em que a venda foi fechada; vazio = hoje
  dataPedido: string
  itens: Item[]
  valorFrete: number
  freteInclusoNoPreco: boolean
  descontoValor: number
  descontoPercentual: number
  usarPercentual: boolean
  formaPagamento: string
  dataVencimento: string
  condicaoNegociada: string
  necessitaNF: boolean
  necessitaRecibo: boolean
  observacoes: string
}

interface NovoClienteForm {
  razaoSocialOuNome: string
  cnpjCpf: string
  telefone: string
  endereco: {
    cep: string
    logradouro: string
    numero: string
    complemento: string
    bairro: string
    estadoId: string
    cidadeId: string
    pontoReferencia: string
  }
}

type NovoClienteErros = Partial<Record<keyof NovoClienteForm, string>>

const VAZIO: DadosPedido = {
  clienteId: '',
  clienteNome: '',
  dataPedido: '',
  itens: [],
  valorFrete: 0,
  freteInclusoNoPreco: false,
  descontoValor: 0,
  descontoPercentual: 0,
  usarPercentual: false,
  formaPagamento: 'PIX',
  dataVencimento: '',
  condicaoNegociada: '',
  necessitaNF: false,
  necessitaRecibo: false,
  observacoes: '',
}

const LIMITE_NOME_CLIENTE = 120
const LIMITE_OBSERVACOES_PEDIDO = 255
const LIMITE_CONDICAO_NEGOCIADA = 80

function limitarTexto(valor: string, max: number) {
  return valor.slice(0, max)
}

function calcularTotais(d: DadosPedido) {
  const subtotal = d.itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0)
  const desconto = d.usarPercentual ? (subtotal * d.descontoPercentual) / 100 : d.descontoValor
  return { subtotal, desconto, total: subtotal + d.valorFrete - desconto }
}

function somenteDigitos(valor: string) {
  return valor.replace(/\D/g, '')
}

function isCpfValido(digits: string) {
  if (!/^\d{11}$/.test(digits) || /^([0-9])\1{10}$/.test(digits)) return false

  const calc = (limite: number) => {
    let soma = 0
    for (let i = 0; i < limite; i += 1) soma += Number(digits[i]) * (limite + 1 - i)
    const resto = (soma * 10) % 11
    return resto === 10 ? 0 : resto
  }

  return calc(9) === Number(digits[9]) && calc(10) === Number(digits[10])
}

function isCnpjValido(digits: string) {
  if (!/^\d{14}$/.test(digits) || /^([0-9])\1{13}$/.test(digits)) return false

  const calc = (base: number[], pesos: number[]) => {
    const soma = base.reduce((acc, digit, index) => acc + digit * pesos[index], 0)
    const resto = soma % 11
    return resto < 2 ? 0 : 11 - resto
  }

  const numeros = digits.split('').map(Number)
  const primeiro = calc(numeros.slice(0, 12), [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  const segundo = calc(numeros.slice(0, 13), [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2])
  return primeiro === numeros[12] && segundo === numeros[13]
}

function isTelefoneValido(valor: string) {
  const digits = somenteDigitos(valor)
  if (digits.length < 10 || digits.length > 11) return false
  if (/^([0-9])\1+$/.test(digits)) return false
  return true
}

function formatarCpfCnpj(valor: string) {
  const digits = somenteDigitos(valor).slice(0, 14)
  if (digits.length <= 11) {
    const partes = []
    if (digits.length > 0) partes.push(digits.slice(0, Math.min(3, digits.length)))
    if (digits.length > 3) partes.push(digits.slice(3, Math.min(6, digits.length)))
    if (digits.length > 6) partes.push(digits.slice(6, Math.min(9, digits.length)))
    const sufixo = digits.length > 9 ? digits.slice(9, 11) : ''
    let formatted = partes.join('.')
    if (digits.length > 9) formatted += `-${sufixo}`
    return formatted
  }

  const partes = []
  if (digits.length > 0) partes.push(digits.slice(0, Math.min(2, digits.length)))
  if (digits.length > 2) partes.push(digits.slice(2, Math.min(5, digits.length)))
  if (digits.length > 5) partes.push(digits.slice(5, Math.min(8, digits.length)))
  const bloco = digits.length > 8 ? digits.slice(8, Math.min(12, digits.length)) : ''
  const sufixo = digits.length > 12 ? digits.slice(12, 14) : ''
  let formatted = partes.join('.')
  if (digits.length > 8) formatted += `/${bloco}`
  if (digits.length > 12) formatted += `-${sufixo}`
  return formatted
}

function formatarTelefone(valor: string) {
  const digits = somenteDigitos(valor).slice(0, 11)
  if (!digits) return ''
  if (digits.length <= 2) return `(${digits}`

  const ddd = digits.slice(0, 2)
  const restante = digits.slice(2)
  if (restante.length <= 4) return `(${ddd}) ${restante}`
  if (restante.length <= 8) return `(${ddd}) ${restante.slice(0, 4)}-${restante.slice(4)}`
  return `(${ddd}) ${restante.slice(0, 5)}-${restante.slice(5, 9)}`
}

function formatarCep(valor: string) {
  const digits = somenteDigitos(valor).slice(0, 8)
  if (!digits) return ''
  if (digits.length <= 5) return digits
  return `${digits.slice(0, 5)}-${digits.slice(5)}`
}

function formatarNumeroBR(valor: number, casas = 2) {
  return Number(valor || 0).toLocaleString('pt-BR', {
    minimumFractionDigits: casas,
    maximumFractionDigits: casas,
  })
}

function parseNumeroBR(valor: string) {
  const limpo = valor.replace(/[^\d,.-]/g, '').trim()
  if (!limpo) return 0

  const temVirgula = limpo.includes(',')
  if (temVirgula) {
    const normalizado = limpo.replace(/\./g, '').replace(',', '.')
    return Number(normalizado) || 0
  }

  const partes = limpo.split('.')
  if (partes.length > 2) return Number(partes.join('')) || 0
  if (partes.length === 2 && partes[1].length === 3) return Number(partes.join('')) || 0

  return Number(limpo) || 0
}

function normalizarTextoBusca(valor: string) {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .toLowerCase()
    .trim()
}

function garantirLista<T>(valor: unknown): T[] {
  if (Array.isArray(valor)) return valor as T[]

  if (valor && typeof valor === 'object') {
    const obj = valor as { data?: unknown; items?: unknown; results?: unknown }
    if (Array.isArray(obj.data)) return obj.data as T[]
    if (Array.isArray(obj.items)) return obj.items as T[]
    if (Array.isArray(obj.results)) return obj.results as T[]
  }

  return []
}

function validarNovoCliente(form: NovoClienteForm): NovoClienteErros {
  const erros: NovoClienteErros = {}
  const nome = form.razaoSocialOuNome.trim()
  const cnpjCpf = form.cnpjCpf.trim()
  const telefone = form.telefone.trim()

  if (!nome) {
    erros.razaoSocialOuNome = 'Informe o nome ou razão social.'
  } else if (nome.length < 3) {
    erros.razaoSocialOuNome = 'Use pelo menos 3 caracteres.'
  } else if (nome.length > LIMITE_NOME_CLIENTE) {
    erros.razaoSocialOuNome = `Use no máximo ${LIMITE_NOME_CLIENTE} caracteres.`
  } else if (!/^[\p{L}\p{N} .,'&()\/-]+$/u.test(nome)) {
    erros.razaoSocialOuNome = 'Use apenas letras, números e sinais básicos.'
  }

  if (cnpjCpf) {
    const digits = somenteDigitos(cnpjCpf)
    if (
      !(digits.length === 11
        ? isCpfValido(digits)
        : digits.length === 14
          ? isCnpjValido(digits)
          : false)
    ) {
      erros.cnpjCpf = 'CPF ou CNPJ inválido.'
    }
  }

  if (!telefone) {
    erros.telefone = 'Informe o telefone.'
  } else if (!isTelefoneValido(telefone)) {
    erros.telefone = 'Telefone inválido.'
  }

  const endereco = form.endereco
  if (
    !endereco.cep ||
    !endereco.logradouro ||
    !endereco.numero ||
    !endereco.complemento ||
    !endereco.bairro ||
    !endereco.estadoId ||
    !endereco.cidadeId ||
    !endereco.pontoReferencia
  ) {
    erros.endereco =
      'Todos os campos de endereço são obrigatórios: CEP, logradouro, número, complemento, bairro, estado, cidade e ponto de referência.'
  }

  return erros
}

function EtapaCliente({
  dados,
  onSelecionar,
  onNovo,
}: {
  dados: DadosPedido
  onSelecionar: (id: string, nome: string) => void
  onNovo: () => void
}) {
  const [busca, setBusca] = useState('')
  const revendedor = useAuth().usuario?.papel === 'REVENDEDOR'

  const { data: clientes = [], isFetching } = useQuery({
    queryKey: ['clientes-busca', busca],
    queryFn: () =>
      api.get('/clientes', { params: busca ? { busca } : {} }).then((r) => garantirLista(r.data)),
    staleTime: 0,
  })

  return (
    <div className="flex flex-col h-full">
      <div className="px-4 pt-4 pb-3">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
          <input
            value={busca}
            onChange={(e) => setBusca(e.target.value)}
            autoFocus
            placeholder={
              revendedor ? 'Buscar pelo nome...' : 'Buscar por nome, CNPJ ou telefone...'
            }
            className="w-full pl-10 pr-4 py-3 bg-white border border-gray-200 rounded-xl text-base focus:outline-none focus:ring-2 focus:ring-green-500"
          />
        </div>
      </div>

      <button
        onClick={onNovo}
        className="mx-4 mb-3 flex cursor-pointer items-center gap-3 bg-green-50 border border-green-200 rounded-xl px-4 py-3 text-green-700"
      >
        <Plus className="w-5 h-5" />
        <span className="font-medium text-sm">Cadastrar novo cliente</span>
      </button>

      <div className="flex-1 overflow-y-auto px-4 space-y-2">
        {isFetching && <p className="text-center py-6 text-gray-400 text-sm">Buscando...</p>}
        {clientes.map((c: any) => (
          <button
            key={c.id}
            onClick={() => onSelecionar(c.id, c.razaoSocialOuNome)}
            className={`w-full cursor-pointer text-left bg-white rounded-xl px-4 py-3.5 border transition active:bg-green-50 ${
              dados.clienteId === c.id ? 'border-green-500 bg-green-50' : 'border-gray-100'
            }`}
          >
            <p className="font-semibold text-gray-900 text-sm">{c.razaoSocialOuNome}</p>
            {c.nomeFantasia && <p className="text-xs text-gray-400">{c.nomeFantasia}</p>}
            <p className="text-xs text-gray-500 mt-0.5">
              {/* Cliente da Flórida para o revendedor: só nome e cidade */}
              {c.cnpjCpf === undefined
                ? (c.cidade ?? 'Cidade não informada')
                : !c.cnpjCpf || c.cnpjCpf.startsWith('SEM-DOC-')
                  ? 'CPF/CNPJ não informado'
                  : c.cnpjCpf}
            </p>
          </button>
        ))}
      </div>
    </div>
  )
}

// ── Etapa 2: seleção de produtos ────────────────────────────────────────────
// Cada linha é produto + lote. O vendedor escolhe o lote (nunca automático) e pode dividir
// o mesmo produto entre lotes, ex.: 20 cx do lote 1 + 10 cx do lote 2.
const AVISO_ABAIXO_SUGERIDO =
  '⚠️ O valor informado está abaixo do preço sugerido. Entre em contato com seu responsável para solicitar a autorização da venda por esse valor.'

// Preço sugerido do lote; sem ele, para o revendedor vale o do produto (mesma regra da API,
// que deixa o pedido "Aguardando autorização" quando ele vende abaixo disso)
function precoSugeridoItem(
  item: Item,
  lotes: LoteDisponivel[],
  produtos: any[],
  revendedor: boolean,
) {
  const doLote = lotes.find((l) => l.id === item.loteId)?.precoSugeridoVenda ?? null
  if (doLote != null || !revendedor) return doLote
  const doProduto = Number(produtos.find((p) => p.id === item.produtoId)?.precoSugerido)
  return doProduto > 0 ? doProduto : null
}

function revendaAbaixoDoSugerido(itens: Item[], lotes: LoteDisponivel[], produtos: any[]) {
  return itens.some((i) => {
    const sugerido = precoSugeridoItem(i, lotes, produtos, true)
    return sugerido != null && i.valorUnitario < sugerido
  })
}

function EtapaProdutos({ itens, onChange }: { itens: Item[]; onChange: (itens: Item[]) => void }) {
  // Revendedor digita o preço que cobra do cliente dele; o da Flórida vem na aprovação
  const revendedor = useAuth().usuario?.papel === 'REVENDEDOR'
  const { data: produtos = [] } = useQuery({
    queryKey: ['produtos'],
    queryFn: () => api.get('/produtos').then((r) => garantirLista(r.data)),
  })

  const { data: lotes = [] } = useQuery<LoteDisponivel[]>({
    queryKey: ['lotes-disponiveis'],
    queryFn: () => api.get('/estoque/lotes/disponiveis').then((r) => garantirLista(r.data)),
  })

  function lotesDoProduto(produtoId: string) {
    return lotes.filter((l) => l.produtoId === produtoId)
  }

  function saldoLote(loteId?: string) {
    return lotes.find((l) => l.id === loteId)?.quantidadeDisponivel ?? 0
  }

  function precoSugerido(item: Item) {
    return precoSugeridoItem(item, lotes, produtos as any[], revendedor)
  }

  function atualizar(index: number, patch: Partial<Item>) {
    onChange(itens.map((i, idx) => (idx === index ? { ...i, ...patch } : i)))
  }

  function adicionarLinha(p: any) {
    const usados = new Set(itens.filter((i) => i.produtoId === p.id).map((i) => i.loteId))
    const livres = lotesDoProduto(p.id).filter((l) => !usados.has(l.id))
    if (livres.length === 0) return
    // Só preenche o lote sozinho quando não há escolha a fazer (um único lote livre)
    const unico = livres.length === 1 ? livres[0] : undefined
    const precoBase = itens.find((i) => i.produtoId === p.id)?.valorUnitario
    onChange([
      ...itens,
      {
        produtoId: p.id,
        nome: p.nome,
        quantidade: 1,
        valorUnitario: precoBase ?? Number(p.precoSugerido),
        loteId: unico?.id,
        loteLabel: unico ? rotuloLote(unico) : undefined,
      },
    ])
  }

  function setLote(index: number, loteId: string) {
    const lote = lotes.find((l) => l.id === loteId)
    const item = itens[index]
    atualizar(index, {
      loteId: lote?.id,
      loteLabel: lote ? rotuloLote(lote) : undefined,
      quantidade: lote
        ? Math.max(1, Math.min(item.quantidade, lote.quantidadeDisponivel))
        : item.quantidade,
    })
  }

  function mudarQuantidade(index: number, delta: number) {
    const item = itens[index]
    const nova = item.quantidade + delta
    if (nova <= 0) {
      onChange(itens.filter((_, idx) => idx !== index))
      return
    }
    if (delta > 0 && item.loteId && nova > saldoLote(item.loteId)) return
    atualizar(index, { quantidade: nova })
  }

  // Digitação livre: vazio vira 0 enquanto edita e volta a 1 ao sair do campo
  function digitarQuantidade(index: number, valor: string) {
    const n = Number.parseInt(valor, 10)
    atualizar(index, { quantidade: Number.isFinite(n) ? Math.max(0, n) : 0 })
  }

  function confirmarQuantidade(index: number) {
    if (itens[index].quantidade <= 0) atualizar(index, { quantidade: 1 })
  }

  const linhasSemLote = itens.some((i) => !i.loteId)
  const acimaDoSaldo = itens.some((i) => i.loteId && i.quantidade > saldoLote(i.loteId))

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto px-4 pt-4 space-y-3">
        {produtos.map((p: any) => {
          const estoque = Number(p.estoqueAtual ?? 0)
          const opcoesLote = lotesDoProduto(p.id)
          const semEstoque = estoque <= 0 || opcoesLote.length === 0
          const linhas = itens
            .map((item, index) => ({ item, index }))
            .filter(({ item }) => item.produtoId === p.id)
          const usados = new Set(linhas.map(({ item }) => item.loteId))
          const temLoteLivre = opcoesLote.some((l) => !usados.has(l.id))
          return (
            <div
              key={p.id}
              className={`bg-white rounded-xl border px-4 py-3.5 transition ${
                semEstoque && linhas.length === 0
                  ? 'border-gray-100 opacity-60'
                  : linhas.length > 0
                    ? 'border-green-400'
                    : 'border-gray-100'
              }`}
            >
              <div className="flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => linhas.length === 0 && adicionarLinha(p)}
                  disabled={semEstoque || linhas.length > 0}
                  className="flex-1 min-w-0 cursor-pointer text-left disabled:cursor-default"
                >
                  <p className="font-semibold text-gray-900 text-sm">{p.nome}</p>
                  <p className="text-xs text-gray-400">
                    {p.codigoInterno} • {p.unidadeVenda}
                    {semEstoque ? ' • sem lote com saldo' : ` • ${estoque} cx`}
                  </p>
                </button>
                {linhas.length === 0 && (
                  <button
                    onClick={() => adicionarLinha(p)}
                    disabled={semEstoque}
                    className="w-8 h-8 cursor-pointer bg-green-100 text-green-700 rounded-lg flex items-center justify-center disabled:cursor-not-allowed disabled:opacity-40 disabled:bg-gray-100 disabled:text-gray-400"
                  >
                    <Plus className="w-4 h-4" />
                  </button>
                )}
              </div>

              {linhas.map(({ item, index }) => {
                const saldo = saldoLote(item.loteId)
                const noLimite = !!item.loteId && item.quantidade >= saldo
                return (
                  <div key={index} className="mt-3 space-y-2 rounded-lg bg-gray-50 p-2.5">
                    <div className="flex items-center gap-2">
                      <select
                        value={item.loteId ?? ''}
                        onChange={(e) => setLote(index, e.target.value)}
                        className={`min-w-0 flex-1 border rounded-lg px-2 py-1.5 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-green-500 ${
                          item.loteId ? 'border-gray-300' : 'border-amber-400'
                        }`}
                      >
                        <option value="">Selecione o lote</option>
                        {opcoesLote
                          .filter((l) => l.id === item.loteId || !usados.has(l.id))
                          .map((l) => (
                            <option key={l.id} value={l.id}>
                              {rotuloLote(l)} • {l.quantidadeDisponivel} cx
                            </option>
                          ))}
                      </select>
                      <button
                        onClick={() => mudarQuantidade(index, -1)}
                        className="w-8 h-8 shrink-0 cursor-pointer bg-red-100 text-red-600 rounded-lg flex items-center justify-center"
                      >
                        <Minus className="w-4 h-4" />
                      </button>
                      <input
                        type="number"
                        inputMode="numeric"
                        min={1}
                        value={item.quantidade || ''}
                        onChange={(e) => digitarQuantidade(index, e.target.value)}
                        onBlur={() => confirmarQuantidade(index)}
                        onFocus={(e) => e.target.select()}
                        aria-label="Quantidade de caixas"
                        className="w-14 h-8 shrink-0 rounded-lg border border-gray-300 bg-white text-center font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-green-500"
                      />
                      <button
                        onClick={() => mudarQuantidade(index, 1)}
                        disabled={noLimite}
                        className="w-8 h-8 shrink-0 cursor-pointer bg-green-100 text-green-700 rounded-lg flex items-center justify-center disabled:cursor-not-allowed disabled:opacity-40 disabled:bg-gray-100 disabled:text-gray-400"
                      >
                        <Plus className="w-4 h-4" />
                      </button>
                    </div>
                    {item.loteId && item.quantidade > saldo && (
                      <p className="text-xs text-red-600">
                        Saldo insuficiente: o lote tem {saldo} cx. Selecione outro lote ou divida.
                      </p>
                    )}
                    {noLimite && item.quantidade === saldo && temLoteLivre && (
                      <p className="text-xs text-gray-500">
                        Lote no limite. Para vender mais, use "Dividir em outro lote".
                      </p>
                    )}
                    <div className="flex items-center gap-2">
                      <span className="text-xs text-gray-500">
                        {revendedor ? 'Seu preço de venda (R$/cx):' : 'Preço (R$/cx):'}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        value={item.valorUnitario}
                        onChange={(e) =>
                          atualizar(index, { valorUnitario: Number(e.target.value) || 0 })
                        }
                        className="flex-1 border border-gray-300 rounded-lg px-3 py-1.5 text-sm text-right bg-white focus:outline-none focus:ring-2 focus:ring-green-500"
                      />
                      <span className="text-xs font-semibold text-green-700 min-w-18 text-right">
                        = {formatBRL(item.quantidade * item.valorUnitario)}
                      </span>
                    </div>
                    {(() => {
                      const sugerido = precoSugerido(item)
                      if (sugerido == null) return null
                      const abaixo = item.valorUnitario < sugerido
                      return (
                        <>
                          <p
                            className={`text-xs ${abaixo ? 'font-medium text-amber-700' : 'text-gray-500'}`}
                          >
                            Preço sugerido: {formatBRL(sugerido)}/cx
                            {abaixo && !revendedor ? ' • preço abaixo do sugerido' : ''}
                          </p>
                          {abaixo && revendedor && (
                            <p
                              role="alert"
                              className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-2 text-xs font-medium text-amber-800"
                            >
                              {AVISO_ABAIXO_SUGERIDO}
                            </p>
                          )}
                        </>
                      )
                    })()}
                  </div>
                )
              })}

              {linhas.length > 0 && temLoteLivre && (
                <button
                  type="button"
                  onClick={() => adicionarLinha(p)}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-green-700"
                >
                  <Plus className="w-3.5 h-3.5" /> Dividir em outro lote
                </button>
              )}
            </div>
          )
        })}
      </div>

      {(linhasSemLote || acimaDoSaldo) && (
        <div className="px-4 py-2 bg-amber-50 border-t border-amber-200 text-xs text-amber-800">
          {linhasSemLote
            ? 'Selecione o lote de cada produto para continuar.'
            : 'Há lote com saldo insuficiente. Ajuste a quantidade ou escolha outro lote.'}
        </div>
      )}

      {itens.length > 0 && (
        <div className="px-4 py-3 bg-green-50 border-t border-green-200">
          <p className="text-sm text-green-800">
            <span className="font-semibold">{itens.length} item(ns)</span> • Subtotal:{' '}
            <span className="font-bold">
              {formatBRL(itens.reduce((s, i) => s + i.quantidade * i.valorUnitario, 0))}
            </span>
          </p>
        </div>
      )}
    </div>
  )
}

// ── Etapa 3: frete, desconto, pagamento ─────────────────────────────────────
function EtapaExtras({
  dados,
  onChange,
}: {
  dados: DadosPedido
  onChange: (p: Partial<DadosPedido>) => void
}) {
  // Frete e desconto do revendedor são entre ele e o cliente dele: não entram no pedido
  const revendedor = useAuth().usuario?.papel === 'REVENDEDOR'
  const DESCONTO_REAIS_PRESETS = [10, 20, 30, 40, 50]
  const DESCONTO_PERCENTUAL_PRESETS = [10, 20, 30, 40, 50]
  const [editandoFrete, setEditandoFrete] = useState(false)
  const [freteInput, setFreteInput] = useState('')
  const [editandoDesconto, setEditandoDesconto] = useState(false)
  const [descontoInput, setDescontoInput] = useState('')

  useEffect(() => {
    if (editandoFrete) return
    setFreteInput(dados.valorFrete ? formatarNumeroBR(dados.valorFrete) : '')
  }, [dados.valorFrete, editandoFrete])

  useEffect(() => {
    if (editandoDesconto) return
    if (dados.usarPercentual) {
      setDescontoInput(
        dados.descontoPercentual ? formatarNumeroBR(dados.descontoPercentual, 1) : '',
      )
      return
    }
    setDescontoInput(dados.descontoValor ? formatarNumeroBR(dados.descontoValor) : '')
  }, [dados.usarPercentual, dados.descontoPercentual, dados.descontoValor, editandoDesconto])

  const descontoAtual = dados.usarPercentual ? dados.descontoPercentual : dados.descontoValor
  const presetsAtivos = dados.usarPercentual ? DESCONTO_PERCENTUAL_PRESETS : DESCONTO_REAIS_PRESETS
  const descontoEmPreset = presetsAtivos.some((valor) => Math.abs(valor - descontoAtual) < 0.0001)
  const mostrarCampoOutros = editandoDesconto || (!descontoEmPreset && descontoAtual > 0)

  function selecionarPresetDesconto(valor: number) {
    setEditandoDesconto(false)
    if (dados.usarPercentual) {
      onChange({ descontoPercentual: valor })
      return
    }
    onChange({ descontoValor: valor })
  }

  function abrirDescontoOutros() {
    setEditandoDesconto(true)
    if (dados.usarPercentual) {
      setDescontoInput(
        dados.descontoPercentual ? String(dados.descontoPercentual).replace('.', ',') : '',
      )
      return
    }
    setDescontoInput(dados.descontoValor ? String(dados.descontoValor).replace('.', ',') : '')
  }

  const hoje = hojeISO()
  const dataPedido = dados.dataPedido || hoje

  return (
    <div className="flex-1 overflow-y-auto px-4 pt-4 pb-6 space-y-5">
      {/* Data da venda: pode ser anterior quando o pedido é lançado no dia seguinte */}
      <section className="bg-white rounded-xl border border-gray-100 p-4 space-y-2">
        <h3 className="font-semibold text-gray-800 text-sm">Data do pedido</h3>
        <input
          type="date"
          value={dataPedido}
          max={hoje}
          onChange={(e) => onChange({ dataPedido: e.target.value === hoje ? '' : e.target.value })}
          className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-green-500"
        />
        {dataPedido < hoje && (
          <p className="text-xs text-amber-700">
            Venda de outro dia: entra nos relatórios e na meta desse dia.
          </p>
        )}
      </section>

      {!revendedor && (
        <>
          {/* Frete */}
          <section className="bg-white rounded-xl border border-gray-100 p-4 space-y-3">
            <h3 className="font-semibold text-gray-800 text-sm">Frete</h3>
            <div className="flex items-center gap-3">
              <label className="text-sm text-gray-600">Valor (R$)</label>
              <input
                type="text"
                inputMode="decimal"
                value={
                  editandoFrete
                    ? freteInput
                    : dados.valorFrete
                      ? formatarNumeroBR(dados.valorFrete)
                      : ''
                }
                onFocus={() => {
                  setEditandoFrete(true)
                  setFreteInput(dados.valorFrete ? String(dados.valorFrete).replace('.', ',') : '')
                }}
                onChange={(e) => setFreteInput(e.target.value)}
                onBlur={() => {
                  const valor = parseNumeroBR(freteInput)
                  onChange({ valorFrete: valor })
                  setFreteInput(valor ? formatarNumeroBR(valor) : '')
                  setEditandoFrete(false)
                }}
                placeholder="0,00"
                className="flex-1 border border-gray-300 rounded-xl px-3 py-2.5 text-base text-right focus:outline-none focus:ring-2 focus:ring-green-500"
              />
            </div>
            <label className="flex items-center gap-2 text-sm text-gray-600">
              <input
                type="checkbox"
                checked={dados.freteInclusoNoPreco}
                onChange={(e) => onChange({ freteInclusoNoPreco: e.target.checked })}
                className="accent-green-600 w-4 h-4"
              />
              Frete incluso no preço
            </label>
          </section>

          {/* Desconto */}
          <section className="bg-white rounded-xl border border-gray-100 p-4 space-y-3">
            <h3 className="font-semibold text-gray-800 text-sm">Desconto</h3>
            <div className="flex gap-2 text-sm">
              <button
                onClick={() => {
                  setEditandoDesconto(false)
                  onChange({ usarPercentual: false })
                }}
                className={`flex-1 cursor-pointer py-2 rounded-lg font-medium transition ${!dados.usarPercentual ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600'}`}
              >
                R$
              </button>
              <button
                onClick={() => {
                  setEditandoDesconto(false)
                  onChange({ usarPercentual: true })
                }}
                className={`flex-1 cursor-pointer py-2 rounded-lg font-medium transition ${dados.usarPercentual ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600'}`}
              >
                %
              </button>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(dados.usarPercentual ? DESCONTO_PERCENTUAL_PRESETS : DESCONTO_REAIS_PRESETS).map(
                (valor) => {
                  const ativo = Math.abs(valor - descontoAtual) < 0.0001 && !editandoDesconto
                  return (
                    <button
                      key={valor}
                      type="button"
                      onClick={() => selecionarPresetDesconto(valor)}
                      className={`cursor-pointer rounded-xl px-3 py-2 text-sm font-medium transition ${ativo ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-700 hover:bg-gray-200'}`}
                    >
                      {dados.usarPercentual ? `${valor}%` : `R$ ${formatarNumeroBR(valor)}`}
                    </button>
                  )
                },
              )}
            </div>
            <button
              type="button"
              onClick={abrirDescontoOutros}
              className={`w-full cursor-pointer rounded-xl border px-3 py-2 text-sm font-medium transition ${mostrarCampoOutros ? 'border-green-500 bg-green-50 text-green-700' : 'border-gray-300 bg-white text-gray-700 hover:bg-gray-50'}`}
            >
              Outros
            </button>
            {mostrarCampoOutros &&
              (dados.usarPercentual ? (
                <input
                  type="text"
                  inputMode="decimal"
                  value={
                    editandoDesconto
                      ? descontoInput
                      : dados.descontoPercentual
                        ? formatarNumeroBR(dados.descontoPercentual, 1)
                        : ''
                  }
                  onFocus={() => {
                    setEditandoDesconto(true)
                    setDescontoInput(
                      dados.descontoPercentual
                        ? String(dados.descontoPercentual).replace('.', ',')
                        : '',
                    )
                  }}
                  onChange={(e) => setDescontoInput(e.target.value)}
                  onBlur={() => {
                    const valor = parseNumeroBR(descontoInput)
                    onChange({ descontoPercentual: valor })
                    setDescontoInput(valor ? formatarNumeroBR(valor, 1) : '')
                    setEditandoDesconto(false)
                  }}
                  placeholder="Ex.: 12,5"
                  className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-base text-right focus:outline-none focus:ring-2 focus:ring-green-500"
                />
              ) : (
                <input
                  type="text"
                  inputMode="decimal"
                  value={
                    editandoDesconto
                      ? descontoInput
                      : dados.descontoValor
                        ? formatarNumeroBR(dados.descontoValor)
                        : ''
                  }
                  onFocus={() => {
                    setEditandoDesconto(true)
                    setDescontoInput(
                      dados.descontoValor ? String(dados.descontoValor).replace('.', ',') : '',
                    )
                  }}
                  onChange={(e) => setDescontoInput(e.target.value)}
                  onBlur={() => {
                    const valor = parseNumeroBR(descontoInput)
                    onChange({ descontoValor: valor })
                    setDescontoInput(valor ? formatarNumeroBR(valor) : '')
                    setEditandoDesconto(false)
                  }}
                  placeholder="0,00"
                  className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-base text-right focus:outline-none focus:ring-2 focus:ring-green-500"
                />
              ))}
          </section>
        </>
      )}

      {/* Pagamento */}
      <section className="bg-white rounded-xl border border-gray-100 p-4 space-y-3">
        <h3 className="font-semibold text-gray-800 text-sm">
          {revendedor ? 'Como você vai pagar a Flórida' : 'Forma de Pagamento'}
        </h3>
        <div className="grid grid-cols-2 gap-2">
          {FORMAS_PAGAMENTO.map((f) => (
            <button
              key={f}
              onClick={() => onChange({ formaPagamento: f })}
              className={`cursor-pointer py-2.5 rounded-xl text-sm font-medium transition ${dados.formaPagamento === f ? 'bg-green-600 text-white' : 'bg-gray-100 text-gray-600'}`}
            >
              {FORMA_PAGAMENTO_LABEL[f]}
            </button>
          ))}
        </div>
        {dados.formaPagamento === 'FATURADO' && (
          <div className="space-y-2">
            <label className="text-xs text-gray-500">Vencimento</label>
            <input
              type="date"
              value={dados.dataVencimento}
              onChange={(e) => onChange({ dataVencimento: e.target.value })}
              className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-green-500"
            />
            <input
              placeholder="Condição negociada (ex: 30 dias)"
              value={dados.condicaoNegociada}
              maxLength={LIMITE_CONDICAO_NEGOCIADA}
              onChange={(e) =>
                onChange({
                  condicaoNegociada: limitarTexto(e.target.value, LIMITE_CONDICAO_NEGOCIADA),
                })
              }
              className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-green-500"
            />
          </div>
        )}
      </section>

      {/* NF + Observações */}
      <section className="bg-white rounded-xl border border-gray-100 p-4 space-y-3">
        <label className="flex items-center gap-3 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={dados.necessitaNF}
            onChange={(e) => onChange({ necessitaNF: e.target.checked })}
            className="accent-green-600 w-5 h-5"
          />
          <span>Necessita Nota Fiscal</span>
        </label>
        <label className="flex items-center gap-3 text-sm text-gray-700">
          <input
            type="checkbox"
            checked={dados.necessitaRecibo}
            onChange={(e) => onChange({ necessitaRecibo: e.target.checked })}
            className="accent-green-600 w-5 h-5"
          />
          <span>Necessita Recibo de Venda</span>
        </label>
        <div>
          <label className="text-xs text-gray-500 mb-1 block">Observações</label>
          <textarea
            rows={3}
            value={dados.observacoes}
            maxLength={LIMITE_OBSERVACOES_PEDIDO}
            onChange={(e) =>
              onChange({ observacoes: limitarTexto(e.target.value, LIMITE_OBSERVACOES_PEDIDO) })
            }
            placeholder="Horário de entrega, instruções especiais..."
            className="w-full border border-gray-300 rounded-xl px-3 py-2.5 text-base focus:outline-none focus:ring-2 focus:ring-green-500 resize-none"
          />
          <p className="mt-1 text-right text-xs text-gray-400">
            {dados.observacoes.length}/{LIMITE_OBSERVACOES_PEDIDO}
          </p>
        </div>
      </section>
    </div>
  )
}

// ── Etapa 4: confirmação ────────────────────────────────────────────────────
function EtapaConfirmar({ dados }: { dados: DadosPedido }) {
  const { subtotal, desconto, total } = calcularTotais(dados)
  const revendedor = useAuth().usuario?.papel === 'REVENDEDOR'
  // Mesmas listas da etapa de produtos (já em cache)
  const { data: produtos = [] } = useQuery({
    queryKey: ['produtos'],
    queryFn: () => api.get('/produtos').then((r) => garantirLista(r.data)),
    enabled: revendedor,
  })
  const { data: lotes = [] } = useQuery<LoteDisponivel[]>({
    queryKey: ['lotes-disponiveis'],
    queryFn: () => api.get('/estoque/lotes/disponiveis').then((r) => garantirLista(r.data)),
    enabled: revendedor,
  })
  const precisaAutorizacao =
    revendedor && revendaAbaixoDoSugerido(dados.itens, lotes, produtos as any[])

  return (
    <div className="flex-1 overflow-y-auto px-4 pt-4 pb-6 space-y-4">
      {precisaAutorizacao && (
        <p
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2.5 text-sm font-medium text-amber-800"
        >
          {AVISO_ABAIXO_SUGERIDO} O pedido ficará como <strong>Aguardando autorização</strong> até
          ser aprovado.
        </p>
      )}
      <div className="bg-white rounded-xl border border-gray-100 p-4 space-y-2 text-sm">
        <div className="flex items-start justify-between gap-4">
          <span className="text-gray-500 shrink-0">Cliente</span>
          <span className="max-w-[68%] break-all text-right font-semibold">
            {dados.clienteNome}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-500">Data do pedido</span>
          <span>{formatDate(`${dados.dataPedido || hojeISO()}T12:00:00`)}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-500">Pagamento</span>
          <span>{FORMA_PAGAMENTO_LABEL[dados.formaPagamento] ?? dados.formaPagamento}</span>
        </div>
        {dados.dataVencimento && (
          <div className="flex justify-between">
            <span className="text-gray-500">Vencimento</span>
            <span>{dados.dataVencimento}</span>
          </div>
        )}
        <div className="flex justify-between">
          <span className="text-gray-500">Nota Fiscal</span>
          <span>{dados.necessitaNF ? '✅ Sim' : 'Não'}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-gray-500">Recibo de venda</span>
          <span>{dados.necessitaRecibo ? '✅ Sim' : 'Não'}</span>
        </div>
        {dados.observacoes && (
          <div className="flex items-start justify-between gap-4">
            <span className="text-gray-500 shrink-0">Obs</span>
            <span className="max-w-[68%] break-all whitespace-pre-wrap text-right text-gray-700">
              {dados.observacoes}
            </span>
          </div>
        )}
      </div>

      <div className="bg-white rounded-xl border border-gray-100 overflow-hidden">
        <div className="px-4 py-3 bg-gray-50 border-b border-gray-100">
          <p className="text-xs font-semibold text-gray-500">PRODUTOS</p>
        </div>
        {dados.itens.map((i, idx) => (
          <div
            key={`${i.produtoId}-${i.loteId ?? idx}`}
            className="px-4 py-3 border-b border-gray-50 text-sm"
          >
            <div className="flex justify-between">
              <span className="text-gray-800 font-medium">{i.nome}</span>
              <span className="font-semibold">{formatBRL(i.quantidade * i.valorUnitario)}</span>
            </div>
            <p className="text-xs text-gray-400">
              {i.quantidade} cx × {formatBRL(i.valorUnitario)}
              {i.loteLabel ? ` • ${i.loteLabel}` : ''}
            </p>
          </div>
        ))}
        <div className="px-4 pt-3 pb-4 space-y-1.5 text-sm">
          <div className="flex justify-between text-gray-500">
            <span>Subtotal</span>
            <span>{formatBRL(subtotal)}</span>
          </div>
          {dados.valorFrete > 0 && (
            <div className="flex justify-between text-gray-500">
              <span>Frete</span>
              <span>+{formatBRL(dados.valorFrete)}</span>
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
            <span className="text-green-700">{formatBRL(total)}</span>
          </div>
        </div>
      </div>
    </div>
  )
}

// ── Componente principal ────────────────────────────────────────────────────
export function NovoPedidoPage() {
  const navigate = useNavigate()
  const qc = useQueryClient()
  const [etapa, setEtapa] = useState<Etapa>('cliente')
  const [dados, setDados] = useState<DadosPedido>(() => ({
    ...VAZIO,
    ...carregarRascunho<DadosPedido>(),
  }))
  const [novoCliente, setNovoCliente] = useState(false)
  const [formCliente, setFormCliente] = useState<NovoClienteForm>({
    razaoSocialOuNome: '',
    cnpjCpf: '',
    telefone: '',
    endereco: {
      cep: '',
      logradouro: '',
      numero: '',
      complemento: '',
      bairro: '',
      estadoId: '',
      cidadeId: '',
      pontoReferencia: '',
    },
  })
  // Dias e horários de funcionamento: o motorista vê se o cliente está aberto na entrega
  const [horarioCliente, setHorarioCliente] = useState<PeriodoFuncionamento[]>([])
  const [clienteTentouSalvar, setClienteTentouSalvar] = useState(false)
  const [clienteErroApi, setClienteErroApi] = useState('')
  const [isBuscandoCep, setIsBuscandoCep] = useState(false)
  const [isAvancandoEtapa, setIsAvancandoEtapa] = useState(false)
  const [feedback, setFeedback] = useState<{
    aberto: boolean
    titulo: string
    mensagem: string
  }>({ aberto: false, titulo: '', mensagem: '' })
  const errosCliente = validarNovoCliente(formCliente)

  const [sairAoFecharAviso, setSairAoFecharAviso] = useState(false)

  function abrirFeedback(titulo: string, mensagem: string) {
    setFeedback({ aberto: true, titulo, mensagem })
  }

  function fecharFeedback() {
    setFeedback((s) => ({ ...s, aberto: false }))
    if (sairAoFecharAviso) navigate('/')
  }

  const { data: estados = [] } = useQuery({
    queryKey: ['localidades-estados'],
    queryFn: () => api.get('/localidades/estados').then((r) => garantirLista(r.data)),
    enabled: novoCliente,
  })

  const { data: cidades = [] } = useQuery({
    queryKey: ['localidades-cidades', formCliente.endereco.estadoId],
    queryFn: () =>
      api
        .get(`/localidades/estados/${formCliente.endereco.estadoId}/cidades`)
        .then((r) => garantirLista(r.data)),
    enabled: !!formCliente.endereco.estadoId && novoCliente,
  })

  const patch = useCallback((partial: Partial<DadosPedido>) => {
    setDados((d) => {
      const next = { ...d, ...partial }
      salvarRascunho(next)
      return next
    })
  }, [])

  const criarCliente = useMutation({
    mutationFn: (d: any) => api.post('/clientes', d).then((r) => r.data),
    onSuccess: (c) => {
      patch({ clienteId: c.id, clienteNome: c.razaoSocialOuNome })
      setNovoCliente(false)
      setEtapa('produtos')
      setFormCliente({
        razaoSocialOuNome: '',
        cnpjCpf: '',
        telefone: '',
        endereco: {
          cep: '',
          logradouro: '',
          numero: '',
          complemento: '',
          bairro: '',
          estadoId: '',
          cidadeId: '',
          pontoReferencia: '',
        },
      })
      setHorarioCliente([])
      setClienteTentouSalvar(false)
      setClienteErroApi('')
    },
    onError: (erro: any) => {
      const mensagem = erro?.response?.data?.message
      const texto = Array.isArray(mensagem)
        ? mensagem.join(' ')
        : (mensagem ?? 'Não foi possível cadastrar o cliente.')
      setClienteErroApi(texto)
      abrirFeedback('Falha ao cadastrar cliente', texto)
    },
  })

  const enviarPedido = useMutation({
    mutationFn: () =>
      api.post('/pedidos', {
        clienteId: dados.clienteId,
        data: dados.dataPedido || undefined,
        itens: dados.itens.map((i) => ({
          produtoId: i.produtoId,
          quantidade: i.quantidade,
          valorUnitario: i.valorUnitario,
          loteId: i.loteId || undefined,
        })),
        valorFrete: dados.valorFrete,
        freteInclusoNoPreco: dados.freteInclusoNoPreco,
        descontoValor: dados.usarPercentual ? 0 : dados.descontoValor,
        descontoPercentual: dados.usarPercentual ? dados.descontoPercentual : undefined,
        formaPagamento: dados.formaPagamento,
        dataVencimento: dados.dataVencimento || undefined,
        condicaoNegociada: dados.condicaoNegociada || undefined,
        necessitaNF: dados.necessitaNF,
        necessitaRecibo: dados.necessitaRecibo,
        observacoes: dados.observacoes || undefined,
      }),
    onSuccess: (r) => {
      limparRascunho()
      // As caixas saem do lote no lançamento: saldo atualizado para o próximo pedido
      qc.invalidateQueries({ queryKey: ['lotes-disponiveis'] })
      qc.invalidateQueries({ queryKey: ['produtos'] })
      if (!r.data?.aguardandoAutorizacaoPreco) return navigate('/')
      // Abaixo do preço sugerido: avisa antes de voltar (fecha o aviso -> início)
      setSairAoFecharAviso(true)
      abrirFeedback(
        'Pedido aguardando autorização',
        `${AVISO_ABAIXO_SUGERIDO} O pedido ficará como "Aguardando autorização" até ser aprovado.`,
      )
    },
    onError: (erro: any) => {
      const mensagem = erro?.response?.data?.message
      const texto = Array.isArray(mensagem)
        ? mensagem.join(' ')
        : (mensagem ?? 'Não foi possível enviar o pedido.')
      abrirFeedback('Falha ao enviar pedido', texto)
    },
  })

  const ETAPAS: Etapa[] = ['cliente', 'produtos', 'extras', 'confirmar']
  const ETAPA_LABEL: Record<Etapa, string> = {
    cliente: 'Cliente',
    produtos: 'Produtos',
    extras: 'Detalhes',
    confirmar: 'Confirmar',
  }
  const idx = ETAPAS.indexOf(etapa)

  function podeAvancar() {
    if (etapa === 'cliente') return !!dados.clienteId
    // Cada produto precisa do lote escolhido para a baixa sair do lote certo
    if (etapa === 'produtos') return dados.itens.length > 0 && dados.itens.every((i) => i.loteId)
    return true
  }

  async function buscarCep() {
    if (isBuscandoCep) return

    const cep = somenteDigitos(formCliente.endereco.cep)
    if (cep.length !== 8) {
      setClienteErroApi('Informe um CEP válido com 8 dígitos.')
      abrirFeedback('CEP inválido', 'Informe um CEP válido com 8 dígitos para continuar.')
      return
    }

    try {
      setIsBuscandoCep(true)
      const resposta = await fetch(`https://viacep.com.br/ws/${cep}/json/`)
      const data = await resposta.json()

      if (data.erro) {
        throw new Error('CEP não encontrado')
      }

      const estado = (estados as any[]).find((item: any) => item.sigla === data.uf)
      const cidadeNome = String(data.localidade ?? '').trim()
      const proximoEstadoId = estado?.id ?? formCliente.endereco.estadoId

      let proximoCidadeId = formCliente.endereco.cidadeId

      if (proximoEstadoId && cidadeNome) {
        const cidadesEstado = await api.get(`/localidades/estados/${proximoEstadoId}/cidades`)
        const listaCidades = garantirLista<any>(cidadesEstado.data)
        const cidadeEncontrada = listaCidades.find((cidade: any) => {
          return normalizarTextoBusca(cidade.nome) === normalizarTextoBusca(cidadeNome)
        })

        proximoCidadeId = cidadeEncontrada?.id ?? ''
      }

      setFormCliente((f) => ({
        ...f,
        endereco: {
          ...f.endereco,
          cep: formatarCep(cep),
          logradouro: data.logradouro ?? '',
          bairro: data.bairro ?? '',
          complemento: data.complemento ?? '',
          estadoId: proximoEstadoId,
          cidadeId: proximoCidadeId,
          pontoReferencia: f.endereco.pontoReferencia,
        },
      }))

      setClienteErroApi('')
    } catch {
      setClienteErroApi('Não foi possível buscar o CEP informado.')
      abrirFeedback('Falha na busca de CEP', 'Não foi possível buscar o CEP informado.')
    } finally {
      setIsBuscandoCep(false)
    }
  }

  function abrirNovoCliente() {
    setNovoCliente(true)
    setFormCliente({
      razaoSocialOuNome: '',
      cnpjCpf: '',
      telefone: '',
      endereco: {
        cep: '',
        logradouro: '',
        numero: '',
        complemento: '',
        bairro: '',
        estadoId: '',
        cidadeId: '',
        pontoReferencia: '',
      },
    })
    setHorarioCliente([])
    setClienteTentouSalvar(false)
    setClienteErroApi('')
  }

  function cancelarNovoCliente() {
    setNovoCliente(false)
    setFormCliente({
      razaoSocialOuNome: '',
      cnpjCpf: '',
      telefone: '',
      endereco: {
        cep: '',
        logradouro: '',
        numero: '',
        complemento: '',
        bairro: '',
        estadoId: '',
        cidadeId: '',
        pontoReferencia: '',
      },
    })
    setHorarioCliente([])
    setClienteTentouSalvar(false)
    setClienteErroApi('')
  }

  function salvarNovoCliente() {
    if (criarCliente.isPending) return

    setClienteTentouSalvar(true)
    const erros = validarNovoCliente(formCliente)
    if (Object.keys(erros).length > 0) {
      if (erros.endereco) {
        abrirFeedback('Endereço obrigatório', erros.endereco)
      }
      return
    }

    const endereco = formCliente.endereco
    const enderecoPayload = {
      cep: endereco.cep.trim(),
      logradouro: endereco.logradouro.trim(),
      numero: endereco.numero.trim(),
      complemento: endereco.complemento.trim(),
      bairro: endereco.bairro.trim(),
      cidadeId: endereco.cidadeId,
      pontoReferencia: endereco.pontoReferencia.trim(),
      principal: true,
    }

    const dadosCliente: any = {
      razaoSocialOuNome: limitarTexto(formCliente.razaoSocialOuNome.trim(), LIMITE_NOME_CLIENTE),
      cnpjCpf: formCliente.cnpjCpf.trim() || undefined,
      telefone: formCliente.telefone.trim(),
      endereco: enderecoPayload,
      horarioFuncionamento: horarioCliente,
    }

    criarCliente.mutate(dadosCliente)
  }

  function avancarEtapa() {
    if (isAvancandoEtapa || !podeAvancar() || etapa === 'confirmar') return
    setIsAvancandoEtapa(true)
    setEtapa(ETAPAS[idx + 1])
    window.setTimeout(() => setIsAvancandoEtapa(false), 350)
  }

  return (
    <div className="min-h-screen bg-gray-50 flex flex-col max-w-lg mx-auto">
      {/* Navbar */}
      <div className="bg-green-600 px-4 pt-10 pb-4">
        <div className="flex items-center gap-3 mb-4">
          <button
            onClick={() => (idx > 0 ? setEtapa(ETAPAS[idx - 1]) : navigate('/'))}
            className="w-8 h-8 cursor-pointer bg-green-500 rounded-full flex items-center justify-center text-white"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-white font-bold">Novo Pedido</h1>
        </div>
        {/* Progress */}
        <div className="flex gap-1">
          {ETAPAS.map((e, i) => (
            <div key={e} className="flex-1">
              <div
                className={`h-1 rounded-full transition-colors ${i <= idx ? 'bg-white' : 'bg-green-500'}`}
              />
              <p
                className={`text-xs mt-1 text-center ${i === idx ? 'text-white font-semibold' : 'text-green-300'}`}
              >
                {ETAPA_LABEL[e]}
              </p>
            </div>
          ))}
        </div>
      </div>

      {/* Conteúdo da etapa */}
      <div className="flex-1 flex flex-col overflow-hidden">
        {etapa === 'cliente' && !novoCliente && (
          <EtapaCliente
            dados={dados}
            onSelecionar={(id, nome) => {
              patch({ clienteId: id, clienteNome: nome })
              setEtapa('produtos')
            }}
            onNovo={abrirNovoCliente}
          />
        )}

        {etapa === 'cliente' && novoCliente && (
          <div className="p-4 space-y-3">
            <h2 className="font-semibold text-gray-800">Novo Cliente</h2>
            <div>
              <input
                placeholder="Nome / Razão Social *"
                value={formCliente.razaoSocialOuNome}
                maxLength={LIMITE_NOME_CLIENTE}
                onChange={(e) => {
                  setClienteErroApi('')
                  setFormCliente((f) => ({
                    ...f,
                    razaoSocialOuNome: limitarTexto(e.target.value, LIMITE_NOME_CLIENTE),
                  }))
                }}
                className={`w-full border rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-green-500 ${clienteTentouSalvar && errosCliente.razaoSocialOuNome ? 'border-red-400' : 'border-gray-300'}`}
              />
              <p className="mt-1 text-right text-xs text-gray-400">
                {formCliente.razaoSocialOuNome.length}/{LIMITE_NOME_CLIENTE}
              </p>
              {clienteTentouSalvar && errosCliente.razaoSocialOuNome && (
                <p className="mt-1 text-xs text-red-600">{errosCliente.razaoSocialOuNome}</p>
              )}
            </div>
            <div>
              <input
                placeholder="CNPJ / CPF (opcional)"
                value={formCliente.cnpjCpf}
                onChange={(e) => {
                  setClienteErroApi('')
                  setFormCliente((f) => ({ ...f, cnpjCpf: formatarCpfCnpj(e.target.value) }))
                }}
                inputMode="numeric"
                maxLength={18}
                className={`w-full border rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-green-500 ${clienteTentouSalvar && errosCliente.cnpjCpf ? 'border-red-400' : 'border-gray-300'}`}
              />
              {clienteTentouSalvar && errosCliente.cnpjCpf && (
                <p className="mt-1 text-xs text-red-600">{errosCliente.cnpjCpf}</p>
              )}
            </div>
            <div>
              <input
                placeholder="Telefone *"
                value={formCliente.telefone}
                onChange={(e) => {
                  setClienteErroApi('')
                  setFormCliente((f) => ({ ...f, telefone: formatarTelefone(e.target.value) }))
                }}
                inputMode="numeric"
                maxLength={16}
                className={`w-full border rounded-xl px-4 py-3 text-base focus:outline-none focus:ring-2 focus:ring-green-500 ${clienteTentouSalvar && errosCliente.telefone ? 'border-red-400' : 'border-gray-300'}`}
              />
              {clienteTentouSalvar && errosCliente.telefone && (
                <p className="mt-1 text-xs text-red-600">{errosCliente.telefone}</p>
              )}
            </div>

            <div className="rounded-xl border border-gray-200 bg-gray-50 p-3 space-y-3">
              <div className="flex gap-2">
                <input
                  placeholder="CEP *"
                  value={formCliente.endereco.cep}
                  onChange={(e) => {
                    setClienteErroApi('')
                    setFormCliente((f) => ({
                      ...f,
                      endereco: { ...f.endereco, cep: formatarCep(e.target.value) },
                    }))
                  }}
                  inputMode="numeric"
                  maxLength={9}
                  required
                  className="flex-1 border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                />
                <button
                  type="button"
                  onClick={buscarCep}
                  disabled={isBuscandoCep}
                  className="rounded-xl cursor-pointer bg-green-600 px-3 py-2.5 text-sm font-medium text-white transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isBuscandoCep ? 'Buscando...' : 'Buscar CEP'}
                </button>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <input
                  placeholder="Logradouro *"
                  value={formCliente.endereco.logradouro}
                  maxLength={200}
                  onChange={(e) =>
                    setFormCliente((f) => ({
                      ...f,
                      endereco: { ...f.endereco, logradouro: e.target.value },
                    }))
                  }
                  required
                  className="border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 sm:col-span-2"
                />
                <input
                  placeholder="Número *"
                  value={formCliente.endereco.numero}
                  maxLength={20}
                  onChange={(e) =>
                    setFormCliente((f) => ({
                      ...f,
                      endereco: { ...f.endereco, numero: e.target.value },
                    }))
                  }
                  required
                  className="border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                />
                <input
                  placeholder="Complemento *"
                  value={formCliente.endereco.complemento}
                  maxLength={80}
                  onChange={(e) =>
                    setFormCliente((f) => ({
                      ...f,
                      endereco: { ...f.endereco, complemento: e.target.value },
                    }))
                  }
                  required
                  className="border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                />
                <input
                  placeholder="Bairro *"
                  value={formCliente.endereco.bairro}
                  maxLength={80}
                  onChange={(e) =>
                    setFormCliente((f) => ({
                      ...f,
                      endereco: { ...f.endereco, bairro: e.target.value },
                    }))
                  }
                  required
                  className="border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                />
                <select
                  value={formCliente.endereco.estadoId}
                  onChange={(e) =>
                    setFormCliente((f) => ({
                      ...f,
                      endereco: { ...f.endereco, estadoId: e.target.value, cidadeId: '' },
                    }))
                  }
                  required
                  className="border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500"
                >
                  <option value="">Estado</option>
                  {estados.map((estado: any) => (
                    <option key={estado.id} value={estado.id}>
                      {estado.sigla} - {estado.nome}
                    </option>
                  ))}
                </select>
                <select
                  value={formCliente.endereco.cidadeId}
                  onChange={(e) =>
                    setFormCliente((f) => ({
                      ...f,
                      endereco: { ...f.endereco, cidadeId: e.target.value },
                    }))
                  }
                  disabled={!formCliente.endereco.estadoId}
                  required
                  className="border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 disabled:bg-gray-100 disabled:text-gray-400"
                >
                  <option value="">Cidade</option>
                  {cidades.map((cidade: any) => (
                    <option key={cidade.id} value={cidade.id}>
                      {cidade.nome}
                    </option>
                  ))}
                </select>
                <input
                  placeholder="Ponto de referência *"
                  value={formCliente.endereco.pontoReferencia}
                  maxLength={120}
                  onChange={(e) =>
                    setFormCliente((f) => ({
                      ...f,
                      endereco: { ...f.endereco, pontoReferencia: e.target.value },
                    }))
                  }
                  required
                  className="border border-gray-300 rounded-xl px-3 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-green-500 sm:col-span-2"
                />
              </div>
            </div>

            <div className="rounded-xl border border-gray-200 p-3">
              <HorarioFuncionamentoCampos value={horarioCliente} onChange={setHorarioCliente} />
            </div>

            {clienteErroApi && (
              <p className="rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                {clienteErroApi}
              </p>
            )}
            <p className="text-xs leading-relaxed text-gray-500">
              Nome com até {LIMITE_NOME_CLIENTE} caracteres. CPF/CNPJ é opcional, mas precisa ser
              válido se informado. Telefone é obrigatório. Todos os campos de endereço também são
              obrigatórios.
            </p>
            <div className="flex gap-2">
              <button
                onClick={cancelarNovoCliente}
                className="flex-1 cursor-pointer py-3 bg-gray-100 text-gray-700 rounded-xl font-medium transition hover:bg-gray-200"
              >
                Cancelar
              </button>
              <button
                onClick={salvarNovoCliente}
                disabled={criarCliente.isPending}
                className="flex-1 cursor-pointer py-3 bg-green-600 text-white rounded-xl font-medium transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {criarCliente.isPending ? 'Salvando...' : 'Cadastrar'}
              </button>
            </div>
          </div>
        )}

        {etapa === 'produtos' && (
          <EtapaProdutos itens={dados.itens} onChange={(itens) => patch({ itens })} />
        )}
        {etapa === 'extras' && <EtapaExtras dados={dados} onChange={patch} />}
        {etapa === 'confirmar' && <EtapaConfirmar dados={dados} />}
      </div>

      {/* Botão de avanço */}
      <div className="px-4 py-4 bg-white border-t border-gray-100">
        {etapa !== 'confirmar' ? (
          <button
            onClick={avancarEtapa}
            disabled={!podeAvancar() || isAvancandoEtapa}
            className="w-full cursor-pointer py-4 bg-green-600 text-white font-bold rounded-2xl flex items-center justify-center gap-2 transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40 active:scale-95"
          >
            Continuar <ChevronRight className="w-5 h-5" />
          </button>
        ) : (
          <button
            onClick={() => enviarPedido.mutate()}
            disabled={enviarPedido.isPending}
            className="w-full cursor-pointer py-4 bg-green-600 text-white font-bold rounded-2xl flex items-center justify-center gap-2 transition hover:bg-green-700 disabled:cursor-not-allowed disabled:opacity-40 active:scale-95"
          >
            {enviarPedido.isPending ? (
              'Enviando...'
            ) : (
              <>
                <Check className="w-5 h-5" /> Enviar Pedido
              </>
            )}
          </button>
        )}
      </div>

      {feedback.aberto && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <div className="flex items-center gap-2">
                <span className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-100 text-amber-700">
                  <AlertTriangle className="h-4 w-4" />
                </span>
                <h3 className="text-sm font-semibold text-gray-900">{feedback.titulo}</h3>
              </div>
              <button
                type="button"
                onClick={fecharFeedback}
                className="cursor-pointer rounded-lg p-1.5 text-gray-400 transition hover:bg-gray-100 hover:text-gray-600"
                aria-label="Fechar aviso"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <p className="text-sm leading-relaxed text-gray-600">{feedback.mensagem}</p>

            <div className="mt-4 flex justify-end">
              <button
                type="button"
                onClick={fecharFeedback}
                className="cursor-pointer rounded-xl bg-green-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-green-700"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
