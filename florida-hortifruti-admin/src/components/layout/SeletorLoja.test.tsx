import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import { api } from '../../lib/api'
import { apiFalsa } from '../../test/api-falsa'
import { logar, renderTela } from '../../test/render'
import { TODAS_AS_LOJAS, escolherLoja, lojaEscolhida, pagina } from '../../lib/loja'
import { AvisoTodasAsLojas, SeletorLoja, useLojaValida } from './SeletorLoja'

const DUAS = [
  { id: 'l1', nome: 'Loja 1' },
  { id: 'l2', nome: 'Loja 2' },
]
let fake: ReturnType<typeof apiFalsa>
let recarregar: ReturnType<typeof vi.spyOn>

function Painel() {
  useLojaValida()
  return (
    <>
      <SeletorLoja />
      <AvisoTodasAsLojas />
      <button onClick={() => api.get('/pedidos')}>buscar</button>
    </>
  )
}

beforeEach(() => {
  logar()
  fake = apiFalsa(api).quando('GET /lojas/minhas', DUAS).quando('GET /pedidos', [])
  recarregar = vi.spyOn(pagina, 'recarregar').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('seletor de loja do painel', () => {
  it('primeiro acesso fica na primeira loja e recarrega uma vez', async () => {
    renderTela(<Painel />)
    await waitFor(() => expect(recarregar).toHaveBeenCalledTimes(1))
    expect(lojaEscolhida()).toBe('l1')
  })

  it('troca de loja, manda a loja em cada chamada e avisa no modo "Todas"', async () => {
    escolherLoja('l2')
    renderTela(<Painel />)
    const seletor = (await screen.findByRole('combobox')) as HTMLSelectElement
    expect(seletor.value).toBe('l2')
    expect(recarregar).not.toHaveBeenCalled()

    fireEvent.click(screen.getByRole('button', { name: 'buscar' }))
    await waitFor(() => expect(fake.feitas('GET', '/pedidos')).toHaveLength(1))
    // A lista de lojas vai sem loja; as outras chamadas levam a escolhida
    expect(fake.feitas('GET', '/pedidos')[0].headers['x-loja-id']).toBe('l2')
    expect(fake.feitas('GET', '/lojas/minhas')[0].headers['x-loja-id']).toBeUndefined()

    fireEvent.change(seletor, { target: { value: TODAS_AS_LOJAS } })
    expect(lojaEscolhida()).toBe(TODAS_AS_LOJAS)
    expect(recarregar).toHaveBeenCalledTimes(1)
  })

  it('aviso de consulta aparece só em "Todas"', async () => {
    escolherLoja(TODAS_AS_LOJAS)
    renderTela(<Painel />)
    expect(await screen.findByText(/só para consulta/)).toBeTruthy()
  })

  it('com uma loja só não mostra nada nem guarda escolha', async () => {
    fake.quando('GET /lojas/minhas', [DUAS[0]])
    escolherLoja('lixo')
    renderTela(<Painel />)
    await waitFor(() => expect(lojaEscolhida()).toBeNull())
    expect(screen.queryByRole('combobox')).toBeNull()
  })
})
