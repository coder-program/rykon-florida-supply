import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { api } from '../lib/api'
import { cn, diaISO, formatDate, hojeISO } from '../lib/utils'
import { PageHeader } from '../components/ui/PageHeader'
import { TableScroll } from '../components/ui/TableScroll'
import { Input } from '../components/ui/Input'
import { useAuth } from '../contexts/useAuth'
import { soConsultaContatos } from '../lib/permissoes'

type ClienteMes = {
  id: string
  razaoSocialOuNome: string
  nomeFantasia: string | null
  ultimoContato: string | null
}
type ContatoMes = { id: string; clienteId: string; data: string; tipo: string }
type RespostaMes = { mes: string; clientes: ClienteMes[]; contatos: ContatoMes[] }

const SIGLA: Record<string, string> = { LIGACAO: 'L', WHATSAPP: 'W', VISITA: 'V', OUTRO: 'O' }
const COR_SIGLA: Record<string, string> = {
  LIGACAO: 'bg-sky-600 text-white',
  WHATSAPP: 'bg-green-600 text-white',
}

/** Dias entre o último contato e hoje; null = nunca teve contato */
export function diasSemContato(ultimo: string | null, hoje = hojeISO()) {
  if (!ultimo) return null
  return Math.round((Date.parse(hoje) - Date.parse(diaISO(ultimo))) / 86_400_000)
}

/** Faixa de alerta: 7, 15 ou 30 dias (nunca contatado conta como 30) */
export function faixaSemContato(dias: number | null) {
  if (dias === null || dias >= 30) return 30
  if (dias >= 15) return 15
  if (dias >= 7) return 7
  return 0
}

const COR_FAIXA: Record<number, string> = {
  0: 'bg-emerald-100 text-emerald-700',
  7: 'bg-amber-100 text-amber-800',
  15: 'bg-orange-100 text-orange-800',
  30: 'bg-red-100 text-red-700',
}

