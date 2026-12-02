import { describe, expect, it } from 'vitest'
import { gerarParcelas } from './DespesaModal'

describe('gerarParcelas', () => {
  it('divide o total, joga o centavo na última e mantém o dia (ou o último do mês)', () => {
    expect(gerarParcelas(100, 3, '2026-01-31')).toEqual([
      { valor: 33.33, vencimento: '2026-01-31' },
      { valor: 33.33, vencimento: '2026-02-28' },
      { valor: 33.34, vencimento: '2026-03-31' },
    ])
    expect(gerarParcelas(0, 3, '2026-01-31')).toEqual([])
  })
})
