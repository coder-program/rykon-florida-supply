import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { api } from '../../lib/api'
import { apiFalsa, ErroApi } from '../../test/api-falsa'
import { logar, renderTela } from '../../test/render'
import { DespesaModal } from './DespesaModal'
import { DespesaDetalheModal } from './DespesaDetalheModal'
import { CadastrosModal } from './CadastrosModal'
import { ContasPagarAba } from './ContasPagarAba'
import { GastosAba } from './GastosAba'
import { FluxoCaixaAba } from './FluxoCaixaAba'
import { ResumoAba } from './ResumoAba'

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

/** Campo pelo texto do rótulo (os rótulos do projeto não usam htmlFor) */
function campo(rotulo: string | RegExp, dentro: HTMLElement = document.body) {
  const label = within(dentro).getByText(rotulo, { selector: 'label' })
  return label.parentElement!.querySelector('input, select') as HTMLInputElement
}
const digitar = (el: HTMLElement, valor: string) =>
  fireEvent.change(el, { target: { value: valor } })

const total = (valor: number, quantidade = 1) => ({ valor, quantidade })
const parcela = (extra: object = {}) => ({
  id: 'pc1',
  despesaId: 'd1',
  descricao: 'Aluguel do galpão',
  numero: 1,
  totalParcelas: 1,
  valor: 2500,
  vencimento: '2026-12-10T15:00:00Z',
  pagoEm: null,
  formaPagamento: null,
  comprovanteUrl: null,
  pagoPor: null,
  situacao: 'A_VENCER',
  categoria: { id: 'c1', nome: 'Aluguel' },
  centroCusto: { id: 'cc1', nome: 'Administrativo' },
  fornecedor: { id: 'f1', nome: 'Imobiliária Central' },
  responsavel: 'Duda',
  ...extra,
})

