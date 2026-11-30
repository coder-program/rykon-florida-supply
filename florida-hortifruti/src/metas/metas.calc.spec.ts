import { describe, expect, it } from 'vitest';
import {
  calcularMetasDoMes,
  diaDaSemana,
  diasCorridos,
  diasDoMes,
  historicoSuplementacoes,
  reajusteComposto,
  valorVigenteEm,
} from './metas.calc';

// Novembro/2026: dia 1 é domingo
const base = (
  lucros: Record<string, number>,
  extra: Partial<Parameters<typeof calcularMetasDoMes>[0]> = {},
) =>
  calcularMetasDoMes({
    dias: diasDoMes('2026-11', '2026-11-07'),
    hoje: '2026-11-07',
    valores: [{ valor: 1000, vigenteDesde: '2026-01-01' }],
    diasSemMeta: new Set(),
    lucroPorDia: new Map(Object.entries(lucros)),
    ...extra,
  });

const dia = (r: ReturnType<typeof base>, data: string) => r.find((d) => d.data === data)!;

describe('diasDoMes', () => {
  it('lista o mês inteiro, inclusive fevereiro bissexto', () => {
    expect(diasDoMes('2026-11')).toHaveLength(30);
    expect(diasDoMes('2028-02')).toHaveLength(29);
    expect(diasDoMes('2026-02').at(-1)).toBe('2026-02-28');
  });

  it('para no dia informado', () => {
    expect(diasDoMes('2026-11', '2026-11-03')).toEqual(['2026-11-01', '2026-11-02', '2026-11-03']);
  });
});

describe('diaDaSemana', () => {
  it('reconhece domingo', () => {
    expect(diaDaSemana('2026-11-01')).toBe(0);
    expect(diaDaSemana('2026-11-02')).toBe(1);
  });
});

describe('valorVigenteEm', () => {
  const valores = [
    { valor: 2000, vigenteDesde: '2026-11-10' },
    { valor: 1000, vigenteDesde: '2026-11-01' },
  ];
  it('usa o último valor vigente até a data', () => {
    expect(valorVigenteEm('2026-11-09', valores)).toBe(1000);
    expect(valorVigenteEm('2026-11-10', valores)).toBe(2000);
  });
  it('sem valor anterior devolve null', () => {
    expect(valorVigenteEm('2026-10-31', valores)).toBeNull();
  });
});

