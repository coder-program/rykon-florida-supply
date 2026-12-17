import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor } from '@testing-library/react'
import { api } from '../lib/api'
import { apiFalsa } from '../test/api-falsa'
import { apiCompleta, pedido } from '../test/dados'
import { logar, renderTela } from '../test/render'
import { FinanceiroPage } from './FinanceiroPage'

const doc = vi.hoisted(() => ({ salvos: [] as string[], tabela: vi.fn() }))
// Foto do comprovante: o jsdom não desenha imagem
vi.mock('../components/MarcarEntregueModal', async (original) => ({
  ...(await original<object>()),
  comprimirFoto: async () => 'data:image/jpeg;base64,AA',
}))
vi.mock('jspdf', () => ({
  jsPDF: class {
    setFontSize() {}
    text() {}
    save(nome: string) {
      doc.salvos.push(nome)
    }
  },
}))
vi.mock('jspdf-autotable', () => ({ default: doc.tabela }))
vi.mock('exceljs', () => ({
  default: {
    Workbook: class {
      xlsx = { writeBuffer: async () => new ArrayBuffer(1) }
      addWorksheet() {
        return { columns: [], addRows: vi.fn() }
      }
    },
  },
}))

let fake: ReturnType<typeof apiFalsa>
let baixados: string[]
beforeEach(() => {
  logar()
  fake = apiCompleta(apiFalsa(api))
  doc.salvos = []
  doc.tabela.mockClear()
  baixados = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    baixados.push(this.download)
  })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

