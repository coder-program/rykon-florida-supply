import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { api } from '../lib/api'
import { apiFalsa, ErroApi } from '../test/api-falsa'
import { logar, renderTela, USUARIO } from '../test/render'
import { ComissaoPedido } from './ComissaoPedido'

const comissao = (extra: object = {}) => ({
  id: 'k1',
  pedidoId: 'p1',
  pedidoNumero: 155,
  dataVenda: '2026-10-29T15:00:00Z',
  statusPedido: 'APROVADO',
  statusPagamentoPedido: 'PAGO',
  cliente: 'Cliente Avulso',
  valorVenda: 200,
  representante: { id: 'r1', nome: 'Hugo', papel: 'REVENDEDOR', tambemMotorista: true },
  percentual: 4.5,
  valor: 9,
  valorAtual: 9,
  status: 'PENDENTE',
  pagamentoId: null,
  dataPagamento: null,
  formaPagamento: null,
  ...extra,
})

let fake: ReturnType<typeof apiFalsa>
beforeEach(() => {
  logar()
  fake = apiFalsa(api)
    .quando('GET /comissoes/representantes', [
      { id: 'r1', nome: 'Hugo', papel: 'REVENDEDOR', tambemMotorista: true },
      { id: 'r2', nome: 'Valderir', papel: 'VENDEDOR' },
      { id: 'r3', nome: 'Zé', papel: 'OUTRO' },
    ])
    .quando('PUT /comissoes/pedido/:id', {})
    .quando('POST /comissoes/pagamentos', {})
    .quando('POST /comissoes/pagamentos/:id/estornar', {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const selects = () => screen.getAllByRole('combobox') as HTMLSelectElement[]

describe('Comissão no detalhe do pedido', () => {
  it('pedido sem comissão: vincula com percentual "Outro" e valida', async () => {
    fake.quando('GET /comissoes/pedido/:id', { comissao: null, historico: [] })
    renderTela(<ComissaoPedido pedidoId="p1" valorVenda={200} />)
    expect(await screen.findByText('Valderir (vendedor)')).toBeTruthy()
    expect(screen.getByText('Hugo (motorista comercial)')).toBeTruthy()
    expect(screen.getByText('Zé (OUTRO)')).toBeTruthy()

    fireEvent.change(selects()[0], { target: { value: 'r2' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Outro' }))
    expect(screen.getByText('Informe um percentual de comissão entre 0 e 100.')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('Ex.: 4,5'), { target: { value: '2,5' } })
    expect(screen.getByText('R$ 5,00')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Vincular comissão' }))
    await waitFor(() => expect(fake.feitas('PUT', '/comissoes/pedido/p1')).toHaveLength(1))
    expect(fake.feitas('PUT', '/comissoes/pedido/p1')[0].data).toEqual({
      representanteId: 'r2',
      percentual: 2.5,
    })

    // Voltar para "Sem comissão" limpa o percentual
    fireEvent.change(selects()[0], { target: { value: '' } })
    expect(screen.queryByRole('radio', { name: '3%' })).toBeNull()
  })

  it('supervisor vincula comissão em valor fixo (R$)', async () => {
    logar({ ...USUARIO, papel: 'SUPERVISOR' })
    fake.quando('GET /comissoes/pedido/:id', { comissao: null, historico: [] })
    renderTela(<ComissaoPedido pedidoId="p1" valorVenda={200} />)
    await screen.findByText('Valderir (vendedor)')
    fireEvent.change(selects()[0], { target: { value: 'r1' } })
    fireEvent.click(screen.getByRole('radio', { name: 'Valor fixo (R$)' }))
    expect(screen.queryByRole('radio', { name: '3%' })).toBeNull()
    expect(screen.getByText('Informe o valor fixo da comissão em reais.')).toBeTruthy()
    fireEvent.change(screen.getByPlaceholderText('Ex.: 25,00'), { target: { value: '25,5' } })
    expect(screen.getByText('R$ 25,50')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Vincular comissão' }))
    await waitFor(() => expect(fake.feitas('PUT', '/comissoes/pedido/p1')).toHaveLength(1))
    expect(fake.feitas('PUT', '/comissoes/pedido/p1')[0].data).toEqual({
      representanteId: 'r1',
      valorFixo: 25.5,
    })
  })

  it('comissão fixa já vinculada aparece com o valor e o histórico', async () => {
    fake.quando('GET /comissoes/pedido/:id', {
      comissao: comissao({ percentual: 0, valorFixo: 30, valor: 30, valorAtual: 30 }),
      historico: [
        {
          id: 'h',
          acao: 'ALTERAR_COMISSAO',
          data: '2026-11-09T13:24:00Z',
          usuario: 'Cesar',
          detalhes: {
            antes: { representante: 'Hugo', percentual: 4.5, valorFixo: null },
            depois: { representante: 'Hugo', percentual: 0, valorFixo: 30 },
          },
        },
      ],
    })
    renderTela(<ComissaoPedido pedidoId="p1" valorVenda={200} />)
    expect(await screen.findByText(/R\$\s30,00 \(fixo\)/, { selector: 'dd' })).toBeTruthy()
    expect(screen.getByText(/Alterou a comissão de 4,50% para R\$\s30,00 \(fixo\)/)).toBeTruthy()
    expect(screen.getByRole('radio', { name: 'Valor fixo (R$)' })).toHaveProperty('checked', true)
    expect(screen.getByPlaceholderText('Ex.: 25,00')).toHaveProperty('value', '30,00')
  })

  it('pendente: administrador edita e registra o pagamento', async () => {
    fake.quando('GET /comissoes/pedido/:id', {
      comissao: comissao(),
      historico: [
        {
          id: 'h',
          acao: 'VINCULAR_COMISSAO',
          data: '2026-11-09T13:24:00Z',
          usuario: null,
          detalhes: { depois: { representante: 'Hugo', percentual: 4.5 } },
        },
      ],
    })
    renderTela(<ComissaoPedido pedidoId="p1" valorVenda={200} />)
    expect(await screen.findByText('Motorista comercial')).toBeTruthy()
    expect(screen.getByText('Sistema')).toBeTruthy()
    // 4,5% não é 3/4/5: abre como "Outro"
    expect((screen.getByRole('radio', { name: 'Outro' }) as HTMLInputElement).checked).toBe(true)
    fireEvent.click(screen.getByRole('radio', { name: '5%' }))
    fireEvent.click(screen.getByRole('button', { name: 'Salvar alterações' }))
    await waitFor(() =>
      expect(fake.feitas('PUT', '/comissoes/pedido/p1')[0]?.data).toEqual({
        representanteId: 'r1',
        percentual: 5,
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: /Confirmar pagamento de R\$\s9,00/ }))
    await waitFor(() =>
      expect(fake.feitas('POST', '/comissoes/pagamentos')[0]?.data).toMatchObject({
        representanteId: 'r1',
        comissaoIds: ['k1'],
        formaPagamento: 'PIX',
      }),
    )
  })

  it('financeiro edita comissão já vinculada; erro da API aparece', async () => {
    logar({ ...USUARIO, papel: 'ADMINISTRATIVO' })
    fake
      .quando('GET /comissoes/pedido/:id', { comissao: comissao(), historico: [] })
      .quando('POST /comissoes/pagamentos', new ErroApi(409, ['Já paga', 'por outra pessoa']))
    renderTela(<ComissaoPedido pedidoId="p1" valorVenda={200} />)
    expect(await screen.findByRole('button', { name: 'Salvar alterações' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Confirmar pagamento/ }))
    expect(await screen.findByText('Já paga por outra pessoa')).toBeTruthy()
  })

  it('aguardando aprovação não pode ser paga', async () => {
    fake.quando('GET /comissoes/pedido/:id', {
      comissao: comissao({ status: 'AGUARDANDO_APROVACAO' }),
      historico: [],
    })
    renderTela(<ComissaoPedido pedidoId="p1" valorVenda={200} />)
    expect(
      await screen.findByText(/só pode ser paga depois que o pedido for aprovado/),
    ).toBeTruthy()
  })

  it('paga e depois alterada: aviso de ajuste e estorno pelo administrador', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValueOnce('  ').mockReturnValue(' erro ')
    fake.quando('GET /comissoes/pedido/:id', {
      comissao: comissao({
        status: 'AJUSTE_NECESSARIO',
        pagamentoId: 'pg1',
        dataPagamento: '2026-11-03T12:00:00Z',
        formaPagamento: 'PIX',
        valorAtual: 7,
      }),
      historico: [],
    })
    renderTela(<ComissaoPedido pedidoId="p1" valorVenda={200} />)
    expect(await screen.findByText(/comissão atual: R\$\s7,00/)).toBeTruthy()
    expect(screen.getByText(/Estorne o pagamento para corrigir/)).toBeTruthy()
    // Motivo em branco não estorna
    fireEvent.click(screen.getByRole('button', { name: 'Estornar pagamento' }))
    expect(fake.feitas('POST', '/comissoes/pagamentos/pg1/estornar')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Estornar pagamento' }))
    await waitFor(() =>
      expect(fake.feitas('POST', '/comissoes/pagamentos/pg1/estornar')[0]?.data).toEqual({
        motivo: 'erro',
      }),
    )
    expect(prompt).toHaveBeenCalledTimes(2)
  })

  it('paga sem data nem forma registradas', async () => {
    logar({ ...USUARIO, papel: 'ADMINISTRATIVO' })
    fake.quando('GET /comissoes/pedido/:id', {
      comissao: comissao({ status: 'PAGA', pagamentoId: 'pg1' }),
      historico: [],
    })
    renderTela(<ComissaoPedido pedidoId="p1" valorVenda={200} />)
    expect(await screen.findByText(/Comissão já paga em —/)).toBeTruthy()
    // Financeiro também estorna
    expect(screen.getByRole('button', { name: 'Estornar pagamento' })).toBeTruthy()
  })
})
