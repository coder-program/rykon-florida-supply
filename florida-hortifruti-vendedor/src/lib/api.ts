import axios from 'axios'
import { encerrarSessao, TOKEN_KEY, appUrl, caminhoAtual } from './session'
import { lojaEscolhida } from './loja'

const baseURL = import.meta.env.VITE_API_URL ?? '/api'
const isAbsoluteBaseUrl = /^https?:\/\//i.test(baseURL)
const apiOrigin = isAbsoluteBaseUrl ? new URL(baseURL).origin : ''

export const api = axios.create({ baseURL })

export function resolveAssetUrl(path: string | null | undefined) {
  if (!path) return ''
  if (/^(https?:)?\/\//i.test(path) || path.startsWith('data:') || path.startsWith('blob:')) {
    return path
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`
  if (isAbsoluteBaseUrl) {
    return `${apiOrigin}${normalizedPath}`
  }

  return normalizedPath
}

api.interceptors.request.use((config) => {
  const token = localStorage.getItem(TOKEN_KEY)
  if (token) config.headers.Authorization = `Bearer ${token}`
  // A lista de lojas vai sem loja: é ela que corrige uma escolha que não vale mais
  const loja = lojaEscolhida()
  if (loja && !config.url?.startsWith('/lojas/minhas')) config.headers['x-loja-id'] = loja
  return config
})

api.interceptors.response.use(
  (r) => r,
  (err) => {
    if (err.response?.status === 401) {
      encerrarSessao()
      const atual = caminhoAtual()
      const destino = atual.startsWith('/login')
        ? '/login'
        : `/login?redirect=${encodeURIComponent(atual)}`
      window.location.href = appUrl(destino)
    }
    return Promise.reject(err)
  },
)