const linhas = () =>
  screen.queryAllByText(/^#0001\d\d$/, { selector: 'p.font-mono' }).map((p) => p.textContent)
const combos = () => screen.getAllByRole('combobox')

describe('Financeiro', () => {
  it('lista, detalhes, busca, filtros, exportação e reabrir', async () => {
    fake.quando('POST /financeiro/reabrir/:id', {})
    renderTela(<FinanceiroPage />)
    expect(await screen.findByText('Recebido (Este mês)')).toBeTruthy()
    // Cards na ordem pedida pelo cliente
    const cards = [
      'Recebido (Este mês)',
      'A vencer (7 dias)',
      'Vencidos',
      'Em aberto',
      'Total a receber',
    ]
    const posicoes = cards.map((t) => {
      const el = screen.getByText(t, { selector: 'p' })
      return [...document.querySelectorAll('p')].indexOf(el as HTMLParagraphElement)
    })
    expect([...posicoes].sort((a, b) => a - b)).toEqual(posicoes)
    expect(screen.getByText(/R\$\s450,00/)).toBeTruthy()
    await waitFor(() => expect(linhas()).toEqual(['#000181', '#000182', '#000183']))
    expect(screen.getByText('3 registro(s)')).toBeTruthy()
    expect(screen.getAllByText('Pago parcialmente').length).toBeGreaterThan(1)
    expect(screen.getAllByText('A vencer (7d)').length).toBeGreaterThan(1)

    fireEvent.click(screen.getAllByRole('button', { name: 'Ver detalhes' })[0])
    expect(screen.getByText('"Enviar recibo"')).toBeTruthy()
    expect(screen.getByText('✅ Sim')).toBeTruthy()
    expect(screen.getByText('(11) 99999-8888')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Ocultar detalhes' }))
    expect(screen.queryByText('"Enviar recibo"')).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: /Excel/ }))
    await waitFor(() => expect(baixados[0]).toMatch(/^financeiro-.*\.xlsx$/))
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }))
    expect(doc.salvos[0]).toMatch(/\.pdf$/)
    expect(doc.tabela.mock.calls[0][1].body[2][5]).toBe('Vencido (pago parcialmente)')

    // Estorno pede o motivo; em branco não estorna
    const confirmar = vi
      .spyOn(window, 'prompt')
      .mockReturnValueOnce('  ')
      .mockReturnValue(' pago errado ')
    fireEvent.click(screen.getAllByRole('button', { name: 'Reabrir' })[0])
    expect(fake.feitas('POST', '/financeiro/reabrir/p2')).toHaveLength(0)
    fireEvent.click(screen.getAllByRole('button', { name: 'Reabrir' })[1])
    await waitFor(() => expect(fake.feitas('POST', '/financeiro/reabrir/p2')).toHaveLength(1))
    expect(fake.feitas('POST', '/financeiro/reabrir/p2')[0].data).toEqual({ motivo: 'pago errado' })
    fireEvent.click(screen.getAllByRole('button', { name: 'Reabrir' })[0])
    await waitFor(() => expect(fake.feitas('POST', '/financeiro/reabrir/p2')).toHaveLength(2))
    expect(confirmar).toHaveBeenCalledTimes(3)

    fireEvent.click(screen.getAllByRole('button', { name: 'Pago' })[0])
    expect(
      await screen.findByText(/Registrar pagamento · #000181/, { selector: 'h2' }),
    ).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Pago' }).at(-1)!)
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))

    const busca = screen.getByLabelText('Pesquisar')
    fireEvent.change(busca, { target: { value: ' VALE ' } })
    expect(linhas()).toHaveLength(3)
    fireEvent.change(busca, { target: { value: '000182' } })
    expect(linhas()).toEqual(['#000182'])
    fireEvent.change(busca, { target: { value: 'ninguém' } })
    expect(screen.getAllByText('Nenhuma conta encontrada')).toHaveLength(2)
    expect((screen.getByRole('button', { name: /Excel/ }) as HTMLButtonElement).disabled).toBe(true)
    fireEvent.change(busca, { target: { value: '' } })

    fireEvent.change(combos()[0], { target: { value: 'Cesar' } })
    expect(linhas()).toHaveLength(3)
    fireEvent.change(screen.getByLabelText('Vencimento de'), { target: { value: '2026-11-25' } })
    expect(linhas()).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('Vencimento de'), { target: { value: '2026-11-01' } })
    fireEvent.change(screen.getByLabelText('Vencimento até'), { target: { value: '2026-11-10' } })
    expect(linhas()).toHaveLength(0)
    fireEvent.change(screen.getByLabelText('Vencimento até'), { target: { value: '2026-11-30' } })
    expect(linhas()).toHaveLength(3)

    fireEvent.change(combos()[1], { target: { value: 'VENCIDO' } })
    fireEvent.change(combos()[2], { target: { value: 'PIX' } })
    await waitFor(() =>
      expect(fake.feitas('GET', '/financeiro/contas-a-receber').at(-1)?.params).toEqual({
        situacao: 'VENCIDO',
        formaPagamento: 'PIX',
      }),
    )
    for (const nome of ['Hoje', 'Últimos 7d', 'Últimos 30d']) {
      fireEvent.click(screen.getByRole('button', { name: nome }))
      expect(await screen.findByText(`Recebido (${nome})`)).toBeTruthy()
    }
  })

  it('contas incompletas, supervisor e resumo vazio', async () => {
    logar({ id: 'v1', nome: 'Cesar', email: 'c@x', papel: 'SUPERVISOR' })
    fake.quando('GET /financeiro/resumo', {})
    fake.quando('GET /financeiro/contas-a-receber', [
      {
        ...pedido({
          id: 'q1',
          numero: 190,
          statusPagamento: 'PAGO',
          descontoValor: 5,
          valorFrete: 0,
          necessitaNF: false,
          condicaoNegociada: '2x',
          observacoes: null,
          cliente: { razaoSocialOuNome: 'Sem fantasia', telefone: null },
        }),
        situacaoCalculada: 'PAGO',
      },
      {
        id: 'q2',
        numero: undefined,
        situacaoCalculada: 'ESTRANHA',
        formaPagamento: 'OUTRA',
        totalFinal: 7,
        data: '2026-11-10T00:00:00Z',
        dataVencimento: null,
        vendedor: null,
      },
    ])
    renderTela(<FinanceiroPage />)
    expect(await screen.findByText('Sem fantasia', { selector: 'p.font-medium' })).toBeTruthy()
    expect(screen.getAllByText('0 pedido(s)')).toHaveLength(5)
    expect(screen.getAllByText('OUTRA').length).toBe(2)
    expect(screen.getByText('—')).toBeTruthy()
    // Supervisor tem acesso de administrador: reabrir no celular e na tabela
    expect(screen.getAllByRole('button', { name: 'Reabrir' })).toHaveLength(2)
    fireEvent.click(screen.getAllByRole('button', { name: 'Ver detalhes' })[0])
    expect(screen.getByText('2x')).toBeTruthy()
    expect(screen.getByText('Não')).toBeTruthy()
    expect(screen.queryByText(/Frete:/)).toBeNull()
    expect(screen.getByText(/Desconto:/)).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Vencimento de'), { target: { value: '2026-11-01' } })
    expect(linhas()).toEqual(['#000190'])
    fireEvent.change(screen.getByLabelText('Vencimento de'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Vencimento até'), { target: { value: '2026-11-30' } })
    expect(linhas()).toEqual(['#000190'])
    fireEvent.change(screen.getByLabelText('Vencimento até'), { target: { value: '' } })
    fireEvent.change(screen.getByLabelText('Pesquisar'), { target: { value: '190' } })
    expect(linhas()).toEqual(['#000190'])

    fireEvent.click(screen.getByRole('button', { name: /PDF/ }))
    fireEvent.click(screen.getByRole('button', { name: /Excel/ }))
    await waitFor(() => expect(baixados).toHaveLength(1))
    fireEvent.change(screen.getByLabelText('Pesquisar'), { target: { value: '' } })
    fireEvent.click(screen.getByRole('button', { name: /PDF/ }))
    const corpo = doc.tabela.mock.calls[1][1].body
    expect(corpo[1].slice(0, 6)).toEqual(['#000000', '', '', 'OUTRA', '', 'ESTRANHA'])
  })
})