let fake: ReturnType<typeof apiFalsa>
let baixados: string[]
beforeEach(() => {
  logar()
  baixados = []
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (
    this: HTMLAnchorElement,
  ) {
    baixados.push(this.download)
  })
  URL.createObjectURL = vi.fn(() => 'blob:x')
  URL.revokeObjectURL = vi.fn()
  fake = apiFalsa(api)
    .quando('GET /financeiro/categorias-despesa', [
      { id: 'c1', nome: 'Aluguel', ativo: true },
      { id: 'c2', nome: 'Antiga', ativo: false },
    ])
    .quando('GET /financeiro/centros-custo', [{ id: 'cc1', nome: 'Administrativo', ativo: true }])
    .quando('GET /fornecedores', [{ id: 'f1', nome: 'Imobiliária Central' }])
    .quando('POST /financeiro/despesas', { id: 'novo' })
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Nova conta e gasto', () => {
  async function preencherDados() {
    await screen.findByRole('option', { name: 'Aluguel' })
    digitar(campo('Descrição *'), 'Aluguel do galpão')
    digitar(campo('Categoria *'), 'c1')
    digitar(campo('Centro de custo'), 'cc1')
    digitar(campo('Fornecedor'), 'f1')
    digitar(campo('Responsável'), 'Duda')
    digitar(campo('Observação'), 'Contrato anual')
  }

  it('parcelada divide o total e permite ajustar uma parcela', async () => {
    const onClose = vi.fn()
    renderTela(<DespesaModal modo="conta" onClose={onClose} />)
    // Categoria inativa não aparece para conta nova
    await preencherDados()
    expect(screen.queryByRole('option', { name: 'Antiga' })).toBeNull()
    expect(screen.getByText('Informe o valor e o vencimento de cada parcela.')).toBeTruthy()

    fireEvent.click(screen.getByRole('radio', { name: 'Parcelada' }))
    digitar(campo('Valor total *'), '30000')
    digitar(campo('Nº de parcelas'), '3')
    digitar(campo('1º vencimento *'), '2026-12-10')
    expect(screen.getByText(/Soma das parcelas/)).toBeTruthy()
    digitar(screen.getByLabelText('Vencimento da parcela 3'), '2027-03-15')

    fireEvent.click(screen.getByRole('button', { name: 'Salvar conta' }))
    await waitFor(() => expect(fake.feitas('POST', '/financeiro/despesas')).toHaveLength(1))
    expect(fake.feitas('POST', '/financeiro/despesas')[0].data).toMatchObject({
      descricao: 'Aluguel do galpão',
      categoriaId: 'c1',
      centroCustoId: 'cc1',
      fornecedorId: 'f1',
      responsavel: 'Duda',
      observacao: 'Contrato anual',
      parcelas: [
        { valor: 100, vencimento: '2026-12-10' },
        { valor: 100, vencimento: '2027-01-10' },
        { valor: 100, vencimento: '2027-03-15' },
      ],
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('recorrente repete o valor mensal e mostra erro da API', async () => {
    fake.quando('POST /financeiro/despesas', new ErroApi(400, 'Categoria não encontrada'))
    renderTela(<DespesaModal modo="conta" onClose={() => {}} />)
    await preencherDados()
    fireEvent.click(screen.getByRole('radio', { name: 'Recorrente (mensal)' }))
    digitar(campo('Valor mensal *'), '10000')
    digitar(campo('Quantidade de meses'), '2')
    digitar(campo('1º vencimento *'), '2026-12-05')
    // Ajuste manual do valor de uma parcela
    const valores = screen.getAllByPlaceholderText('0,00')
    digitar(valores[valores.length - 1], '12000')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar conta' }))
    expect(await screen.findByText('Categoria não encontrada')).toBeTruthy()
    expect(fake.feitas('POST', '/financeiro/despesas')[0].data.parcelas).toEqual([
      { valor: 100, vencimento: '2026-12-05' },
      { valor: 120, vencimento: '2027-01-05' },
    ])
    fireEvent.click(screen.getByRole('button', { name: 'Cancelar' }))
  })

  it('gasto já pago vai com o pagamento; foto que não abre mostra aviso', async () => {
    renderTela(<DespesaModal modo="gasto" onClose={() => {}} />)
    await preencherDados()
    digitar(campo('Valor pago *'), '17970')
    digitar(campo('Data do pagamento *'), '2026-12-01')
    digitar(campo('Forma de pagamento *'), 'DINHEIRO')
    // Arquivo que o navegador não consegue abrir como imagem
    URL.createObjectURL = vi.fn(() => {
      throw new Error('não é imagem')
    })
    fireEvent.change(campo(/Comprovante/), {
      target: { files: [new File(['x'], 'nota.pdf', { type: 'application/pdf' })] },
    })
    expect(await screen.findByText(/Não foi possível ler a imagem/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Lançar gasto' }))
    await waitFor(() => expect(fake.feitas('POST', '/financeiro/despesas')).toHaveLength(1))
    expect(fake.feitas('POST', '/financeiro/despesas')[0].data).toMatchObject({
      parcelas: [{ valor: 179.7, vencimento: '2026-12-01' }],
      pagamento: { data: '2026-12-01', formaPagamento: 'DINHEIRO' },
    })
  })
})

describe('Detalhe da conta', () => {
  const detalhe = {
    id: 'd1',
    descricao: 'Aluguel do galpão',
    categoriaId: 'c2',
    centroCustoId: null,
    fornecedorId: null,
    responsavel: null,
    observacao: 'Contrato anual',
    categoria: { nome: 'Antiga' },
    centroCusto: null,
    fornecedor: null,
    registradoPor: 'Ana',
    criadoEm: '2026-12-01T12:00:00Z',
    parcelas: [
      {
        id: 'p1',
        numero: 1,
        valor: 100,
        vencimento: '2026-12-01T15:00:00Z',
        pagoEm: '2026-12-01T15:00:00Z',
        formaPagamento: 'PIX',
        comprovanteUrl: '/uploads/comprovantes/a.jpg',
        pagoPor: 'Ana',
        situacao: 'PAGA',
      },
      {
        id: 'p2',
        numero: 2,
        valor: 100,
        vencimento: '2027-01-01T15:00:00Z',
        pagoEm: null,
        formaPagamento: null,
        comprovanteUrl: null,
        pagoPor: null,
        situacao: 'A_VENCER',
      },
    ],
    historico: [
      {
        id: 'h1',
        acao: 'CRIAR_CONTA_PAGAR',
        data: '2026-12-01T12:00:00Z',
        usuario: 'Ana',
        detalhes: {},
      },
      {
        id: 'h2',
        acao: 'ESTORNAR_PARCELA_CONTA',
        data: '2026-12-02T12:00:00Z',
        usuario: null,
        detalhes: { parcela: 1, valor: 100, motivo: 'pago em duplicidade' },
      },
      { id: 'h3', acao: 'OUTRA', data: '2026-12-02T12:00:00Z', usuario: 'Ana', detalhes: null },
    ],
  }

  beforeEach(() => {
    fake
      .quando('GET /financeiro/despesas/:id', detalhe)
      .quando('PUT /financeiro/despesas/:id', {})
      .quando('PATCH /financeiro/parcelas/:id', {})
      .quando('POST /financeiro/parcelas/:id/estornar', {})
      .quando('POST /financeiro/parcelas/:id/pagar', {})
  })

  it('mostra parcelas e histórico; edita, altera parcela, estorna e paga', async () => {
    vi.spyOn(window, 'prompt').mockReturnValue(' pago em duplicidade ')
    renderTela(<DespesaDetalheModal id="d1" onClose={() => {}} />)
    expect(await screen.findByText('Cadastrou a conta')).toBeTruthy()
    expect(screen.getByText(/Estornou o pagamento da parcela 1 .*pago em duplicidade/)).toBeTruthy()
    expect(screen.getByText('OUTRA')).toBeTruthy()
    expect(screen.getByText('ver comprovante')).toBeTruthy()
    // Tem parcela paga: não pode excluir
    expect(screen.queryByRole('button', { name: 'Excluir' })).toBeNull()

    fireEvent.click(screen.getByRole('button', { name: 'Editar' }))
    // A categoria inativa que a conta já usa continua na lista
    expect(await screen.findByRole('option', { name: 'Antiga' })).toBeTruthy()
    digitar(campo('Descrição *'), 'Aluguel novo')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(fake.feitas('PUT', '/financeiro/despesas/d1')).toHaveLength(1))
    expect(fake.feitas('PUT', '/financeiro/despesas/d1')[0].data).toMatchObject({
      descricao: 'Aluguel novo',
      categoriaId: 'c2',
      centroCustoId: null,
    })

    fireEvent.click(await screen.findByRole('button', { name: 'Alterar' }))
    digitar(campo('Vencimento'), '2027-01-20')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() => expect(fake.feitas('PATCH', '/financeiro/parcelas/p2')).toHaveLength(1))
    expect(fake.feitas('PATCH', '/financeiro/parcelas/p2')[0].data).toEqual({
      valor: 100,
      vencimento: '2027-01-20',
    })

    fireEvent.click(screen.getByRole('button', { name: 'Estornar' }))
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/parcelas/p1/estornar')[0]?.data).toEqual({
        motivo: 'pago em duplicidade',
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Pagar' }))
    fireEvent.click(await screen.findByRole('button', { name: /Confirmar pagamento de/ }))
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/parcelas/p2/pagar')).toHaveLength(1),
    )
  })

  it('conta sem parcela paga pode ser excluída; erro aparece na tela', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true)
    fake
      .quando('GET /financeiro/despesas/:id', {
        ...detalhe,
        parcelas: [detalhe.parcelas[1]],
        historico: [],
      })
      .quando('DELETE /financeiro/despesas/:id', new ErroApi(400, ['Não deu', 'tente de novo']))
    const onClose = vi.fn()
    renderTela(<DespesaDetalheModal id="d1" onClose={onClose} />)
    fireEvent.click(await screen.findByRole('button', { name: 'Excluir' }))
    expect(await screen.findByText('Não deu tente de novo')).toBeTruthy()

    fake.quando('DELETE /financeiro/despesas/:id', { ok: true })
    fireEvent.click(screen.getByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })
})

describe('Categorias e centros de custo', () => {
  it('cria, renomeia e desativa', async () => {
    fake
      .quando('POST /financeiro/categorias-despesa', {})
      .quando('PUT /financeiro/categorias-despesa/:id', {})
      .quando('POST /financeiro/centros-custo', new ErroApi(409, 'Já existe "Administrativo"'))
    renderTela(<CadastrosModal open onClose={() => {}} />)
    await screen.findByText('Aluguel')

    digitar(screen.getByLabelText('Nome do novo cadastro em Categorias'), ' Frete ')
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar' })[0])
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/categorias-despesa')[0]?.data).toEqual({
        nome: 'Frete',
      }),
    )

    fireEvent.click(screen.getAllByRole('button', { name: 'Renomear' })[0])
    digitar(screen.getByLabelText('Novo nome de Aluguel'), 'Aluguel galpão')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar' }))
    await waitFor(() =>
      expect(fake.feitas('PUT', '/financeiro/categorias-despesa/c1')[0]?.data).toMatchObject({
        nome: 'Aluguel galpão',
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: 'Reativar' }))
    await waitFor(() =>
      expect(fake.feitas('PUT', '/financeiro/categorias-despesa/c2')[0]?.data).toEqual({
        nome: 'Antiga',
        ativo: true,
      }),
    )

    digitar(screen.getByLabelText('Nome do novo cadastro em Centros de custo'), 'Administrativo')
    fireEvent.click(screen.getAllByRole('button', { name: 'Adicionar' })[1])
    expect(await screen.findByText('Já existe "Administrativo"')).toBeTruthy()
  })
})

