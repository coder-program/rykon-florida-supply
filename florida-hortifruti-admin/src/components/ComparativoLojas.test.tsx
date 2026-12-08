import { beforeEach, describe, expect, it } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { api } from '../lib/api'
import { apiFalsa } from '../test/api-falsa'
import { logar, renderTela } from '../test/render'
import { TODAS_AS_LOJAS, escolherLoja } from '../lib/loja'
import { ComparativoLojas } from './ComparativoLojas'

const DUAS = [
  { id: 'l1', nome: 'Loja 1' },
  { id: 'l2', nome: 'Loja 2' },
]
const linha = (vendas: number, pedidos: number) => ({
  vendas,
  pedidos,
  caixas: 0,
  aReceber: 0,
  receberVencido: 0,
  aPagar: 0,
  entradas: 0,
  saidas: 0,
  saldo: 0,
})
let fake: ReturnType<typeof apiFalsa>

beforeEach(() => {
  logar()
  fake = apiFalsa(api)
    .quando('GET /lojas/minhas', DUAS)
    .quando('GET /relatorios/por-loja', {
      lojas: [
        { lojaId: 'l1', nome: 'Loja 1', ...linha(100, 3) },
        { lojaId: 'l2', nome: 'Loja 2', ...linha(50, 2) },
      ],
      total: linha(150, 5),
    })
})

describe('comparativo por loja', () => {
  it('em "Todas" mostra uma linha por loja e o total do período', async () => {
    escolherLoja(TODAS_AS_LOJAS)
    renderTela(<ComparativoLojas inicio="2026-12-01" fim="2026-12-31" />)
    expect(await screen.findByText('Loja 2')).toBeInTheDocument()
    expect(screen.getByText('Total')).toBeInTheDocument()
    expect(screen.getByText(/150,00/)).toBeInTheDocument()
    expect(fake.feitas('GET', '/relatorios/por-loja')[0].params).toEqual({
      inicio: '2026-12-01',
      fim: '2026-12-31',
    })
  })

  it('com uma loja escolhida não aparece nem consulta', async () => {
    escolherLoja('l1')
    renderTela(<ComparativoLojas inicio="2026-12-01" fim="2026-12-31" />)
    await waitFor(() => expect(fake.feitas('GET', '/lojas/minhas')).toHaveLength(1))
    expect(screen.queryByText('Por loja')).not.toBeInTheDocument()
    expect(fake.feitas('GET', '/relatorios/por-loja')).toHaveLength(0)
  })
})
