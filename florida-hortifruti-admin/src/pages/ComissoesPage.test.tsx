import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { api } from '../lib/api'
import { apiFalsa } from '../test/api-falsa'
import { logar, renderTela, USUARIO } from '../test/render'
import { ComissoesPage } from './ComissoesPage'

const linha = (extra: object = {}) => ({
  id: 'k1',
  pedidoId: 'p1',
  pedidoNumero: 155,
  dataVenda: '2026-10-29T15:00:00Z',
  statusPedido: 'APROVADO',
  statusPagamentoPedido: 'PAGO',
  cliente: 'Cliente Avulso',
  valorVenda: 100,
  representante: { id: 'r1', nome: 'Hugo' },
  percentual: 3,
  valor: 3,
  valorAtual: 3,
  status: 'PENDENTE',
  pagamentoId: null,
  dataPagamento: null,
  formaPagamento: null,
  ...extra,
})

const total = (valor: number, quantidade: number) => ({ valor, quantidade })

let fake: ReturnType<typeof apiFalsa>
beforeEach(() => {
  logar()
  fake = apiFalsa(api)
    .quando('GET /comissoes', {
      itens: [
        linha(),
        linha({ id: 'k2', pedidoNumero: 156, valor: 1.71 }),
        linha({ id: 'k3', pedidoNumero: 157, representante: { id: 'r2', nome: 'Valderir' } }),
        linha({ id: 'k4', pedidoNumero: 158, status: 'PAGA', dataPagamento: '2026-11-02' }),
      ],
      resumo: {
        geradas: total(1842.5, 32),
        pagas: total(1237.3, 21),
        pendentes: total(605.2, 8),
        aguardandoAprovacao: total(0, 0),
        ajustes: total(0, 0),
      },
    })
    .quando('GET /comissoes/representantes', [{ id: 'r1', nome: 'Hugo' }])
    .quando('GET /comissoes/historico', [
      {
        id: 'h',
        acao: 'ALTERAR_COMISSAO',
        data: '2026-11-09T13:24:00Z',
        usuario: 'Maria Eduarda',
        pedidoNumero: 155,
        detalhes: {
          antes: { representante: 'Hugo', percentual: 3 },
          depois: { representante: 'Hugo', percentual: 4.5 },
        },
      },
    ])
    .quando('GET /comissoes/pagamentos', [])
    .quando('POST /comissoes/pagamentos', { id: 'pg' })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Controle de Comissões', () => {
  it('totais, histórico e pagamento em lote de um representante', async () => {
    renderTela(<ComissoesPage />)
    expect(await screen.findByText('R$ 1.842,50')).toBeTruthy()
    expect(screen.getByText('32 vendas')).toBeTruthy()
    expect(
      screen.getByText('Alterou o percentual do pedido #000155 de 3,00% para 4,50%'),
    ).toBeTruthy()

    fireEvent.click(screen.getByLabelText('Selecionar comissão do pedido #000155'))
    fireEvent.click(screen.getByLabelText('Selecionar comissão do pedido #000156'))
    // Outro representante não entra no mesmo pagamento; comissão paga nem tem caixa
    fireEvent.click(screen.getByLabelText('Selecionar comissão do pedido #000157'))
    expect(screen.getByText(/um representante por vez/)).toBeTruthy()
    expect(screen.queryByLabelText('Selecionar comissão do pedido #000158')).toBeNull()
    expect(screen.getAllByText('R$ 4,71').length).toBeGreaterThan(0)

    fireEvent.click(screen.getByRole('button', { name: 'Confirmar pagamento' }))
    await waitFor(() => expect(fake.feitas('POST', '/comissoes/pagamentos')).toHaveLength(1))
    expect(fake.feitas('POST', '/comissoes/pagamentos')[0].data).toMatchObject({
      representanteId: 'r1',
      comissaoIds: ['k1', 'k2'],
      formaPagamento: 'PIX',
    })
  })

  it('financeiro também vê o botão de estorno', async () => {
    logar({ ...USUARIO, papel: 'ADMINISTRATIVO' })
    fake.quando('GET /comissoes/pagamentos', [
      {
        id: 'pg',
        data: '2026-11-03',
        valorTotal: 14.85,
        formaPagamento: 'PIX',
        observacoes: null,
        representante: { nome: 'Hugo' },
        registradoPor: 'Ana',
        estornadoEm: null,
        estornadoPor: null,
        motivoEstorno: null,
        itens: [{ id: 'i', pedidoNumero: 167, valor: 14.85 }],
      },
    ])
    renderTela(<ComissoesPage />)
    fireEvent.click(await screen.findByRole('tab', { name: 'Pagamentos' }))
    expect(await screen.findByText(/registrado por Ana/)).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Estornar' })).toBeTruthy()
  })

  it('visão por representante soma geradas, pagas e pendentes e abre as comissões dele', async () => {
    renderTela(<ComissoesPage />)
    await screen.findByText('R$ 1.842,50')
    fireEvent.click(screen.getByRole('tab', { name: 'Representantes' }))
    const hugo = screen.getByText('Hugo', { selector: 'td' }).closest('tr')!
    // Hugo: 3 + 1,71 pendentes e 3 pago
    expect(hugo.textContent).toMatch(/R\$\s7,71/)
    expect(hugo.textContent).toMatch(/R\$\s4,71/)
    expect(screen.getByText('Valderir', { selector: 'td' })).toBeTruthy()

    fireEvent.click(within(hugo).getByRole('button', { name: 'Ver comissões' }))
    expect(await screen.findByLabelText('Selecionar comissão do pedido #000155')).toBeTruthy()
    await waitFor(() =>
      expect(fake.feitas('GET', '/comissoes').some((r) => r.params?.representanteId === 'r1')).toBe(
        true,
      ),
    )
  })
})
