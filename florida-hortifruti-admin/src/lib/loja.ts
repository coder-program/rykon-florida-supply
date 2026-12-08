// Loja escolhida no painel: vai em toda chamada à API (cabeçalho x-loja-id).
// "todas" = visão somada das lojas do usuário, só para consulta.
const LOJA_KEY = 'fh-admin:loja'
export const TODAS_AS_LOJAS = 'todas'

export type Loja = { id: string; nome: string }

export function lojaEscolhida(): string | null {
  return localStorage.getItem(LOJA_KEY)
}

export function escolherLoja(id: string | null) {
  if (id) localStorage.setItem(LOJA_KEY, id)
  else localStorage.removeItem(LOJA_KEY)
}

// Num objeto para os testes trocarem (o jsdom não recarrega a página)
export const pagina = { recarregar: () => window.location.reload() }

/** Troca de loja: recarrega para nenhuma tela ficar com dados da loja anterior */
export function trocarLoja(id: string) {
  escolherLoja(id)
  pagina.recarregar()
}

/** Loja guardada que não vale mais para o usuário (ou nenhuma) vira a primeira da lista */
export function lojaValida(lojas: Loja[], atual: string | null) {
  if (lojas.length <= 1) return null
  if (atual === TODAS_AS_LOJAS || lojas.some((l) => l.id === atual)) return atual
  return lojas[0].id
}
