// Loja em que a pessoa está trabalhando agora: vai em toda chamada à API (cabeçalho x-loja-id).
// Só existe escolha para quem trabalha em mais de uma loja.
const LOJA_KEY = 'fh-motorista:loja'

export type Loja = { id: string; nome: string }

export function lojaEscolhida(): string | null {
  return localStorage.getItem(LOJA_KEY)
}

export function escolherLoja(id: string | null) {
  if (id) localStorage.setItem(LOJA_KEY, id)
  else localStorage.removeItem(LOJA_KEY)
}

/** Loja guardada que não vale mais (ou nenhuma, com mais de uma loja) vira a primeira */
export function lojaValida(lojas: Loja[], atual: string | null) {
  if (lojas.length <= 1) return null
  return lojas.some((l) => l.id === atual) ? atual : lojas[0].id
}
