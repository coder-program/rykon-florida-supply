import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor, within } from '@testing-library/react'
import { api } from '../lib/api'
import { apiFalsa, ErroApi } from '../test/api-falsa'
import { logar, renderTela } from '../test/render'
import { janela, preencher } from '../test/campos'
import { LojasPage } from './LojasPage'

let fake: ReturnType<typeof apiFalsa>

beforeEach(() => {
  logar()
  fake = apiFalsa(api)
    .quando('GET /lojas', [
      { id: 'l1', nome: 'Loja 1', ativo: true, _count: { usuarios: 5 } },
      { id: 'l2', nome: 'Loja Centro', ativo: false, _count: { usuarios: 0 } },
    ])
    .quando('POST /lojas', { id: 'l3' })
    .quando('PUT /lojas/:id', { id: 'l1' })
})
afterEach(() => vi.restoreAllMocks())

describe('Lojas', () => {
  it('lista, cria e renomeia', async () => {
    renderTela(<LojasPage />)
    expect((await screen.findAllByText('Loja Centro')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('Inativa').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: /Nova Loja/ }))
    const modal = janela('Nova Loja')
    preencher(/Nome da loja/, 'Loja Norte', modal)
    fireEvent.click(within(modal).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(fake.feitas('POST', '/lojas')).toHaveLength(1))
    expect(fake.feitas('POST', '/lojas')[0].data).toEqual({ nome: 'Loja Norte' })

    fireEvent.click(screen.getAllByRole('button', { name: 'Renomear' })[0])
    preencher(/Nome da loja/, 'Loja Matriz', janela('Renomear Loja'))
    fireEvent.click(within(janela('Renomear Loja')).getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(fake.feitas('PUT', '/lojas/l1')).toHaveLength(1))
    expect(fake.feitas('PUT', '/lojas/l1')[0].data).toEqual({ nome: 'Loja Matriz' })
  })

  it('desativa com confirmação, reativa e mostra o erro da API', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    const alerta = vi.spyOn(window, 'alert').mockImplementation(() => {})
    renderTela(<LojasPage />)
    fireEvent.click((await screen.findAllByRole('button', { name: 'Desativar' }))[0])
    await waitFor(() => expect(fake.feitas('PUT', '/lojas/l1')).toHaveLength(1))
    expect(fake.feitas('PUT', '/lojas/l1')[0].data).toEqual({ ativo: false })

    fake.quando('PUT /lojas/:id', new ErroApi(409, 'Precisa ficar pelo menos uma loja ativa'))
    fireEvent.click(screen.getAllByRole('button', { name: 'Reativar' })[0])
    await waitFor(() =>
      expect(alerta).toHaveBeenCalledWith('Precisa ficar pelo menos uma loja ativa'),
    )
  })

  it('nome repetido aparece no formulário', async () => {
    fake.quando('POST /lojas', new ErroApi(409, 'Já existe uma loja com este nome'))
    renderTela(<LojasPage />)
    fireEvent.click(await screen.findByRole('button', { name: /Nova Loja/ }))
    const modal = janela('Nova Loja')
    preencher(/Nome da loja/, 'Loja 1', modal)
    fireEvent.click(within(modal).getByRole('button', { name: 'Salvar' }))
    expect(await within(modal).findByText('Já existe uma loja com este nome')).toBeTruthy()
  })
})
