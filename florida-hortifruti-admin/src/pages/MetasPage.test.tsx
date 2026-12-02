import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react'
import { api } from '../lib/api'
import { apiFalsa, ErroApi } from '../test/api-falsa'
import { apiCompleta } from '../test/dados'
import { campo, janela, preencher } from '../test/campos'
import { logar, renderTela } from '../test/render'
import { MetasPage } from './MetasPage'

const dia = (data: string, extra: object = {}) => ({
  data,
  lucro: 0,
  temMeta: true,
  motivo: null,
  base: 500,
  reajuste: 0,
  metaOriginal: 500,
  acumulado: 0,
  meta: 500,
  falta: 0,
  saldo: 0,
  atingida: false,
  status: null,
  emAndamento: false,
  abatimento: 0,
  marcadaBatida: false,
  motivoAbatimento: null,
  ...extra,
})

const HOJE = dia('2026-11-18', {
  percentual: 60,
  lucro: 300,
  reajuste: 4.98,
  metaOriginal: 504.98,
  meta: 704.98,
  acumulado: 200,
  falta: 400,
  emAndamento: true,
})

const MES = {
  mes: '2026-11',
  hoje: '2026-11-18',
  dias: [
    dia('2026-11-13', { temMeta: false, motivoSemMeta: 'SEM_VALOR' }),
    dia('2026-11-14', { temMeta: false, motivoSemMeta: 'SEM_META', motivo: 'feriado', lucro: 50 }),
    dia('2026-11-15', { temMeta: false, motivoSemMeta: 'DOMINGO' }),
    dia('2026-11-16', { lucro: 600, atingida: true, status: 'ATINGIDA', saldo: 100 }),
    dia('2026-11-17', { lucro: 200, falta: 300, status: 'NAO_ATINGIDA', saldo: -300 }),
    dia('2026-11-12', {
      lucro: 500,
      atingida: true,
      status: 'COMPENSADA',
      marcadaBatida: true,
      motivoAbatimento: 'aporte',
    }),
    dia('2026-11-11', {
      lucro: 400,
      falta: 0,
      abatimento: 100,
      atingida: true,
      status: 'COMPENSADA',
      motivoAbatimento: 'chuva',
    }),
    { ...HOJE },
  ],
  resumo: { diasComMeta: 5, diasAtingidos: 3, lucroTotal: 1750 },
}

const SUPLEMENTACOES = {
  hoje: '2026-11-18',
  itens: [
    {
      data: '2026-11-05',
      valor: 2000,
      motivo: 'Complemento da meta',
      dataFinal: '2026-11-09',
      emAndamento: false,
      dias: 4,
      taxaMensal: 1.2,
      perdaEstimada: 3.2,
      valorReal: 1996.8,
    },
    {
      data: '2026-11-13',
      valor: 1500,
      motivo: 'Aporte do Marcelo',
      dataFinal: null,
      emAndamento: true,
      dias: 5,
      taxaMensal: 1.2,
      perdaEstimada: 3,
      valorReal: 1497,
    },
  ],
  resumo: { total: 3500, quantidade: 2, perdaTotal: 6.2, taxaAtual: 1.2 },
}

