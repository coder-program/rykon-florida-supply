import { escolherLoja } from './loja'
// Os 4 sistemas podem rodar no mesmo domínio (app.floridahortifruti.com.br/<perfil>),
// então o login de cada um fica guardado com um nome próprio.
const PREFIXO = 'fh-vendedor'
export const TOKEN_KEY = `${PREFIXO}:token`
export const USUARIO_KEY = `${PREFIXO}:usuario`

/** Pasta onde o sistema foi publicado ('/' ou, por exemplo, '/vendedor') */
export const ROUTER_BASENAME = import.meta.env.BASE_URL.replace(/\/$/, '') || '/'

/** URL absoluta de uma rota do sistema, respeitando a pasta de publicação */
export function appUrl(path: string) {
  return `${import.meta.env.BASE_URL}${path.replace(/^\//, '')}`
}

/** Rota atual relativa à pasta de publicação (ex.: '/pedido/123') */
export function caminhoAtual() {
  const base = ROUTER_BASENAME === '/' ? '' : ROUTER_BASENAME
  const { pathname, search } = window.location
  const rota = pathname.startsWith(base) ? pathname.slice(base.length) : pathname
  return `${rota || '/'}${search}`
}

// Perfis que podem entrar neste app. A API confere o mesmo no login (src/auth/apps-acesso.ts);
// motorista, vendedor, cliente etc. nunca entram pelo app de outro perfil.
export const APP = 'vendedor'
export const PAPEIS_DO_APP: string[] = ['VENDEDOR', 'SUPERVISOR', 'REVENDEDOR']
export const MENSAGEM_APP_ERRADO = 'Este usuário não tem acesso a este app.'

// Painel admin (mesmo domínio, em /admin): o QR da etiqueta também abre o pedido por lá
const URL_PAINEL_ADMIN = import.meta.env.VITE_ADMIN_URL ?? '/admin/'

export function urlPedidoNoPainel(token: string) {
  return `${URL_PAINEL_ADMIN.replace(/\/?$/, '/')}abrir-pedido/${encodeURIComponent(token)}`
}

/** Já existe login do painel admin neste navegador (só vale quando estão no mesmo domínio) */
export function temSessaoPainelAdmin() {
  try {
    return !!localStorage.getItem('fh-admin:token')
  } catch {
    return false
  }
}

// Revendedor que também é motorista: o login feito no app do Motorista vale aqui (mesmo domínio)
const OUTRO_APP = 'fh-motorista'

function lerUsuario<T>(chave: string): T | null {
  try {
    const raw = localStorage.getItem(chave)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

/** Sai deste app; a sessão compartilhada do revendedor-motorista sai dos dois apps */
export function encerrarSessao() {
  if (lerUsuario<{ tambemMotorista?: boolean }>(`${OUTRO_APP}:usuario`)?.tambemMotorista) {
    localStorage.removeItem(`${OUTRO_APP}:token`)
    localStorage.removeItem(`${OUTRO_APP}:usuario`)
  }
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USUARIO_KEY)
  escolherLoja(null)
}

/** Usuário salvo só vale se o perfil for deste app; senão a sessão é descartada */
export function usuarioSalvo<T extends { papel: string }>(): T | null {
  let usuario = lerUsuario<T>(USUARIO_KEY)
  const doOutro = lerUsuario<T & { tambemMotorista?: boolean }>(`${OUTRO_APP}:usuario`)
  const tokenOutro = localStorage.getItem(`${OUTRO_APP}:token`)
  if (!usuario && doOutro?.tambemMotorista && doOutro.papel === 'REVENDEDOR' && tokenOutro) {
    localStorage.setItem(TOKEN_KEY, tokenOutro)
    localStorage.setItem(USUARIO_KEY, JSON.stringify(doOutro))
    usuario = doOutro
  }
  if (usuario && PAPEIS_DO_APP.includes(usuario.papel)) return usuario
  localStorage.removeItem(TOKEN_KEY)
  localStorage.removeItem(USUARIO_KEY)
  return null
}

/** Texto do erro de login: app errado (403 da API ou checagem local) ou senha inválida */
export function mensagemErroLogin(err: any) {
  if (err?.response?.status === 403) return err.response.data?.message ?? MENSAGEM_APP_ERRADO
  if (err?.message === MENSAGEM_APP_ERRADO) return MENSAGEM_APP_ERRADO
  return 'E-mail ou senha inválidos.'
}