describe('calcularMetasDoMes', () => {
  it('domingo não tem meta', () => {
    const d = dia(base({}), '2026-11-01');
    expect(d.temMeta).toBe(false);
    expect(d.motivoSemMeta).toBe('DOMINGO');
  });

  it('o que faltou passa para o próximo dia com meta', () => {
    const r = base({ '2026-11-02': 600 });
    expect(dia(r, '2026-11-02').falta).toBe(400);
    expect(dia(r, '2026-11-03').acumulado).toBe(400);
    expect(dia(r, '2026-11-03').meta).toBe(1400);
  });

  it('sobra reduz a meta do dia seguinte (exemplo do cliente)', () => {
    const r = base(
      { '2026-11-02': 1708.6 },
      { valores: [{ valor: 1250, vigenteDesde: '2026-01-01' }] },
    );
    expect(dia(r, '2026-11-02').saldo).toBe(458.6);
    expect(dia(r, '2026-11-03').acumulado).toBe(-458.6);
    expect(dia(r, '2026-11-03').meta).toBe(791.4);
  });

  it('crédito maior que a meta continua para os dias seguintes', () => {
    const r = base({ '2026-11-02': 3500 });
    // Sobra de 2.500 cobre a meta de 1.000 por dois dias e ainda abate 500 do terceiro
    expect(dia(r, '2026-11-03').acumulado).toBe(-2500);
    expect(dia(r, '2026-11-03').meta).toBe(0);
    expect(dia(r, '2026-11-03').atingida).toBe(true);
    expect(dia(r, '2026-11-04').acumulado).toBe(-1500);
    expect(dia(r, '2026-11-04').meta).toBe(0);
    expect(dia(r, '2026-11-05').acumulado).toBe(-500);
    expect(dia(r, '2026-11-05').meta).toBe(500);
  });

  it('falta e sobra se compensam', () => {
    const r = base({ '2026-11-02': 600, '2026-11-03': 1600 });
    expect(dia(r, '2026-11-02').saldo).toBe(-400);
    expect(dia(r, '2026-11-03').meta).toBe(1400);
    expect(dia(r, '2026-11-04').meta).toBe(800);
  });

  it('dia sem meta não mexe no acumulado', () => {
    const r = base({ '2026-11-02': 0 }, { diasSemMeta: new Set(['2026-11-03']) });
    expect(dia(r, '2026-11-03').motivoSemMeta).toBe('SEM_META');
    expect(dia(r, '2026-11-04').acumulado).toBe(1000);
  });

  it('sem valor definido não tem meta', () => {
    const r = base({}, { valores: [] });
    expect(r.every((d) => !d.temMeta)).toBe(true);
    expect(dia(r, '2026-11-02').motivoSemMeta).toBe('SEM_VALOR');
  });

  it('valor abatido conta como lucro só para a meta', () => {
    const r = base(
      { '2026-11-02': 600 },
      { abatimentos: new Map([['2026-11-02', { batida: false, valor: 300 }]]) },
    );
    expect(dia(r, '2026-11-02').lucro).toBe(600);
    expect(dia(r, '2026-11-02').falta).toBe(100);
    expect(dia(r, '2026-11-03').acumulado).toBe(100);
  });

  it('dia marcado como batido não deixa falta', () => {
    const r = base({}, { abatimentos: new Map([['2026-11-02', { batida: true, valor: 0 }]]) });
    expect(dia(r, '2026-11-02').atingida).toBe(true);
    expect(dia(r, '2026-11-02').marcadaBatida).toBe(true);
    expect(dia(r, '2026-11-03').meta).toBe(1000);
  });

  it('arredonda centavos', () => {
    const r = base({ '2026-11-02': 999.995 });
    expect(dia(r, '2026-11-02').lucro).toBe(1000);
  });

  it('marca o dia de hoje como em andamento', () => {
    expect(dia(base({}), '2026-11-07').emAndamento).toBe(true);
    expect(dia(base({}), '2026-11-06').emAndamento).toBe(false);
  });

  it('lucro do domingo e do feriado entra no acumulado', () => {
    // Sábado 07 faltou 1.000; domingo 08 lucrou 300; segunda 09 começa devendo 700
    const r = calcularMetasDoMes({
      dias: diasDoMes('2026-11', '2026-11-10'),
      hoje: '2026-11-10',
      valores: [{ valor: 1000, vigenteDesde: '2026-01-01' }],
      diasSemMeta: new Set(['2026-11-10']),
      lucroPorDia: new Map([
        ['2026-11-02', 1000],
        ['2026-11-03', 1000],
        ['2026-11-04', 1000],
        ['2026-11-05', 1000],
        ['2026-11-06', 1000],
        ['2026-11-08', 300],
        ['2026-11-10', 50],
      ]),
    });
    expect(dia(r, '2026-11-08').acumulado).toBe(1000);
    expect(dia(r, '2026-11-08').saldo).toBe(-700);
    expect(dia(r, '2026-11-09').acumulado).toBe(700);
    expect(dia(r, '2026-11-10').saldo).toBe(-1650);
  });

  it('status: atingida, compensada e não atingida', () => {
    const r = base({ '2026-11-02': 1500, '2026-11-03': 600, '2026-11-04': 100 });
    expect(dia(r, '2026-11-02').status).toBe('ATINGIDA');
    // Lucro 600 abaixo da meta original de 1.000, coberto pela sobra de 500
    expect(dia(r, '2026-11-03').status).toBe('COMPENSADA');
    expect(dia(r, '2026-11-04').status).toBe('NAO_ATINGIDA');
    expect(dia(r, '2026-11-07').status).toBeNull(); // hoje, ainda sem bater
    const batida = base({}, { abatimentos: new Map([['2026-11-02', { batida: true, valor: 0 }]]) });
    expect(dia(batida, '2026-11-02').status).toBe('COMPENSADA');
  });

  it('corrige a meta base pela taxa mensal (exemplo do cliente: 10º dia)', () => {
    const r = base({}, { valores: [{ valor: 1250, vigenteDesde: '2026-10-29', taxaMensal: 1.2 }] });
    // 29/10 é o 1º dia: 07/11 é o 10º
    expect(dia(r, '2026-11-07').reajuste).toBe(4.98);
    expect(dia(r, '2026-11-07').metaOriginal).toBe(1254.98);
    expect(dia(r, '2026-11-07').base).toBe(1250);
  });
});

describe('reajusteComposto e diasCorridos', () => {
  it('conta o dia inicial e compõe a taxa', () => {
    expect(diasCorridos('2026-11-01', '2026-11-01')).toBe(1);
    expect(diasCorridos('2026-11-01', '2026-11-10')).toBe(10);
    expect(reajusteComposto(1250, 1.2, 30)).toBe(15);
    expect(reajusteComposto(1250, 0, 30)).toBe(0);
    expect(reajusteComposto(1250, 1.2, 0)).toBe(0);
  });
});

describe('historicoSuplementacoes', () => {
  it('fecha o período anterior e mantém a última em andamento (exemplo do cliente)', () => {
    const h = historicoSuplementacoes(
      [
        { data: '2026-11-13', valor: 1500, motivo: 'Suplementação atual' },
        { data: '2026-11-05', valor: 2000, motivo: 'Complemento da meta' },
        { data: '2026-11-09', valor: 2500, motivo: 'Ajuste de meta' },
      ],
      '2026-11-17',
      () => 1.2,
    );
    expect(h.map((s) => [s.data, s.dataFinal, s.dias, s.emAndamento])).toEqual([
      ['2026-11-05', '2026-11-09', 4, false],
      ['2026-11-09', '2026-11-13', 4, false],
      ['2026-11-13', null, 4, true],
    ]);
    expect(h[0].perdaEstimada).toBe(3.2);
    expect(h[0].valorReal).toBe(1996.8);
    expect(h[2].perdaEstimada).toBe(2.4);
  });
});
