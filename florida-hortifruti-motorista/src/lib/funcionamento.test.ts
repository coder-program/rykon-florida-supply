import { describe, expect, it } from 'vitest'
import { resumoHorario, situacaoFuncionamento } from './funcionamento'

// 10/12/2026 é quinta-feira (dia 4); 13:00 UTC = 10:00 em Brasília
const QUINTA_10H = new Date('2026-12-10T13:00:00Z')
const QUINTA_23H = new Date('2026-12-11T02:00:00Z')

const COMERCIAL = [
  { dia: 4, abre: '14:00', fecha: '18:00' },
  { dia: 4, abre: '08:00', fecha: '12:00' },
  { dia: 6, abre: '08:00', fecha: '12:00' },
]

describe('horário de funcionamento do cliente', () => {
  it('aberto, fechado com próxima abertura e fechado pelo resto do dia', () => {
    expect(situacaoFuncionamento(COMERCIAL, QUINTA_10H)).toEqual({
      aberto: true,
      texto: 'Aberto agora · fecha às 12:00',
    })
    expect(situacaoFuncionamento(COMERCIAL, new Date('2026-12-10T15:30:00Z'))).toEqual({
      aberto: false,
      texto: 'Fechado agora · abre às 14:00',
    })
    expect(situacaoFuncionamento(COMERCIAL, QUINTA_23H)?.aberto).toBe(false)
    // Dia sem período = fechado
    expect(situacaoFuncionamento([{ dia: 1, abre: '08:00', fecha: '18:00' }], QUINTA_10H)).toEqual({
      aberto: false,
      texto: 'Fechado agora · não abre mais hoje',
    })
  })

  it('fecha depois da meia-noite e cliente sem horário', () => {
    expect(
      situacaoFuncionamento([{ dia: 4, abre: '18:00', fecha: '02:00' }], QUINTA_23H)?.aberto,
    ).toBe(true)
    expect(situacaoFuncionamento([], QUINTA_10H)).toBeNull()
    expect(situacaoFuncionamento(undefined)).toBeNull()
  })

  it('resumo dos dias', () => {
    expect(resumoHorario(COMERCIAL)).toBe('Qui 08:00–12:00 · Qui 14:00–18:00 · Sáb 08:00–12:00')
    expect(resumoHorario(null)).toBe('')
  })
})