function mudarMes(mes: string, delta: number) {
  const [a, m] = mes.split('-').map(Number)
  const d = new Date(a, m - 1 + delta, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

type Filtro = 'todos' | 'contatados' | 'sem-contato-mes' | 7 | 15 | 30

// Gestão de contato com clientes: calendário do mês por cliente, marcando ligação/WhatsApp
export function ContatosPage() {
  const qc = useQueryClient()
  const { usuario } = useAuth()
  const somenteConsulta = soConsultaContatos(usuario?.papel)
  const hoje = hojeISO()
  const [mes, setMes] = useState(hoje.slice(0, 7))
  const [tipo, setTipo] = useState<'LIGACAO' | 'WHATSAPP'>('WHATSAPP')
  const [filtro, setFiltro] = useState<Filtro>('todos')
  const [busca, setBusca] = useState('')

  const { data, isLoading } = useQuery<RespostaMes>({
    queryKey: ['contatos-mes', mes],
    queryFn: () => api.get('/clientes/contatos/mes', { params: { mes } }).then((r) => r.data),
  })

  const atualizar = () => {
    qc.invalidateQueries({ queryKey: ['contatos-mes'] })
    qc.invalidateQueries({ queryKey: ['contatos-ultimos'] })
  }
  const marcar = useMutation({
    mutationFn: (v: { clienteId: string; dia: string }) =>
      api.post(`/clientes/${v.clienteId}/contatos`, { tipo, data: v.dia }),
    onSuccess: atualizar,
  })
  const desmarcar = useMutation({
    mutationFn: (id: string) => api.delete(`/clientes/contatos/${id}`),
    onSuccess: atualizar,
  })
  const erro =
    (marcar.error as any)?.response?.data?.message ??
    (desmarcar.error as any)?.response?.data?.message

  const [ano, mesNum] = mes.split('-').map(Number)
  const dias = Array.from(
    { length: new Date(ano, mesNum, 0).getDate() },
    (_, i) => `${mes}-${String(i + 1).padStart(2, '0')}`,
  )

  const linhas = useMemo(() => {
    const porClienteDia = new Map<string, ContatoMes[]>()
    for (const c of data?.contatos ?? []) {
      const chave = `${c.clienteId}|${diaISO(c.data)}`
      porClienteDia.set(chave, [...(porClienteDia.get(chave) ?? []), c])
    }
    return (data?.clientes ?? []).map((cliente) => {
      const semContato = diasSemContato(cliente.ultimoContato, hoje)
      const contatosMes = (data?.contatos ?? []).filter((c) => c.clienteId === cliente.id)
      return {
        cliente,
        semContato,
        faixa: faixaSemContato(semContato),
        contatadoNoMes: contatosMes.length > 0,
        doDia: (dia: string) => porClienteDia.get(`${cliente.id}|${dia}`) ?? [],
      }
    })
  }, [data, hoje])

  const contatados = linhas.filter((l) => l.contatadoNoMes).length
  const indicadores: { filtro: Filtro; rotulo: string; valor: number; cor: string }[] = [
    { filtro: 'todos', rotulo: 'Clientes', valor: linhas.length, cor: 'text-gray-900' },
    {
      filtro: 'contatados',
      rotulo: 'Contatados no mês',
      valor: contatados,
      cor: 'text-emerald-700',
    },
    {
      filtro: 'sem-contato-mes',
      rotulo: 'Sem contato no mês',
      valor: linhas.length - contatados,
      cor: 'text-gray-700',
    },
    {
      filtro: 7,
      rotulo: '7 a 14 dias sem contato',
      valor: linhas.filter((l) => l.faixa === 7).length,
      cor: 'text-amber-700',
    },
    {
      filtro: 15,
      rotulo: '15 a 29 dias sem contato',
      valor: linhas.filter((l) => l.faixa === 15).length,
      cor: 'text-orange-700',
    },
    {
      filtro: 30,
      rotulo: '30+ dias ou nunca',
      valor: linhas.filter((l) => l.faixa === 30).length,
      cor: 'text-red-700',
    },
  ]

  const termo = busca.trim().toLowerCase()
  const visiveis = linhas
    .filter((l) => {
      if (filtro === 'contatados') return l.contatadoNoMes
      if (filtro === 'sem-contato-mes') return !l.contatadoNoMes
      if (typeof filtro === 'number') return l.faixa === filtro
      return true
    })
    .filter(
      (l) =>
        !termo ||
        l.cliente.razaoSocialOuNome.toLowerCase().includes(termo) ||
        l.cliente.nomeFantasia?.toLowerCase().includes(termo),
    )

  function clicarDia(clienteId: string, dia: string, doDia: ContatoMes[]) {
    if (somenteConsulta || dia > hoje || marcar.isPending || desmarcar.isPending) return
    if (doDia.length === 0) return marcar.mutate({ clienteId, dia })
    if (window.confirm(`Remover o contato de ${formatDate(`${dia}T12:00:00`)}?`)) {
      desmarcar.mutate(doDia[doDia.length - 1].id)
    }
  }

  const nomeMes = new Date(ano, mesNum - 1, 1).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
  })

  return (
    <div>
      <PageHeader
        title="Contato com clientes"
        subtitle={
          somenteConsulta
            ? 'Consulta dos dias em que houve ligação ou WhatsApp com cada cliente'
            : 'Marque os dias em que houve ligação ou WhatsApp com cada cliente'
        }
        actions={
          <div className="flex items-center gap-1">
            <button
              type="button"
              aria-label="Mês anterior"
              onClick={() => setMes((m) => mudarMes(m, -1))}
              className="rounded-lg p-2 hover:bg-gray-100"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="min-w-36 text-center text-sm font-medium capitalize">{nomeMes}</span>
            <button
              type="button"
              aria-label="Próximo mês"
              disabled={mes >= hoje.slice(0, 7)}
              onClick={() => setMes((m) => mudarMes(m, 1))}
              className="rounded-lg p-2 hover:bg-gray-100 disabled:opacity-30"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        }
      />

      <div className="space-y-4 p-4 md:p-6">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {indicadores.map((i) => (
            <button
              key={String(i.filtro)}
              type="button"
              onClick={() => setFiltro(i.filtro)}
              className={cn(
                'rounded-xl border bg-white px-4 py-3 text-left shadow-sm',
                filtro === i.filtro
                  ? 'border-forest-700 ring-1 ring-forest-700'
                  : 'border-gray-200',
              )}
            >
              <p className="text-xs text-gray-500">{i.rotulo}</p>
              <p className={cn('text-2xl font-bold', i.cor)}>{i.valor}</p>
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-72">
            <Input
              label="Buscar cliente"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
            />
          </div>
          {!somenteConsulta && (
            <div className="flex items-center gap-2 text-sm">
              <span className="text-gray-600">Marcar como:</span>
              {(['WHATSAPP', 'LIGACAO'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setTipo(t)}
                  className={cn(
                    'rounded-lg border px-3 py-1.5',
                    tipo === t ? COR_SIGLA[t] : 'border-gray-300 bg-white text-gray-700',
                  )}
                >
                  {t === 'WHATSAPP' ? 'WhatsApp (W)' : 'Ligação (L)'}
                </button>
              ))}
            </div>
          )}
        </div>
        {erro && (
          <p className="text-sm text-red-600">{Array.isArray(erro) ? erro.join(' ') : erro}</p>
        )}

        {isLoading ? (
          <p className="text-sm text-gray-400">Carregando...</p>
        ) : (
          <TableScroll>
            <table className="min-w-full border-collapse text-xs">
              <thead>
                <tr className="bg-gray-50 text-gray-500">
                  <th className="sticky left-0 z-10 min-w-56 bg-gray-50 px-3 py-2 text-left font-medium">
                    Cliente
                  </th>
                  <th className="px-2 py-2 text-left font-medium whitespace-nowrap">
                    Último contato
                  </th>
                  {dias.map((d) => (
                    <th key={d} className="w-7 px-0 py-2 text-center font-medium">
                      {Number(d.slice(8))}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visiveis.map(({ cliente, semContato, faixa, doDia }) => (
                  <tr key={cliente.id} className="border-t border-gray-100">
                    <td className="sticky left-0 z-10 bg-white px-3 py-1.5 font-medium text-gray-800">
                      {cliente.nomeFantasia || cliente.razaoSocialOuNome}
                    </td>
                    <td className="px-2 py-1.5 whitespace-nowrap">
                      <span className={cn('rounded-full px-2 py-0.5', COR_FAIXA[faixa])}>
                        {cliente.ultimoContato
                          ? `${formatDate(cliente.ultimoContato).slice(0, 5)} · ${semContato}d`
                          : 'Nunca'}
                      </span>
                    </td>
                    {dias.map((dia) => {
                      const doDiaLista = doDia(dia)
                      const futuro = dia > hoje
                      return (
                        <td key={dia} className="border-l border-gray-100 p-0 text-center">
                          <button
                            type="button"
                            disabled={futuro || somenteConsulta}
                            title={`${cliente.razaoSocialOuNome} · ${formatDate(`${dia}T12:00:00`)}`}
                            aria-label={`${cliente.razaoSocialOuNome} dia ${Number(dia.slice(8))}`}
                            onClick={() => clicarDia(cliente.id, dia, doDiaLista)}
                            className={cn(
                              'h-7 w-7 font-bold',
                              futuro
                                ? 'cursor-default bg-gray-50'
                                : !somenteConsulta && 'hover:bg-gray-100',
                              doDiaLista.length > 0 &&
                                (COR_SIGLA[doDiaLista[0].tipo] ?? 'bg-gray-500 text-white'),
                            )}
                          >
                            {doDiaLista.map((c) => SIGLA[c.tipo] ?? '?').join('')}
                          </button>
                        </td>
                      )
                    })}
                  </tr>
                ))}
                {visiveis.length === 0 && (
                  <tr>
                    <td colSpan={dias.length + 2} className="px-3 py-6 text-center text-gray-400">
                      Nenhum cliente neste filtro
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </TableScroll>
        )}
      </div>
    </div>
  )
}