describe('Abas do financeiro', () => {
  it('contas a pagar: cards, filtros, compras de estoque e exportação', async () => {
    fake.quando('GET /financeiro/contas-a-pagar', {
      parcelas: [
        parcela({ situacao: 'VENCIDA' }),
        parcela({
          id: 'pc2',
          numero: 2,
          totalParcelas: 2,
          pagoEm: '2026-12-02T15:00:00Z',
          formaPagamento: 'PIX',
          situacao: 'PAGA',
          fornecedor: null,
          centroCusto: null,
          responsavel: null,
        }),
      ],
      comprasEstoque: [
        { id: 'e1', fornecedor: 'CEAGESP', data: '2026-11-30T12:00:00Z', valor: 5120 },
      ],
      resumo: {
        total: total(5000, 2),
        pago: total(2500),
        pendente: total(0, 0),
        vencido: total(3680, 3),
        proximos7dias: total(0, 0),
        comprasEstoque: total(5120),
      },
    })
    renderTela(<ContasPagarAba />)
    expect(await screen.findByText('R$ 3.680,00')).toBeTruthy()
    expect(screen.getByText('CEAGESP')).toBeTruthy()
    expect(screen.getByText(/compra\(s\) de estoque ainda sem pagamento/)).toBeTruthy()

    digitar(campo('Status'), 'PAGA')
    await waitFor(() =>
      expect(fake.feitas('GET', '/financeiro/contas-a-pagar').at(-1)?.params).toMatchObject({
        situacao: 'PAGA',
      }),
    )

    fireEvent.click(screen.getByRole('button', { name: /Exportar/ }))
    await waitFor(() => expect(baixados[0]).toMatch(/^contas-a-pagar-.*\.xlsx$/))

    fireEvent.click(screen.getByRole('button', { name: /Categorias/ }))
    expect(await screen.findByText('Categorias e centros de custo')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Nova conta a pagar/ }))
    expect(await screen.findByText('Nova conta a pagar', { selector: 'h2' })).toBeTruthy()
  })

  it('gastos: totais, resumos, filtros e exportação', async () => {
    fake.quando('GET /financeiro/gastos', {
      itens: [
        parcela({
          pagoEm: '2026-12-01T15:00:00Z',
          formaPagamento: 'PIX',
          comprovanteUrl: '/uploads/comprovantes/a.jpg',
          situacao: 'PAGA',
        }),
        parcela({ id: 'g2', pagoEm: '2026-12-01T15:00:00Z', centroCusto: null, responsavel: null }),
      ],
      total: 5000,
      pendente: 300,
      vencido: 200,
      porCategoria: Array.from({ length: 9 }, (_, i) => ({ nome: `Cat ${i}`, valor: 100 - i })),
      porCentroCusto: [{ nome: 'Administrativo', valor: 5000 }],
      porFormaPagamento: [{ nome: 'PIX', valor: 5000 }],
    })
    renderTela(<GastosAba />)
    expect(await screen.findByText('R$ 5.500,00')).toBeTruthy()
    // Mais de 8 categorias: o resto vira "Outros"
    expect(screen.getByText('Outros')).toBeTruthy()
    expect(screen.getByText('Ver')).toBeTruthy()

    digitar(campo('Forma de pagamento'), 'PIX')
    digitar(campo('De'), '2026-11-01')
    await waitFor(() =>
      expect(fake.feitas('GET', '/financeiro/gastos').at(-1)?.params).toMatchObject({
        formaPagamento: 'PIX',
        inicio: '2026-11-01',
      }),
    )
    fireEvent.click(screen.getByRole('button', { name: /Exportar/ }))
    await waitFor(() => expect(baixados[0]).toMatch(/^gastos-operacionais-.*\.xlsx$/))
    fireEvent.click(screen.getByRole('button', { name: /Novo gasto/ }))
    expect(await screen.findByText('Lançar gasto operacional (já pago)')).toBeTruthy()
  })

  it('gastos vazios mostram as mensagens de período sem valores', async () => {
    fake.quando('GET /financeiro/gastos', {
      itens: [],
      total: 0,
      pendente: 0,
      vencido: 0,
      porCategoria: [],
      porCentroCusto: [],
      porFormaPagamento: [],
    })
    renderTela(<GastosAba />)
    expect(await screen.findByText('Nenhum gasto no período.')).toBeTruthy()
    expect(screen.getByText('Sem valores no período.')).toBeTruthy()
  })

  it('fluxo de caixa: movimentos com saldo, filtro por tipo e exportação', async () => {
    fake.quando('GET /financeiro/fluxo-caixa', {
      saldoInicial: 0,
      entradas: 1000,
      saidas: 200,
      saldo: 800,
      saldoFinal: 800,
      porDia: [{ dia: '2026-12-01', entradas: 1000, saidas: 200 }],
      porOrigem: [],
      saidasPorCategoria: [{ nome: 'Aluguel', valor: 200 }],
      movimentos: [
        {
          id: 'm2',
          data: '2026-12-01T16:00:00Z',
          tipo: 'SAIDA',
          origem: 'Contas e gastos',
          categoria: 'Aluguel',
          descricao: 'Aluguel do galpão',
          valor: 200,
          formaPagamento: 'PIX',
          saldo: 800,
        },
        {
          id: 'm1',
          data: '2026-12-01T15:00:00Z',
          tipo: 'ENTRADA',
          origem: 'Recebimentos de pedidos',
          categoria: 'Vendas',
          descricao: 'Recebimento pedido #000007',
          valor: 1000,
          formaPagamento: null,
          saldo: 1000,
        },
      ],
    })
    renderTela(<FluxoCaixaAba />)
    expect(await screen.findByText('Recebimento pedido #000007')).toBeTruthy()
    expect(screen.getByText('01/12')).toBeTruthy()

    digitar(campo('Tipo'), 'SAIDA')
    expect(screen.queryByText('Recebimento pedido #000007')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: /Exportar/ }))
    await waitFor(() => expect(baixados[0]).toMatch(/^fluxo-de-caixa-.*\.xlsx$/))

    digitar(campo('Tipo'), 'ENTRADA')
    digitar(campo('Até'), '2026-12-31')
    await waitFor(() =>
      expect(fake.feitas('GET', '/financeiro/fluxo-caixa').at(-1)?.params).toMatchObject({
        fim: '2026-12-31',
      }),
    )
  })

  it('resumo: cards, resultado, próximos vencimentos e contas em atenção', async () => {
    fake.quando('GET /financeiro/resumo-financeiro', {
      aReceber: total(45280, 112),
      receberVencido: total(3550, 5),
      aPagar: total(29330.61, 24),
      pagarVencido: total(3680, 15),
      aPagar7dias: total(3574, 9),
      aPagar30dias: total(10921, 33),
      gastos: total(25175.69, 76),
      gastosPorCategoria: [{ nome: 'Aluguel', valor: 25175.69 }],
      comissoesPendentes: total(3554.32, 18),
      entradas: 78650,
      saidas: 84861.3,
      saldo: -6211.3,
      resultado: {
        recebimentos: 78650,
        outrasEntradas: 0,
        contasEGastos: 25175.69,
        comprasEstoque: 50000,
        comissoes: 9685.61,
        outrasSaidas: 0,
      },
      meses: [{ mes: '2026-12', entradas: 78650, saidas: 84861.3, saldo: -6211.3 }],
      proximosVencimentos: [parcela()],
    })
    renderTela(<ResumoAba />)
    expect(await screen.findByText('R$ 45.280,00')).toBeTruthy()
    expect(screen.getByText('Dez/26')).toBeTruthy()
    expect(screen.getAllByText('-R$ 6.211,30').length).toBeGreaterThan(0)
    // Linha com valor zero (outras entradas) não aparece
    expect(screen.queryByText('Outras entradas (aportes)')).toBeNull()
    expect(screen.getByText('Aluguel do galpão')).toBeTruthy()
    expect(screen.getByText('A vencer (30 dias)')).toBeTruthy()
  })

  it('resumo sem contas a vencer', async () => {
    fake.quando('GET /financeiro/resumo-financeiro', {
      aReceber: total(0, 0),
      receberVencido: total(0, 0),
      aPagar: total(0, 0),
      pagarVencido: total(0, 0),
      aPagar7dias: total(0, 0),
      aPagar30dias: total(0, 0),
      gastos: total(0, 0),
      gastosPorCategoria: [],
      comissoesPendentes: total(0, 0),
      entradas: 0,
      saidas: 0,
      saldo: 0,
      resultado: {
        recebimentos: 0,
        outrasEntradas: 0,
        contasEGastos: 0,
        comprasEstoque: 0,
        comissoes: 0,
        outrasSaidas: 0,
      },
      meses: [],
      proximosVencimentos: [],
    })
    renderTela(<ResumoAba />)
    expect(await screen.findByText('Nenhuma conta a vencer.')).toBeTruthy()
    expect(screen.getByText('Sem movimentos no período.')).toBeTruthy()
  })
})
