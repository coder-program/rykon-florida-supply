import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { Modal } from '../components/ui/Modal'
import { Button } from '../components/ui/Button'
import { Input } from '../components/ui/Input'
import { mensagemErro } from './financeiro/comum'

type Categoria = { id: string; nome: string; _count?: { produtos: number } }

// Categorias de produto (bebidas, comidas...): cadastrar, renomear e excluir as sem produto
export function CategoriasProdutoModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient()
  const [novo, setNovo] = useState('')
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null)
  const { data: categorias = [] } = useQuery<Categoria[]>({
    queryKey: ['categorias'],
    queryFn: () => api.get('/categorias').then((r) => r.data),
    enabled: open,
  })
  const atualizar = () => qc.invalidateQueries({ queryKey: ['categorias'] })
  const salvar = useMutation({
    mutationFn: async (v: { id?: string; nome: string }) => {
      if (v.id) await api.put(`/categorias/${v.id}`, { nome: v.nome })
      else await api.post('/categorias', { nome: v.nome })
    },
    onSuccess: () => {
      setNovo('')
      setEditando(null)
      atualizar()
    },
  })
  const excluir = useMutation({
    mutationFn: (id: string) => api.delete(`/categorias/${id}`),
    onSuccess: atualizar,
  })
  const erro = salvar.error ?? excluir.error

  return (
    <Modal open={open} onClose={onClose} title="Categorias de produto">
      <div className="space-y-3">
        <form
          className="flex items-end gap-2"
          onSubmit={(e) => {
            e.preventDefault()
            if (novo.trim()) salvar.mutate({ nome: novo.trim() })
          }}
        >
          <div className="flex-1">
            <Input
              aria-label="Nome da nova categoria"
              placeholder="Nova categoria (ex.: Bebidas)"
              value={novo}
              onChange={(e) => setNovo(e.target.value)}
            />
          </div>
          <Button type="submit" size="sm" disabled={!novo.trim() || salvar.isPending}>
            Adicionar
          </Button>
        </form>
        {erro && <p className="text-xs text-red-600">{mensagemErro(erro)}</p>}
        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 text-sm">
          {categorias.length === 0 && (
            <li className="px-3 py-3 text-center text-gray-400">Nenhuma categoria cadastrada.</li>
          )}
          {categorias.map((c) => (
            <li key={c.id} className="flex items-center gap-2 px-3 py-1.5">
              {editando?.id === c.id ? (
                <>
                  <div className="flex-1">
                    <Input
                      aria-label={`Novo nome de ${c.nome}`}
                      value={editando.nome}
                      onChange={(e) => setEditando({ ...editando, nome: e.target.value })}
                    />
                  </div>
                  <Button
                    size="sm"
                    disabled={!editando.nome.trim() || salvar.isPending}
                    onClick={() => salvar.mutate({ id: c.id, nome: editando.nome.trim() })}
                  >
                    Salvar
                  </Button>
                </>
              ) : (
                <>
                  <span className="flex-1">
                    {c.nome}
                    <span className="ml-2 text-xs text-gray-400">
                      {c._count?.produtos ?? 0} produto(s)
                    </span>
                  </span>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditando({ id: c.id, nome: c.nome })}
                  >
                    Renomear
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={excluir.isPending}
                    onClick={() => {
                      if (window.confirm(`Excluir a categoria ${c.nome}?`)) excluir.mutate(c.id)
                    }}
                  >
                    Excluir
                  </Button>
                </>
              )}
            </li>
          ))}
        </ul>
      </div>
    </Modal>
  )
}
