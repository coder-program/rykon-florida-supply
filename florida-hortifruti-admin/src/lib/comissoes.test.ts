import { describe, expect, it } from 'vitest'
import { descreverHistorico, tipoRepresentante } from './comissoes'

const h = (acao: string, detalhes: any, pedidoNumero: number | null = 155) => ({
  id: 'h',
  acao,
  data: '2026-12-01T12:00:00Z',
  usuario: 'Ana',
  pedidoNumero,
  detalhes,
})

describe('comissões: textos', () => {
  it('tipo do representante', () => {
    expect(tipoRepresentante({ papel: 'REVENDEDOR', tambemMotorista: true })).toBe(
      'Motorista comercial',
    )
    expect(tipoRepresentante({ papel: 'MOTORISTA' })).toBe('Motorista')
    expect(tipoRepresentante({})).toBe('—')
  })

  it('descreve cada ação do histórico', () => {
    const hugo = { representante: 'Hugo', percentual: 3 }
    expect(descreverHistorico(h('VINCULAR_COMISSAO', { depois: hugo }))).toBe(
      'Representante vinculado do pedido #000155: Hugo (3,00%)',
    )
    expect(
      descreverHistorico(
        h('ALTERAR_COMISSAO', {
          antes: hugo,
          depois: { representante: 'Valderir', percentual: 3 },
        }),
      ),
    ).toBe('Alterou o representante do pedido #000155 de Hugo para Valderir')
    expect(descreverHistorico(h('ALTERAR_COMISSAO', { antes: hugo, depois: hugo }, null))).toBe(
      'Comissão alterada',
    )
    expect(descreverHistorico(h('REMOVER_COMISSAO', { antes: hugo }))).toBe(
      'Comissão removida do pedido #000155 (era Hugo, 3,00%)',
    )
    expect(
      descreverHistorico(
        h('PAGAR_COMISSAO', { valor: 14.85, formaPagamento: 'PIX', data: '2026-11-03T12:00:00Z' }),
      ),
    ).toMatch(
      /^Pagamento da comissão do pedido #000155 registrado: R\$\s14,85 \(Pix, 03\/11\/2026\)$/,
    )
    expect(descreverHistorico(h('PAGAR_COMISSAO', { formaPagamento: 'X' }))).toMatch(/\(X\)$/)
    expect(descreverHistorico(h('ESTORNAR_COMISSAO', { motivo: 'erro' }))).toBe(
      'Pagamento da comissão do pedido #000155 estornado: erro',
    )
    expect(descreverHistorico(h('ESTORNAR_COMISSAO', null))).toMatch(/estornado: $/)
    expect(descreverHistorico(h('OUTRA', {}))).toBe('OUTRA')
  })
})
