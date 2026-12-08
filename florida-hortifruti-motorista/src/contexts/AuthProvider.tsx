import { escolherLoja } from '../lib/loja'
import { useCallback, useState } from 'react'
import type { ReactNode } from 'react'
import { api } from '../lib/api'
import {
  APP,
  MENSAGEM_APP_ERRADO,
  podeUsarApp,
  encerrarSessao,
  TOKEN_KEY,
  USUARIO_KEY,
  usuarioSalvo,
} from '../lib/session'
import { AuthContext } from './auth-context'

interface Usuario {
  id: string
  nome: string
  email: string
  papel: string
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [usuario, setUsuario] = useState<Usuario | null>(() => usuarioSalvo<Usuario>())

  const login = useCallback(async (email: string, senha: string) => {
    const { data } = await api.post('/auth/login', { email, senha, app: APP })
    if (!podeUsarApp(data.usuario)) throw new Error(MENSAGEM_APP_ERRADO)
    localStorage.setItem(TOKEN_KEY, data.access_token)
    localStorage.setItem(USUARIO_KEY, JSON.stringify(data.usuario))
    // Cada login começa na primeira loja da pessoa
    escolherLoja(null)
    setUsuario(data.usuario)
  }, [])

  const logout = useCallback(() => {
    encerrarSessao()
    setUsuario(null)
  }, [])

  return <AuthContext.Provider value={{ usuario, login, logout }}>{children}</AuthContext.Provider>
}