let fake: ReturnType<typeof apiFalsa>
beforeEach(() => {
  logar()
  fake = apiCompleta(apiFalsa(api))
    .quando('GET /metas/hoje', HOJE)
    .quando('GET /metas/mes', MES)
    .quando('GET /metas/valores', [
      { id: 'mv1', valor: 500, vigenteDesde: '2026-11-01' },
      { id: 'mv0', valor: 400, vigenteDesde: '2026-10-01' },
    ])
    .quando('GET /metas/dias-sem-meta', [
      { data: '2026-11-14', motivo: 'feriado' },
      { data: '2026-11-20', motivo: null },
    ])
    .quando('GET /metas/suplementacoes', SUPLEMENTACOES)
    .quando('POST /metas/valores', {})
    .quando('DELETE /metas/valores/:id', {})
    .quando('POST /metas/dias-sem-meta', {})
    .quando('DELETE /metas/dias-sem-meta/:data', {})
    .quando('POST /metas/abatimentos', {})
    .quando('DELETE /metas/abatimentos/:data', {})
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe('Metas', () => {
  it('suplementação atual e histórico', async () => {
    renderTela(<MetasPage />)
    expect(await screen.findByText('Suplementação da meta diária')).toBeTruthy()
    expect(screen.getByText(/13\/11\/2026 · há 5 dias/)).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: /Ver histórico/ }))
    const modal = await janela('Histórico de Suplementações da Meta Diária')
    expect(within(modal).getByText('Complemento da meta')).toBeTruthy()
    expect(within(modal).getByText('09/11/2026')).toBeTruthy()
    expect(within(modal).getByText('Em andamento')).toBeTruthy()
    expect(within(modal).getByText('1,2% ao mês')).toBeTruthy()
    expect(within(modal).getByText(/R\$\s1\.996,80/)).toBeTruthy()
    expect(within(modal).getAllByText('4 dias')).toHaveLength(1)
    // Em andamento: data final = hoje do servidor até a próxima suplementação
    expect(within(modal).getByText('18/11/2026')).toBeTruthy()
  })

  it('sem suplementação não mostra o cartão', async () => {
    fake.quando('GET /metas/suplementacoes', { ...SUPLEMENTACOES, itens: [] })
    renderTela(<MetasPage />)
    expect(await screen.findByText('Reajuste acumulado')).toBeTruthy()
    expect(screen.queryByText('Suplementação da meta diária')).toBeNull()
  })

  it('meta de hoje, valor, dias sem meta e histórico', async () => {
    const confirmar = vi.spyOn(window, 'confirm').mockReturnValueOnce(false).mockReturnValue(true)
    renderTela(<MetasPage />)
    expect(await screen.findByText('Metas anteriores não atingidas')).toBeTruthy()
    expect(screen.getByText('Reajuste acumulado')).toBeTruthy()
    expect(screen.getByText(/\+\sR\$\s4,98/)).toBeTruthy()
    expect(screen.getAllByText(/R\$\s504,98/).length).toBeGreaterThan(0)
    expect(screen.getByText('· 18/11/2026')).toBeTruthy()
    expect(screen.getByText('60%')).toBeTruthy()
    expect(screen.getAllByText(/R\$\s400,00/).length).toBeGreaterThan(0)
    expect(screen.getByText('atual')).toBeTruthy()
    expect(await screen.findByText('Meta batida em 3 de 5 dias')).toBeTruthy()

    // valor da meta: hoje, depois retroativo (cancelado e confirmado), depois erro
    const salvar = screen.getByRole('button', { name: 'Salvar meta' }) as HTMLButtonElement
    expect(salvar.disabled).toBe(true)
    preencher('Meta de lucro por dia (R$)', '55000')
    fireEvent.click(salvar)
    await waitFor(() =>
      expect(fake.feitas('POST', '/metas/valores')[0]?.data).toEqual({
        valor: 550,
        vigenteDesde: '2026-11-18',
        taxaCorrecaoMensal: 1.2,
      }),
    )
    await waitFor(() => expect(campo('Meta de lucro por dia (R$)').value).toBe(''))
    preencher('Meta de lucro por dia (R$)', '60000')
    preencher('Vale a partir de', '2026-11-01')
    preencher('Correção mensal (%)', '0,8x')
    expect(screen.getByText(/Data no passado/)).toBeTruthy()
    fireEvent.click(salvar)
    expect(fake.feitas('POST', '/metas/valores')).toHaveLength(1)
    fireEvent.click(salvar)
    await waitFor(() =>
      expect(fake.feitas('POST', '/metas/valores')[1]?.data).toEqual({
        valor: 600,
        vigenteDesde: '2026-11-01',
        taxaCorrecaoMensal: 0.8,
      }),
    )
    fake.quando('POST /metas/valores', new ErroApi(500))
    await waitFor(() => expect(campo('Meta de lucro por dia (R$)').value).toBe(''))
    preencher('Meta de lucro por dia (R$)', '100')
    fireEvent.submit(salvar.closest('form')!)
    expect(await screen.findByText(/Não foi possível salvar. Tente de novo./)).toBeTruthy()
    preencher('Meta de lucro por dia (R$)', '')
    fireEvent.submit(salvar.closest('form')!)

    // excluir valor (cancela e confirma)
    confirmar.mockReturnValueOnce(false)
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir valor' })[0])
    fireEvent.click(screen.getAllByRole('button', { name: 'Excluir valor' })[0])
    await waitFor(() => expect(fake.feitas('DELETE', '/metas/valores/mv1')).toHaveLength(1))
    expect(confirmar).toHaveBeenCalled()

    // dias sem meta
    expect(screen.getByText('20/11 · sex')).toBeTruthy()
    const marcar = screen.getByRole('button', { name: /Marcar$/ })
    fireEvent.submit(marcar.closest('form')!)
    expect(fake.feitas('POST', '/metas/dias-sem-meta')).toHaveLength(0)
    preencher('Dia', '2026-11-25')
    fireEvent.click(marcar)
    await waitFor(() =>
      expect(fake.feitas('POST', '/metas/dias-sem-meta')[0]?.data).toEqual({ data: '2026-11-25' }),
    )
    preencher('Dia', '2026-11-26')
    preencher('Motivo (opcional)', ' Natal ')
    fireEvent.click(marcar)
    await waitFor(() =>
      expect(fake.feitas('POST', '/metas/dias-sem-meta')[1]?.data).toEqual({
        data: '2026-11-26',
        motivo: 'Natal',
      }),
    )
    fireEvent.click(screen.getAllByRole('button', { name: 'Remover dia sem meta' })[1])
    await waitFor(() =>
      expect(fake.feitas('DELETE', '/metas/dias-sem-meta/2026-11-20')).toHaveLength(1),
    )

    fireEvent.change(screen.getByLabelText('Mês'), { target: { value: '2026-10' } })
    await waitFor(() =>
      expect(fake.feitas('GET', '/metas/mes').at(-1)?.params).toEqual({ mes: '2026-10' }),
    )
  })

  it('tabela do mês e abatimentos', async () => {
    renderTela(<MetasPage />)
    expect(await screen.findByText('Meta não atingida')).toBeTruthy()
    expect(screen.getByText('Meta não definida')).toBeTruthy()
    expect(screen.getByText('Sem meta — feriado')).toBeTruthy()
    expect(screen.getByText('Domingo')).toBeTruthy()
    expect(screen.getByText('Meta atingida')).toBeTruthy()
    expect(screen.getAllByText('Meta compensada')).toHaveLength(2)
    expect(screen.getByText('Em andamento')).toBeTruthy()
    expect(screen.getByText('hoje')).toBeTruthy()
    // saldo anterior de hoje: faltaram 200 (vermelho); reajuste aparece na meta original
    expect(screen.getAllByText(/−R\$\s200,00/).length).toBeGreaterThan(0)
    expect(screen.getByText(/\+R\$\s100,00/)).toBeTruthy()
    expect(screen.getByText(/R\$\s4,98 reajuste/)).toBeTruthy()
    expect(screen.getByText('Marcada como batida — aporte')).toBeTruthy()
    expect(screen.getByText(/Suplementação R\$\s100,00 — chuva/)).toBeTruthy()

    // novo abatimento no dia 17 (falta 300)
    const abater = screen.getAllByRole('button', { name: 'Abater' })
    expect(abater).toHaveLength(2)
    fireEvent.click(abater[1])
    let modal = janela('Abater meta — 17/11 · ter')
    expect(within(modal).queryByRole('button', { name: 'Remover abatimento' })).toBeNull()
    expect(campo('Valor a abater (R$)', modal).value).toBe('300,00')
    fireEvent.click(within(modal).getByRole('checkbox'))
    expect(within(modal).queryByText('Valor a abater (R$)')).toBeNull()
    fireEvent.click(within(modal).getByRole('checkbox'))
    preencher('Valor a abater (R$)', '', modal)
    preencher('Motivo *', 'aporte do Marcelo', modal)
    fake.quando('POST /metas/abatimentos', new ErroApi(400, 'Valor maior que a falta'))
    fireEvent.submit(within(modal).getByRole('button', { name: 'Salvar' }).closest('form')!)
    expect(await within(modal).findByText('Valor maior que a falta')).toBeTruthy()
    fake.quando('POST /metas/abatimentos', new ErroApi(500, null))
    fireEvent.submit(within(modal).getByRole('button', { name: 'Salvar' }).closest('form')!)
    await waitFor(() => expect(fake.feitas('POST', '/metas/abatimentos')).toHaveLength(2))
    fake.quando('POST /metas/abatimentos', {})
    fireEvent.click(within(modal).getByRole('checkbox'))
    fireEvent.submit(within(modal).getByRole('button', { name: 'Salvar' }).closest('form')!)
    await waitFor(() => expect(screen.queryByText(/Abater meta —/)).toBeNull())
    expect(fake.feitas('POST', '/metas/abatimentos').map((c) => c.data)).toEqual([
      { data: '2026-11-17', batida: false, valor: 0, motivo: 'aporte do Marcelo' },
      { data: '2026-11-17', batida: false, valor: 0, motivo: 'aporte do Marcelo' },
      { data: '2026-11-17', batida: true, motivo: 'aporte do Marcelo' },
    ])

    // editar abatimentos existentes: marcado como batido e com valor
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar abatimento' })[1])
    modal = janela(/Abater meta — 12\/11/)
    expect((within(modal).getByRole('checkbox') as HTMLInputElement).checked).toBe(true)
    fireEvent.click(within(modal).getByRole('button', { name: 'Fechar' }))
    fireEvent.click(screen.getAllByRole('button', { name: 'Editar abatimento' })[0])
    modal = janela(/Abater meta — 11\/11/)
    expect(campo('Valor a abater (R$)', modal).value).toBe('100,00')
    fireEvent.click(within(modal).getByRole('button', { name: 'Remover abatimento' }))
    await waitFor(() =>
      expect(fake.feitas('DELETE', '/metas/abatimentos/2026-11-11')).toHaveLength(1),
    )
    await waitFor(() => expect(screen.queryByText(/Abater meta —/)).toBeNull())
  })

  it('supervisor sem abatimento; meta batida e meta agendada', async () => {
    logar({ id: 'v1', nome: 'Cesar', email: 'c@x', papel: 'SUPERVISOR' })
    fake.quando('GET /metas/hoje', { ...HOJE, atingida: true, acumulado: -50, percentual: 130 })
    fake.quando('GET /metas/valores', [{ id: 'mv2', valor: 900, vigenteDesde: '2026-12-01' }])
    renderTela(<MetasPage />)
    expect(await screen.findByText('Batida! 🎉')).toBeTruthy()
    expect(screen.getByText('Crédito anterior')).toBeTruthy()
    expect(screen.getByText('100%')).toBeTruthy()
    expect(screen.getByText('agendado')).toBeTruthy()
    expect(screen.queryByText('atual')).toBeNull()
    expect(screen.queryAllByRole('button', { name: 'Abater' })).toHaveLength(0)
    expect(screen.getByRole('button', { name: 'Salvar meta' })).toBeTruthy()
  })

  it('sem meta hoje, listas vazias e usuário sem edição', async () => {
    fake.quando('GET /metas/hoje', { ...HOJE, temMeta: false, motivoSemMeta: 'SEM_VALOR' })
    fake.quando('GET /metas/valores', [])
    fake.quando('GET /metas/dias-sem-meta', [])
    fake.quando('GET /metas/mes', {
      ...MES,
      dias: [],
      resumo: { diasComMeta: 0, diasAtingidos: 0, lucroTotal: 0 },
    })
    renderTela(<MetasPage />)
    expect(await screen.findByText(/Defina o valor diário abaixo/)).toBeTruthy()
    expect(await screen.findByText('Nenhum dia para mostrar.')).toBeTruthy()
    expect(screen.getByText('Nenhum valor definido.')).toBeTruthy()
    expect(screen.getByText(/Nenhum dia marcado em Novembro de 2026/)).toBeTruthy()
    cleanup()

    logar({ id: 'tv', nome: 'TV', email: 'tv@x', papel: 'VISAO_GERAL' })
    renderTela(<MetasPage />)
    expect(await screen.findByText('Nenhuma meta definida ainda.')).toBeTruthy()
    expect(screen.getByText(/Somente o administrador/)).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Excluir valor' })).toBeNull()
    cleanup()

    fake.quando('GET /metas/dias-sem-meta', [{ data: '2026-11-14', motivo: 'feriado' }])
    fake.quando('GET /metas/valores', [{ id: 'mv1', valor: 500, vigenteDesde: '2026-11-01' }])
    for (const [hoje, texto] of [
      [
        { ...HOJE, temMeta: false, motivoSemMeta: 'DOMINGO', motivo: 'folga' },
        'Hoje não tem meta (Domingo — folga).',
      ],
      [{ ...HOJE, temMeta: false, motivoSemMeta: undefined }, 'Hoje não tem meta (sem meta).'],
    ] as const) {
      fake.quando('GET /metas/hoje', hoje)
      renderTela(<MetasPage />)
      expect(await screen.findByText(texto)).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Remover dia sem meta' })).toBeNull()
      cleanup()
    }
    fake.quando('GET /metas/hoje', new ErroApi(500))
    renderTela(<MetasPage />)
    expect(await screen.findByText('Hoje não tem meta (sem meta).')).toBeTruthy()
  })
})
