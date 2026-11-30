import { createContext } from 'react'

interface Usuario {
  id: string
  nome: string
  email: string
  papel: string
}
export interface AuthCtx {
  usuario: Usuario | null
  login: (email: string, senha: string) => Promise<void>
  logout: () => void
  isAdmin: boolean
  isFinanceiro: boolean
  // Cesar: acesso de administrador + app de entregas (manda foto ao entregar)
  isSupervisor: boolean
  // TV do salão: só Dashboard e Metas (ROTAS_VISAO_GERAL), atualizando sozinha
  isVisaoGeral: boolean
}

export const AuthContext = createContext<AuthCtx>(null!)
