import { useState } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Plus, Pencil, Power, RotateCcw } from 'lucide-react'
import { api } from '../lib/api'
import { PageHeader } from '../components/ui/PageHeader'
import { TableScroll } from '../components/ui/TableScroll'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { Input } from '../components/ui/Input'

type LojaCadastro = { id: string; nome: string; ativo: boolean; _count?: { usuarios: number } }

// Lojas (filiais): cada uma tem clientes, produtos, estoque e financeiro próprios.
// Só o administrador cria, renomeia e desativa; quem trabalha em cada loja se marca em Usuários
export function LojasPage() {
  const qc = useQueryClient()
  const [modal, setModal] = useState(false)
  const [editando, setEditando] = useState<LojaCadastro | null>(null)
  const [nome, setNome] = useState('')

  const { data: lojas = [], isLoading } = useQuery<LojaCadastro[]>({
    queryKey: ['lojas'],
    queryFn: () => api.get('/lojas').then((r) => r.data),
  })

  function atualizarListas() {
    qc.invalidateQueries({ queryKey: ['lojas'] })
    qc.invalidateQueries({ queryKey: ['lojas-minhas'] })
  }

  const salvar = useMutation({
    mutationFn: () =>
      editando ? api.put(`/lojas/${editando.id}`, { nome }) : api.post('/lojas', { nome }),
    onSuccess: () => {
      atualizarListas()
      fechar()
    },
  })

  const alternarAtiva = useMutation({
    mutationFn: (l: LojaCadastro) => api.put(`/lojas/${l.id}`, { ativo: !l.ativo }),
    onSuccess: atualizarListas,
    onError: (erro: any) =>
      alert(erro?.response?.data?.message ?? 'Não foi possível alterar a loja.'),
  })

  function abrir(loja: LojaCadastro | null) {
    setEditando(loja)
    setNome(loja?.nome ?? '')
    salvar.reset()
    setModal(true)
  }

  function fechar() {
    setModal(false)
    setEditando(null)
  }

  function acoes(l: LojaCadastro) {
    return (
      <div className="flex justify-end gap-1">
        <Button
          size="sm"
          variant="ghost"
          title="Renomear"
          aria-label="Renomear"
          onClick={() => abrir(l)}
        >
          <Pencil className="h-3.5 w-3.5" />
        </Button>
        {l.ativo ? (
          <Button
            size="sm"
            variant="ghost"
            className="text-red-500 hover:bg-red-50"
            title="Desativar"
            aria-label="Desativar"
            onClick={() => {
              if (
                confirm(
                  `Desativar ${l.nome}? Ninguém mais entra nela; os dados continuam guardados e ela pode ser reativada.`,
                )
              )
                alternarAtiva.mutate(l)
            }}
          >
            <Power className="h-3.5 w-3.5" />
          </Button>
        ) : (
          <Button
            size="sm"
            variant="ghost"
            className="text-green-600"
            title="Reativar"
            aria-label="Reativar"
            onClick={() => alternarAtiva.mutate(l)}
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </Button>
        )}
      </div>
    )
  }

  const status = (l: LojaCadastro) =>
    l.ativo ? (
      <span className="text-xs font-medium text-green-600">Ativa</span>
    ) : (
      <span className="text-xs font-medium text-red-600">Inativa</span>
    )

  return (
    <div>
      <PageHeader
        title="Lojas"
        subtitle="Cada loja tem clientes, produtos, estoque e financeiro próprios"
        actions={
          <Button onClick={() => abrir(null)}>
            <Plus className="h-4 w-4" /> Nova Loja
          </Button>
        }
      />

      <div className="space-y-4 p-4 md:p-6">
        <p className="rounded-xl border border-gray-200 bg-white p-4 text-sm text-gray-600">
          Para dar acesso a uma loja, edite a pessoa em <strong>Usuários</strong> e marque as lojas
          em que ela trabalha. O administrador acessa todas.
        </p>

        <div className="space-y-3 md:hidden">
          {isLoading && (
            <p className="brand-loading py-8 text-center text-sm text-gray-400">Carregando...</p>
          )}
          {lojas.map((l) => (
            <div
              key={l.id}
              className={`rounded-xl border border-gray-200 bg-white p-4 ${l.ativo ? '' : 'opacity-60'}`}
            >
              <div className="flex items-center justify-between gap-2">
                <p className="font-semibold text-gray-900">{l.nome}</p>
                {status(l)}
              </div>
              <p className="text-xs text-gray-400">
                {l._count?.usuarios ?? 0} usuário(s) com acesso
              </p>
              <div className="mt-3">{acoes(l)}</div>
            </div>
          ))}
        </div>

        <div className="hidden md:block">
          <TableScroll>
            <table className="w-full text-sm">
              <thead className="border-b border-gray-200 bg-gray-50">
                <tr>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">Loja</th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">
                    Usuários com acesso
                  </th>
                  <th className="px-4 py-3 text-left text-xs font-medium text-gray-500">Status</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {isLoading && (
                  <tr>
                    <td colSpan={4} className="py-8 text-center text-gray-400">
                      Carregando...
                    </td>
                  </tr>
                )}
                {lojas.map((l) => (
                  <tr key={l.id} className={`hover:bg-gray-50 ${l.ativo ? '' : 'opacity-60'}`}>
                    <td className="px-4 py-3 font-medium text-gray-900">{l.nome}</td>
                    <td className="px-4 py-3 text-gray-600">{l._count?.usuarios ?? 0}</td>
                    <td className="px-4 py-3">{status(l)}</td>
                    <td className="px-4 py-3">{acoes(l)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </TableScroll>
        </div>
      </div>

      <Modal open={modal} onClose={fechar} title={editando ? 'Renomear Loja' : 'Nova Loja'}>
        <form
          onSubmit={(e) => {
            e.preventDefault()
            salvar.mutate()
          }}
          className="space-y-3"
        >
          <Input
            label="Nome da loja *"
            value={nome}
            onChange={(e) => setNome(e.target.value)}
            placeholder="Ex.: Loja Centro"
            required
          />
          {!editando && (
            <p className="text-xs text-gray-500">
              A loja nova começa vazia: cadastre os produtos, clientes e contas bancárias dela
              escolhendo a loja no menu.
            </p>
          )}
          {salvar.isError && (
            <p className="text-xs text-red-600">
              {(salvar.error as any)?.response?.data?.message ?? 'Não foi possível salvar a loja.'}
            </p>
          )}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={fechar}>
              Cancelar
            </Button>
            <Button type="submit" disabled={salvar.isPending || nome.trim().length < 2}>
              {salvar.isPending ? 'Salvando...' : 'Salvar'}
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  )
}
