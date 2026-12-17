import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { api } from '../../lib/api'
import { apiFalsa } from '../../test/api-falsa'
import { logar, renderTela, USUARIO } from '../../test/render'
import { LembreteContasPagar } from './LembreteContasPagar'

const conta = (extra: object) => ({
  id: 'p1',
  despesaId: 'd1',
  descricao: 'Embalagens',
  numero: 2,
  totalParcelas: 3,
  valor: 7875.48,
  vencimento: '2026-12-15T15:00:00Z',
  pagoEm: null,
  formaPagamento: null,
  comprovanteUrl: null,
  pagoPor: null,
  situacao: 'A_VENCER',
  categoria: { id: 'c', nome: 'Compras' },
  centroCusto: null,
  fornecedor: { id: 'f', nome: 'Bricks' },
  responsavel: null,
  venceHoje: true,
  ...extra,
})

let fake: ReturnType<typeof apiFalsa>
beforeEach(() => {
  localStorage.clear()
  fake = apiFalsa(api).quando('GET /financeiro/lembretes-vencimento', [
    conta({}),
    conta({
      id: 'p2',
      descricao: 'Aluguel',
      numero: 1,
      totalParcelas: 1,
      valor: 1000,
      venceHoje: false,
    }),
  ])
})
afterEach(cleanup)

describe('LembreteContasPagar', () => {
  it('administrativo vê as contas de hoje e amanhã, paga pelo atalho e fecha até amanhã', async () => {
    logar({ ...USUARIO, papel: 'ADMINISTRATIVO' })
    renderTela(<LembreteContasPagar />)
    expect(await screen.findByText(/2 conta\(s\) a pagar vencendo hoje ou amanhã/)).toBeTruthy()
    expect(screen.getByText('Hoje')).toBeTruthy()
    expect(screen.getByText('Amanhã')).toBeTruthy()
    expect(screen.getByText(/Embalagens \(2\/3\) · Bricks/)).toBeTruthy()

    fireEvent.click(screen.getAllByRole('button', { name: 'Pagar' })[0])
    expect(await screen.findByText('Registrar pagamento', { selector: 'h2' })).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Fechar lembrete até amanhã' }))
    await waitFor(() => expect(screen.queryByText(/vencendo hoje ou amanhã/)).toBeNull())
  })

  it('outros papéis não veem nem consultam', async () => {
    logar({ ...USUARIO, papel: 'ADMINISTRADOR' })
    renderTela(<LembreteContasPagar />)
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByText(/vencendo hoje ou amanhã/)).toBeNull()
    expect(fake.feitas('GET', '/financeiro/lembretes-vencimento')).toHaveLength(0)
  })
})
