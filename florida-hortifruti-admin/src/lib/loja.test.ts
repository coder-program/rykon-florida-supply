import { describe, expect, it } from 'vitest'
import { TODAS_AS_LOJAS, escolherLoja, lojaEscolhida, lojaValida } from './loja'

const L1 = { id: 'l1', nome: 'Loja 1' }
const L2 = { id: 'l2', nome: 'Loja 2' }

describe('loja escolhida no painel', () => {
  it('com uma loja só não guarda escolha', () => {
    expect(lojaValida([L1], 'l1')).toBeNull()
    expect(lojaValida([], null)).toBeNull()
  })

  it('mantém escolha válida (inclusive "todas") e troca a que não vale mais', () => {
    expect(lojaValida([L1, L2], 'l2')).toBe('l2')
    expect(lojaValida([L1, L2], TODAS_AS_LOJAS)).toBe(TODAS_AS_LOJAS)
    expect(lojaValida([L1, L2], 'l9')).toBe('l1')
    expect(lojaValida([L1, L2], null)).toBe('l1')
  })

  it('guarda e limpa no navegador', () => {
    escolherLoja('l2')
    expect(lojaEscolhida()).toBe('l2')
    escolherLoja(null)
    expect(lojaEscolhida()).toBeNull()
  })
})