describe('Financeiro em abas', () => {
  const total = (valor: number, quantidade = 1) => ({ valor, quantidade })
  const parcela = {
    id: 'pc1',
    despesaId: 'd1',
    descricao: 'Aluguel do galpão',
    numero: 1,
    totalParcelas: 3,
    valor: 2500,
    vencimento: '2026-12-10T15:00:00Z',
    pagoEm: null,
    formaPagamento: null,
    comprovanteUrl: null,
    pagoPor: null,
    situacao: 'A_VENCER',
    categoria: { id: 'c1', nome: 'Aluguel' },
    centroCusto: null,
    fornecedor: { id: 'f1', nome: 'Imobiliária Central' },
    responsavel: 'Duda',
  }

  it('supervisor vê Contas a Receber e Comissões, sem as outras abas', async () => {
    logar({ id: 's', nome: 'Sup', email: 's@x', papel: 'SUPERVISOR' })
    renderTela(<FinanceiroPage />, { rota: '/?aba=pagar' })
    expect(await screen.findByText('Pedidos, cobranças e recebimentos')).toBeTruthy()
    expect(screen.queryByRole('button', { name: /Contas a Pagar/ })).toBeNull()
    expect(screen.getByRole('button', { name: /Comissões/ })).toBeTruthy()
    expect(fake.feitas('GET', '/financeiro/contas-a-pagar')).toHaveLength(0)
  })

  it('conta a pagar: lista, paga a parcela e o fluxo mostra saldo inicial e final', async () => {
    fake
      .quando('GET /financeiro/contas-a-pagar', {
        parcelas: [parcela],
        comprasEstoque: [],
        resumo: {
          total: total(2500),
          pago: total(0, 0),
          pendente: total(2500),
          vencido: total(0, 0),
          proximos7dias: total(0, 0),
          comprasEstoque: total(0, 0),
        },
      })
      .quando('GET /financeiro/categorias-despesa', [{ id: 'c1', nome: 'Aluguel', ativo: true }])
      .quando('GET /financeiro/centros-custo', [])
      .quando('GET /fornecedores', [])
      .quando('POST /financeiro/parcelas/:id/pagar', { ok: true })
      .quando('GET /financeiro/fluxo-caixa', {
        saldoInicial: 100,
        entradas: 1000,
        saidas: 570,
        saldo: 430,
        saldoFinal: 530,
        porDia: [],
        porOrigem: [],
        saidasPorCategoria: [],
        movimentos: [],
      })
    renderTela(<FinanceiroPage />)

    fireEvent.click(await screen.findByRole('button', { name: /Contas a Pagar/ }))
    expect(await screen.findByText('Aluguel do galpão (1/3)')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Pagar' }))
    const comprovante = screen.getByText(/Comprovante/, { selector: 'label' })
    fireEvent.change(comprovante.querySelector('input')!, {
      target: { files: [new File(['x'], 'comprovante.jpg', { type: 'image/jpeg' })] },
    })
    const confirmar = screen.getByRole('button', { name: /Confirmar pagamento de/ })
    await waitFor(() => expect((confirmar as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(confirmar)
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/parcelas/pc1/pagar')).toHaveLength(1),
    )
    expect(fake.feitas('POST', '/financeiro/parcelas/pc1/pagar')[0].data).toMatchObject({
      formaPagamento: 'PIX',
      comprovante: 'data:image/jpeg;base64,AA',
    })

    fireEvent.click(screen.getByRole('button', { name: /Fluxo de Caixa/ }))
    expect(await screen.findByText('R$ 530,00')).toBeTruthy()
    expect(screen.getByText('R$ 100,00')).toBeTruthy()
  })
})
