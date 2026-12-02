import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { api } from '../../lib/api'
import { Modal } from '../../components/ui/Modal'
import { Button } from '../../components/ui/Button'
import { Input } from '../../components/ui/Input'
import { mensagemErro, useCadastros, type Cadastro } from './comum'

const TIPOS = {
  categorias: {
    titulo: 'Categorias',
    url: '/financeiro/categorias-despesa',
    chave: 'financeiro-categorias',
  },
  centros: {
    titulo: 'Centros de custo',
    url: '/financeiro/centros-custo',
    chave: 'financeiro-centros',
  },
} as const

function ListaCadastro({ tipo, itens }: { tipo: keyof typeof TIPOS; itens: Cadastro[] }) {
  const qc = useQueryClient()
  const cfg = TIPOS[tipo]
  const [novo, setNovo] = useState('')
  const [editando, setEditando] = useState<{ id: string; nome: string } | null>(null)
  const salvar = useMutation({
    mutationFn: async (v: { id?: string; nome: string; ativo?: boolean }) => {
      if (v.id) await api.put(`${cfg.url}/${v.id}`, { nome: v.nome, ativo: v.ativo })
      else await api.post(cfg.url, { nome: v.nome })
    },
    onSuccess: () => {
      setNovo('')
      setEditando(null)
      qc.invalidateQueries({ queryKey: [cfg.chave] })
    },
  })

  return (
    <section className="space-y-2">
      <h3 className="text-sm font-semibold text-gray-800">{cfg.titulo}</h3>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault()
          if (novo.trim()) salvar.mutate({ nome: novo.trim() })
        }}
      >
        <div className="flex-1">
          <Input
            aria-label={`Nome do novo cadastro em ${cfg.titulo}`}
            placeholder="Novo nome"
            value={novo}
            onChange={(e) => setNovo(e.target.value)}
          />
        </div>
        <Button type="submit" size="sm" disabled={!novo.trim() || salvar.isPending}>
          Adicionar
        </Button>
      </form>
      {salvar.error && <p className="text-xs text-red-600">{mensagemErro(salvar.error)}</p>}
      <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200 text-sm">
        {itens.map((c) => (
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
                <span className={c.ativo ? 'flex-1' : 'flex-1 text-gray-400 line-through'}>
                  {c.nome}
                </span>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setEditando({ id: c.id, nome: c.nome })}
                >
                  Renomear
                </Button>
                {/* Desativar em vez de excluir: as contas antigas continuam com a categoria */}
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={salvar.isPending}
                  onClick={() => salvar.mutate({ id: c.id, nome: c.nome, ativo: !c.ativo })}
                >
                  {c.ativo ? 'Desativar' : 'Reativar'}
                </Button>
              </>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function CadastrosModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { categorias, centros } = useCadastros()
  return (
    <Modal open={open} onClose={onClose} title="Categorias e centros de custo" size="lg">
      <div className="grid grid-cols-1 gap-6 md:grid-cols-2">
        <ListaCadastro tipo="categorias" itens={categorias} />
        <ListaCadastro tipo="centros" itens={centros} />
      </div>
    </Modal>
  )
}
