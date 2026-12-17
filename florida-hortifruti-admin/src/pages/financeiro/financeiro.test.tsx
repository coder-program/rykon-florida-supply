import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { api } from '../../lib/api'
import { apiFalsa, ErroApi } from '../../test/api-falsa'
import { logar, renderTela } from '../../test/render'
import { janela } from '../../test/campos'
import { DespesaModal } from './DespesaModal'
import { DespesaDetalheModal } from './DespesaDetalheModal'
import { CadastrosModal } from './CadastrosModal'
import { ContasPagarAba } from './ContasPagarAba'
import { GastosAba } from './GastosAba'
import { FluxoCaixaAba } from './FluxoCaixaAba'
import { ResumoAba } from './ResumoAba'
import { ContasBancariasAba, lerValor } from './ContasBancariasAba'
import { buscaParcela, Rosca } from './comum'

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

// Foto do comprovante: o jsdom não desenha imagem; HEIC falha como no navegador
vi.mock('../../components/MarcarEntregueModal', async (original) => ({
  ...(await original<object>()),
  comprimirFoto: async (f: File) => {
    if (f.type === 'image/heic') throw new Error('não abre')
    return 'data:image/jpeg;base64,AA'
  },
}))

function anexarComprovante(dentro: HTMLElement = document.body, tipo = 'image/jpeg') {
  fireEvent.change(campo(/Comprovante/, dentro), {
    target: { files: [new File(['x'], 'comprovante', { type: tipo })] },
  })
}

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
    .quando('POST /financeiro/despesas/possiveis-duplicadas', [])
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('busca e gráfico', () => {
  it('busca por fornecedor, descrição e valor em qualquer formato', () => {
    const p = {
      ...parcela(),
      valor: 7875.49,
      fornecedor: { id: 'f', nome: 'Bricks Capital' },
    } as any
    for (const termo of ['', 'bricks', 'GALPÃO', '7.875,49', '7875,49', '7875.49'])
      expect(buscaParcela(p, termo)).toBe(true)
    expect(buscaParcela(p, 'embalagem')).toBe(false)
  })

  it('categoria "Outros" não aparece duas vezes na legenda', () => {
    renderTela(
      <Rosca
        titulo="Gastos"
        grupos={[
          ...Array.from({ length: 9 }, (_, i) => ({ nome: `Cat ${i}`, valor: 100 - i })),
          { nome: 'Outros', valor: 50 },
        ]}
      />,
    )
    expect(screen.getAllByText('Outros')).toHaveLength(1)
    expect(screen.queryByText('Cat 7')).toBeNull()
  })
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
    // Arquivo que o navegador não consegue abrir como imagem: sem comprovante não lança
    anexarComprovante(document.body, 'image/heic')
    expect(await screen.findByText(/Não foi possível ler o arquivo/)).toBeTruthy()
    expect(screen.getByText('Anexe o comprovante do pagamento.')).toBeTruthy()
    expect(
      (screen.getByRole('button', { name: 'Lançar gasto' }) as HTMLButtonElement).disabled,
    ).toBe(true)

    anexarComprovante()
    await waitFor(() =>
      expect(
        (screen.getByRole('button', { name: 'Lançar gasto' }) as HTMLButtonElement).disabled,
      ).toBe(false),
    )
    fireEvent.click(screen.getByRole('button', { name: 'Lançar gasto' }))
    await waitFor(() => expect(fake.feitas('POST', '/financeiro/despesas')).toHaveLength(1))
    expect(fake.feitas('POST', '/financeiro/despesas/possiveis-duplicadas')[0].data).toEqual({
      fornecedorId: 'f1',
      itens: [{ valor: 179.7, data: '2026-12-01' }],
    })
    expect(fake.feitas('POST', '/financeiro/despesas')[0].data).toMatchObject({
      parcelas: [{ valor: 179.7, vencimento: '2026-12-01' }],
      pagamento: {
        data: '2026-12-01',
        formaPagamento: 'DINHEIRO',
        comprovante: 'data:image/jpeg;base64,AA',
      },
    })
  })

  it('fatura detalhada por categoria: a soma dos itens tem que bater com o total', async () => {
    renderTela(<DespesaModal modo="conta" onClose={() => {}} />)
    await preencherDados()
    digitar(campo('Valor total *'), '30000')
    digitar(campo('Vencimento *'), '2026-12-20')
    fireEvent.click(screen.getByLabelText(/Detalhar por categoria/))
    digitar(screen.getByLabelText('Categoria do item 1'), 'c1')
    digitar(screen.getByLabelText('Descrição do item 1'), 'Posto')
    digitar(screen.getByLabelText('Valor do item 1'), '10000')
    expect(screen.getByText(/A soma dos itens \(R\$\s100,00\) deve ser igual/)).toBeTruthy()
    const salvar = screen.getByRole('button', { name: 'Salvar conta' }) as HTMLButtonElement
    expect(salvar.disabled).toBe(true)

    fireEvent.click(screen.getByRole('button', { name: 'Adicionar item' }))
    digitar(screen.getByLabelText('Categoria do item 2'), 'c1')
    digitar(screen.getByLabelText('Valor do item 2'), '20000')
    await waitFor(() => expect(salvar.disabled).toBe(false))
    fireEvent.click(salvar)
    await waitFor(() => expect(fake.feitas('POST', '/financeiro/despesas')).toHaveLength(1))
    expect(fake.feitas('POST', '/financeiro/despesas')[0].data.itens).toEqual([
      { categoriaId: 'c1', descricao: 'Posto', valor: 100 },
      { categoriaId: 'c1', descricao: null, valor: 200 },
    ])
  })

  it('avisa possível duplicata e só lança se confirmar', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValue(false)
    fake.quando('POST /financeiro/despesas/possiveis-duplicadas', [
      {
        descricao: 'Embalagens',
        numero: 1,
        totalParcelas: 3,
        valor: 300,
        vencimento: '2026-12-10T15:00:00Z',
        pagoEm: null,
      },
    ])
    renderTela(<DespesaModal modo="conta" onClose={() => {}} />)
    await preencherDados()
    digitar(campo('Valor total *'), '30000')
    digitar(campo('Vencimento *'), '2026-12-10')
    fireEvent.click(screen.getByRole('button', { name: 'Salvar conta' }))
    await waitFor(() => expect(confirmar).toHaveBeenCalled())
    expect(confirmar.mock.calls[0][0]).toMatch(/Embalagens \(1\/3\)/)
    expect(fake.feitas('POST', '/financeiro/despesas')).toHaveLength(0)

    confirmar.mockReturnValue(true)
    fireEvent.click(screen.getByRole('button', { name: 'Salvar conta' }))
    await waitFor(() => expect(fake.feitas('POST', '/financeiro/despesas')).toHaveLength(1))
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
    const pagar = await screen.findByRole('button', { name: /Confirmar pagamento de/ })
    // Sem comprovante não paga
    expect((pagar as HTMLButtonElement).disabled).toBe(true)
    // PDF vai como está, sem passar pela compressão de foto
    anexarComprovante(janela('Registrar pagamento'), 'application/pdf')
    expect(await screen.findByText('PDF anexado')).toBeTruthy()
    await waitFor(() => expect((pagar as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(pagar)
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/parcelas/p2/pagar')).toHaveLength(1),
    )
    expect(fake.feitas('POST', '/financeiro/parcelas/p2/pagar')[0].data.comprovante).toBe(
      'data:application/pdf;base64,eA==',
    )
  })

  it('exclui com escolha do escopo; paga pede estorno antes; erro aparece na tela', async () => {
    fake.quando('DELETE /financeiro/parcelas/:id', new ErroApi(400, ['Não deu', 'tente de novo']))
    const onClose = vi.fn()
    renderTela(<DespesaDetalheModal id="d1" onClose={onClose} />)
    await screen.findByText('Cadastrou a conta')

    // Parcela 1 está paga: primeiro o estorno, com motivo
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir' })[0])
    let modal = janela('Excluir lançamento')
    expect(within(modal).getByText(/Estorne o pagamento antes de excluir/)).toBeTruthy()
    digitar(campo('Motivo do estorno *', modal), 'lançado errado')
    fireEvent.click(within(modal).getByRole('button', { name: 'Estornar pagamento' }))
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/parcelas/p1/estornar')[0]?.data).toEqual({
        motivo: 'lançado errado',
      }),
    )
    expect(await within(modal).findByText(/Agora confirme a exclusão/)).toBeTruthy()

    // Série toda; o erro da API aparece e o detalhe continua aberto
    fireEvent.click(within(modal).getByRole('radio', { name: 'A série toda' }))
    fireEvent.click(within(modal).getByRole('button', { name: 'Excluir' }))
    expect(await within(modal).findByText('Não deu tente de novo')).toBeTruthy()
    expect(fake.feitas('DELETE', '/financeiro/parcelas/p1')[0].params).toEqual({ escopo: 'SERIE' })

    // Conta inteira excluída: o detalhe fecha junto
    fake.quando('DELETE /financeiro/parcelas/:id', { ok: true, contaExcluida: true })
    fireEvent.click(within(modal).getByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('excluir só uma parcela mantém o detalhe aberto', async () => {
    fake.quando('DELETE /financeiro/parcelas/:id', { ok: true, contaExcluida: false })
    const onClose = vi.fn()
    renderTela(<DespesaDetalheModal id="d1" onClose={onClose} />)
    await screen.findByText('Cadastrou a conta')
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir' })[1])
    const modal = janela('Excluir lançamento')
    expect(within(modal).getByRole('radio', { name: 'Só esta parcela' })).toHaveProperty(
      'checked',
      true,
    )
    fireEvent.click(within(modal).getByRole('button', { name: 'Excluir' }))
    await waitFor(() => expect(fake.feitas('DELETE', '/financeiro/parcelas/p2')).toHaveLength(1))
    expect(fake.feitas('DELETE', '/financeiro/parcelas/p2')[0].params).toEqual({
      escopo: 'PARCELA',
    })
    expect(onClose).not.toHaveBeenCalled()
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

    // Compra de estoque paga daqui mesmo, com a conta bancária (o Estoque fica igual)
    fake
      .quando('GET /financeiro/contas-bancarias/ativas', [
        { id: 'cora', nome: 'Conta principal', banco: 'Cora' },
        { id: 'cx', nome: 'Caixa', banco: null },
      ])
      .quando('PATCH /estoque/compras/:id/pagamento', {})
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }))
    await screen.findByText('Pagamento da compra de estoque', { selector: 'h2' })
    let modal = janela('Pagamento da compra de estoque')
    expect(await within(modal).findByText('Conta principal (Cora)')).toBeTruthy()
    digitar(campo('Conta bancária *', modal), 'cora')
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancelar' }))
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pagamento' }))
    modal = janela('Pagamento da compra de estoque')
    // Com conta cadastrada, a conta é obrigatória
    await within(modal).findByText('Conta principal (Cora)')
    expect(
      (within(modal).getByRole('button', { name: 'Confirmar pagamento' }) as HTMLButtonElement)
        .disabled,
    ).toBe(true)
    digitar(campo('Conta bancária *', modal), 'cora')
    fireEvent.click(within(modal).getByRole('button', { name: 'Confirmar pagamento' }))
    await waitFor(() =>
      expect(fake.feitas('PATCH', '/estoque/compras/e1/pagamento')[0]?.data).toMatchObject({
        pago: true,
        contaBancariaId: 'cora',
      }),
    )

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
    fake
      .quando('GET /financeiro/contas-bancarias/ativas', [
        { id: 'cora', nome: 'Cora', banco: 'Cora' },
      ])
      .quando('POST /financeiro/conciliacao', {})
    fake.quando('GET /financeiro/fluxo-caixa', {
      conta: { id: 'cora', nome: 'Cora' },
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
          fonte: 'PARCELA',
          conciliado: true,
          foraDoSaldo: false,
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
          fonte: 'PAGAMENTO_PEDIDO',
          conciliado: false,
          foraDoSaldo: true,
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
    expect(screen.getByText(/Antes do saldo de abertura/)).toBeTruthy()
    expect(screen.getByText(/Abertura da conta Cora/)).toBeTruthy()

    // Conciliação: marca o movimento e filtra os pendentes
    fireEvent.click(
      screen.getByRole('checkbox', { name: 'Conciliado: Recebimento pedido #000007' }),
    )
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/conciliacao')[0]?.data).toEqual({
        fonte: 'PAGAMENTO_PEDIDO',
        registroId: 'm1',
        conciliado: true,
      }),
    )
    digitar(campo('Conciliação'), 'SIM')
    expect(screen.queryByText('Recebimento pedido #000007')).toBeNull()
    digitar(campo('Conciliação'), 'NAO')
    expect(screen.queryByText('Aluguel do galpão')).toBeNull()
    digitar(campo('Conciliação'), '')
    // Fluxo de uma conta só
    await waitFor(() => expect(campo('Conta')).toBeTruthy())
    digitar(campo('Conta'), 'cora')
    await waitFor(() =>
      expect(fake.feitas('GET', '/financeiro/fluxo-caixa').at(-1)?.params).toMatchObject({
        contaBancariaId: 'cora',
      }),
    )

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
      aPagarPeriodo: total(5100, 4),
      pagarVencido: total(3680, 15),
      aPagar7dias: total(3574, 9),
      aPagar30dias: total(10921, 33),
      gastos: total(25175.69, 76),
      gastosPorCategoria: [{ nome: 'Aluguel', valor: 25175.69 }],
      comissoesPendentes: total(3554.32, 18),
      comissoesPendentesPeriodo: total(248.84, 25),
      entradas: 78650,
      saidas: 84861.3,
      saldo: -6211.3,
      resultado: {
        recebimentos: 78650,
        outrasEntradas: 5000,
        contasEGastos: 25175.69,
        comprasEstoque: 50000,
        comissoes: 9685.61,
        operacional: -6211.3,
        outrasSaidas: 0,
      },
      saldoAtual: 12000,
      projecao30dias: { receber: 8000, pagar: 3000, saldo: 17000 },
      meses: [{ mes: '2026-12', entradas: 78650, saidas: 84861.3, saldo: -6211.3 }],
      proximosVencimentos: [parcela()],
    })
    renderTela(<ResumoAba />)
    expect(await screen.findByText('R$ 45.280,00')).toBeTruthy()
    expect(screen.getByText('Dez/26')).toBeTruthy()
    expect(screen.getAllByText('-R$ 6.211,30').length).toBeGreaterThan(0)
    // Aporte fica fora do resultado operacional; linha com valor zero não aparece
    expect(screen.getByText('Aportes de sócios')).toBeTruthy()
    expect(screen.queryByText('Reembolsos e devoluções de aporte')).toBeNull()
    expect(screen.getByText('R$ 17.000,00')).toBeTruthy()
    expect(screen.getByText(/R\$\s8\.000,00 a receber/)).toBeTruthy()
    expect(screen.getByText('Aluguel do galpão')).toBeTruthy()
    expect(screen.getByText('A vencer (30 dias)')).toBeTruthy()
    // No período e todas as datas lado a lado
    expect(screen.getByText('R$ 5.100,00')).toBeTruthy()
    expect(screen.getByText(/4 conta\(s\) · Todas as datas: R\$\s29\.330,61 \(24\)/)).toBeTruthy()
    expect(screen.getByText('R$ 248,84')).toBeTruthy()
    expect(
      screen.getByText(/25 comissão\(ões\) · Todas as datas: R\$\s3\.554,32 \(18\)/),
    ).toBeTruthy()
  })

  it('resumo sem contas a vencer', async () => {
    fake.quando('GET /financeiro/resumo-financeiro', {
      aReceber: total(0, 0),
      receberVencido: total(0, 0),
      aPagar: total(0, 0),
      aPagarPeriodo: total(0, 0),
      pagarVencido: total(0, 0),
      aPagar7dias: total(0, 0),
      aPagar30dias: total(0, 0),
      gastos: total(0, 0),
      gastosPorCategoria: [],
      comissoesPendentes: total(0, 0),
      comissoesPendentesPeriodo: total(0, 0),
      entradas: 0,
      saidas: 0,
      saldo: 0,
      resultado: {
        recebimentos: 0,
        outrasEntradas: 0,
        contasEGastos: 0,
        comprasEstoque: 0,
        comissoes: 0,
        operacional: 0,
        outrasSaidas: 0,
      },
      saldoAtual: 0,
      projecao30dias: { receber: 0, pagar: 0, saldo: 0 },
      meses: [],
      proximosVencimentos: [],
    })
    renderTela(<ResumoAba />)
    expect(await screen.findByText('Nenhuma conta a vencer.')).toBeTruthy()
    expect(screen.getByText('Sem movimentos no período.')).toBeTruthy()
  })

  it('contas bancárias: vincula lançamentos antigos sem conta', async () => {
    const lanc = (id: string, fonte: string, tipo: string, data: string, valor: number) => ({
      id,
      fonte,
      tipo,
      data,
      valor,
      origem: tipo === 'ENTRADA' ? 'Recebimentos de pedidos' : 'Contas e gastos',
      descricao: `Lançamento ${id}`,
      formaPagamento: 'PIX',
    })
    fake
      .quando('GET /financeiro/contas-bancarias', {
        contas: [
          {
            id: 'cora',
            nome: 'Cora',
            banco: 'Cora',
            ativo: true,
            saldoInicial: 0,
            dataSaldoInicial: '2026-12-01',
            saldo: 0,
          },
        ],
        semConta: -100,
        consolidado: -100,
      })
      .quando('GET /financeiro/transferencias', [])
      .quando('GET /financeiro/lancamentos-sem-conta', [
        lanc('r1', 'PAGAMENTO_PEDIDO', 'ENTRADA', '2026-12-05T15:00:00Z', 500),
        lanc('p1', 'PARCELA', 'SAIDA', '2026-11-20T15:00:00Z', 600),
      ])
      .quando('POST /financeiro/lancamentos-sem-conta/atribuir', { atualizados: 1 })
    renderTela(<ContasBancariasAba />)
    const abrir = screen.getByRole('button', { name: /Vincular lançamentos sem conta/ })
    await waitFor(() => expect((abrir as HTMLButtonElement).disabled).toBe(false))
    fireEvent.click(abrir)
    const modal = janela('Vincular lançamentos sem conta')
    expect(await within(modal).findByText('Lançamento r1')).toBeTruthy()

    // Filtro de saídas + "marcar todos" marca só a saída
    digitar(campo('Tipo', modal), 'SAIDA')
    expect(within(modal).queryByText('Lançamento r1')).toBeNull()
    fireEvent.click(within(modal).getByLabelText('Marcar todos os listados'))
    digitar(campo('Vincular à conta *', modal), 'cora')
    fireEvent.click(within(modal).getByRole('button', { name: /Vincular 1 lançamento/ }))
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/lancamentos-sem-conta/atribuir')[0]?.data).toEqual({
        contaBancariaId: 'cora',
        lancamentos: [{ fonte: 'PARCELA', id: 'p1' }],
      }),
    )
    expect(await within(modal).findByText('1 lançamento(s) vinculado(s).')).toBeTruthy()
  })

  it('contas bancárias: saldos, nova conta, edição, transferência e estorno', async () => {
    const prompt = vi.spyOn(window, 'prompt').mockReturnValueOnce('').mockReturnValue(' errada ')
    fake
      .quando('GET /financeiro/contas-bancarias', {
        contas: [
          {
            id: 'cora',
            nome: 'Cora',
            banco: 'Cora',
            ativo: true,
            saldoInicial: 1000,
            dataSaldoInicial: '2026-12-01',
            saldo: 1500,
          },
          {
            id: 'cx',
            nome: 'Caixa',
            banco: null,
            ativo: false,
            saldoInicial: 0,
            dataSaldoInicial: '2026-12-01',
            saldo: 0,
          },
        ],
        semConta: 70,
        consolidado: 1570,
      })
      .quando('GET /financeiro/transferencias', [
        {
          id: 't1',
          data: '2026-12-02T15:00:00Z',
          valor: 300,
          descricao: null,
          origem: { nome: 'Cora' },
          destino: { nome: 'Caixa' },
          estornadoEm: null,
          motivoEstorno: null,
        },
        {
          id: 't2',
          data: '2026-12-01T15:00:00Z',
          valor: 50,
          descricao: 'x',
          origem: { nome: 'Cora' },
          destino: { nome: 'Caixa' },
          estornadoEm: '2026-12-02T15:00:00Z',
          motivoEstorno: 'duplicada',
        },
      ])
      .quando('POST /financeiro/contas-bancarias', {})
      .quando('PUT /financeiro/contas-bancarias/:id', {})
      .quando('POST /financeiro/transferencias', new ErroApi(400, 'Escolha contas diferentes'))
      .quando('POST /financeiro/transferencias/:id/estornar', {})
    renderTela(<ContasBancariasAba />)
    expect(await screen.findByText('R$ 1.570,00')).toBeTruthy()
    expect(screen.getByText('Caixa (inativa)')).toBeTruthy()
    expect(screen.getByText('Lançamentos sem conta')).toBeTruthy()
    expect(await screen.findByText('Estornada: duplicada')).toBeTruthy()
    // Só uma conta ativa: sem transferência
    expect(
      (screen.getByRole('button', { name: /Transferência/ }) as HTMLButtonElement).disabled,
    ).toBe(true)

    // Estorno pede o motivo
    fireEvent.click(screen.getByRole('button', { name: 'Estornar' }))
    expect(fake.feitas('POST', '/financeiro/transferencias/t1/estornar')).toHaveLength(0)
    fireEvent.click(screen.getByRole('button', { name: 'Estornar' }))
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/transferencias/t1/estornar')[0]?.data).toEqual({
        motivo: 'errada',
      }),
    )
    expect(prompt).toHaveBeenCalledTimes(2)

    // Nova conta com saldo negativo (cheque especial)
    fireEvent.click(screen.getByRole('button', { name: /Nova conta/ }))
    let modal = janela('Nova conta bancária')
    digitar(campo('Nome *', modal), 'Sicoob')
    digitar(campo('Saldo de abertura (R$) *', modal), '-1.234,50')
    digitar(campo('Data de referência *', modal), '2026-11-30')
    fireEvent.submit(modal.querySelector('form')!)
    await waitFor(() =>
      expect(fake.feitas('POST', '/financeiro/contas-bancarias')[0]?.data).toEqual({
        nome: 'Sicoob',
        banco: null,
        saldoInicial: -1234.5,
        dataSaldoInicial: '2026-11-30',
      }),
    )

    // Editar: vem preenchida e pode desativar
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar' })[0])
    modal = janela('Editar conta bancária')
    expect(campo('Nome *', modal).value).toBe('Cora')
    fireEvent.click(within(modal).getByRole('checkbox'))
    fireEvent.submit(modal.querySelector('form')!)
    await waitFor(() =>
      expect(fake.feitas('PUT', '/financeiro/contas-bancarias/cora')[0]?.data).toMatchObject({
        ativo: false,
        saldoInicial: 1000,
      }),
    )
    expect(lerValor('1000.5')).toBe(1000.5)
  })

  it('transferência entre contas: erro da API aparece e cancelar fecha', async () => {
    const conta = (id: string, nome: string) => ({
      id,
      nome,
      banco: null,
      ativo: true,
      saldoInicial: 0,
      dataSaldoInicial: '2026-12-01',
      saldo: 0,
    })
    fake
      .quando('GET /financeiro/contas-bancarias', {
        contas: [conta('a', 'Cora'), conta('b', 'Sicoob')],
        semConta: 0,
        consolidado: 0,
      })
      .quando('GET /financeiro/transferencias', [])
      .quando('POST /financeiro/transferencias', new ErroApi(400, 'Saldo insuficiente'))
    renderTela(<ContasBancariasAba />)
    await screen.findByText('Sicoob', { selector: 'td' })
    fireEvent.click(screen.getByRole('button', { name: /Transferência/ }))
    const modal = janela('Transferência entre contas')
    digitar(campo('De *', modal), 'a')
    digitar(campo('Para *', modal), 'b')
    digitar(campo('Descrição', modal), 'reforço')
    fireEvent.submit(modal.querySelector('form')!)
    expect(await within(modal).findByText('Saldo insuficiente')).toBeTruthy()
    expect(fake.feitas('POST', '/financeiro/transferencias')[0].data).toMatchObject({
      origemId: 'a',
      destinoId: 'b',
      descricao: 'reforço',
    })
    fireEvent.click(within(modal).getByRole('button', { name: 'Cancelar' }))
    expect(screen.queryByText('Transferência entre contas', { selector: 'h2' })).toBeNull()
  })
})
