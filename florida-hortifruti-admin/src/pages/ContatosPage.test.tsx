import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { api } from '../lib/api'
import { apiFalsa } from '../test/api-falsa'
import { logar, renderTela, USUARIO } from '../test/render'
import { ContatosPage, diasSemContato, faixaSemContato } from './ContatosPage'

const MES = {
  mes: '2026-12',
  clientes: [
    {
      id: 'a',
      razaoSocialOuNome: 'Mercado A',
      nomeFantasia: null,
      ultimoContato: '2026-12-05T15:00:00Z',
    },
    {
      id: 'b',
      razaoSocialOuNome: 'Padaria B',
      nomeFantasia: null,
      ultimoContato: '2026-11-20T15:00:00Z',
    },
    { id: 'c', razaoSocialOuNome: 'Hotel C', nomeFantasia: null, ultimoContato: null },
  ],
  contatos: [{ id: 'k1', clienteId: 'a', data: '2026-12-05T15:00:00Z', tipo: 'LIGACAO' }],
}

let fake: ReturnType<typeof apiFalsa>
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-10T12:00:00'))
  logar()
  fake = apiFalsa(api)
    .quando('GET /clientes/contatos/mes', MES)
    .quando('POST /clientes/:id/contatos', {})
    .quando('DELETE /clientes/contatos/:id', {})
})
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Contato com clientes', () => {
  it('faixas de dias sem contato', () => {
    expect(diasSemContato(null)).toBeNull()
    expect(diasSemContato('2026-12-03T15:00:00Z', '2026-12-10')).toBe(7)
    expect([null, 30, 29, 15, 14, 7, 6].map(faixaSemContato)).toEqual([30, 30, 15, 15, 7, 7, 0])
  })

  it('administrador e financeiro só consultam', async () => {
    renderTela(<ContatosPage />)
    expect(await screen.findByText('Mercado A')).toBeTruthy()
    expect(screen.queryByText('Marcar como:')).toBeNull()
    const marcado = screen.getByRole('button', { name: 'Mercado A dia 5' }) as HTMLButtonElement
    expect(marcado.disabled).toBe(true)
    fireEvent.click(marcado)
    expect(fake.feitas('DELETE', '/clientes/contatos/k1')).toHaveLength(0)
  })

  it('indicadores, filtro, marcar e desmarcar dia', async () => {
    logar({ ...USUARIO, papel: 'SUPERVISOR' })
    renderTela(<ContatosPage />)
    expect(await screen.findByText('Mercado A')).toBeTruthy()
    expect(screen.getByText('05/12 · 5d')).toBeTruthy()
    expect(screen.getByText('Nunca')).toBeTruthy()

    // Contatados no mês: só o Mercado A
    fireEvent.click(screen.getByRole('button', { name: /Contatados no mês/ }))
    expect(screen.queryByText('Padaria B')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /15 a 29 dias/ }))
    expect(screen.getByText('Padaria B')).toBeTruthy()
    expect(screen.queryByText('Mercado A')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /^Clientes/ }))

    // Dia futuro não marca; dia passado marca com o tipo escolhido
    expect(
      (screen.getByRole('button', { name: 'Padaria B dia 11' }) as HTMLButtonElement).disabled,
    ).toBe(true)
    fireEvent.click(screen.getByRole('button', { name: 'Ligação (L)' }))
    fireEvent.click(screen.getByRole('button', { name: 'Padaria B dia 9' }))
    await waitFor(() => expect(fake.feitas('POST', '/clientes/b/contatos')).toHaveLength(1))
    expect(fake.feitas('POST', '/clientes/b/contatos')[0].data).toEqual({
      tipo: 'LIGACAO',
      data: '2026-12-09',
    })

    // Dia marcado: confirma e remove
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const marcado = screen.getByRole('button', { name: 'Mercado A dia 5' })
    expect(marcado.textContent).toBe('L')
    fireEvent.click(marcado)
    await waitFor(() => expect(fake.feitas('DELETE', '/clientes/contatos/k1')).toHaveLength(1))
  })
})
