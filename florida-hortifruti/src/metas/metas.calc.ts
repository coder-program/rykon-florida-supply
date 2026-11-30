// Regras da meta diária de lucro (definidas pelo P.O.):
// - Meta do dia = valor base vigente + o saldo do último dia com meta, nos dois sentidos:
//   o que faltou aumenta a meta do próximo dia; o que sobrou reduz (alívio). Se a sobra passar
//   da meta do dia, o crédito restante continua para os dias seguintes.
// - O acumulado zera todo mês (o cálculo sempre começa no dia 1º).
// - Domingos e dias marcados como "sem meta" (feriados) não têm meta, mas o lucro deles entra
//   no acumulado (compensa as próximas metas).
// - Correção monetária: o valor base é corrigido por uma taxa mensal (ex.: 1,2% a.m.), composta e
//   proporcional aos dias desde que o valor passou a valer (o dia da vigência é o 1º dia).
// - Abatimento (admin/financeiro): o dia marcado como batido não deixa falta; o valor abatido
//   conta como lucro só para a meta.

// vigenteDesde: 'YYYY-MM-DD'; taxaMensal em % (1.2 = 1,2% ao mês)
export type ValorVigente = { valor: number; vigenteDesde: string; taxaMensal?: number };

export type StatusMeta = 'ATINGIDA' | 'COMPENSADA' | 'NAO_ATINGIDA';

export type DiaMeta = {
  data: string; // 'YYYY-MM-DD'
  lucro: number;
  temMeta: boolean;
  motivoSemMeta?: 'DOMINGO' | 'SEM_META' | 'SEM_VALOR';
  base: number; // valor base vigente, sem correção
  reajuste: number; // correção acumulada até o dia
  metaOriginal: number; // base + reajuste, antes de compensar o saldo dos dias anteriores
  acumulado: number; // saldo vindo do(s) dia(s) anterior(es): > 0 faltou, < 0 crédito (sobra)
  meta: number;
  falta: number; // quanto falta (hoje) ou faltou (dias passados) para bater a meta
  saldo: number; // o que o dia deixa para o próximo: > 0 sobra (alívio), < 0 falta
  atingida: boolean;
  // ATINGIDA: o lucro do dia cobriu a meta original; COMPENSADA: bateu graças a crédito anterior
  // ou abatimento; null: sem meta ou em andamento sem bater
  status: StatusMeta | null;
  emAndamento: boolean; // é hoje
  abatimento: number; // valor abatido à mão
  marcadaBatida: boolean;
};

export type Abatimento = { batida: boolean; valor: number };

export function diaDaSemana(data: string) {
  const [y, m, d] = data.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay(); // 0 = domingo
}

export function diasDoMes(mes: string, ate?: string) {
  const [y, m] = mes.split('-').map(Number);
  const total = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const dias: string[] = [];
  for (let d = 1; d <= total; d++) {
    const data = `${mes}-${String(d).padStart(2, '0')}`;
    if (ate && data > ate) break;
    dias.push(data);
  }
  return dias;
}

function vigenteEm(data: string, valores: ValorVigente[]) {
  let atual: ValorVigente | null = null;
  for (const v of [...valores].sort((a, b) => a.vigenteDesde.localeCompare(b.vigenteDesde))) {
    if (v.vigenteDesde <= data) atual = v;
  }
  return atual;
}

export function valorVigenteEm(data: string, valores: ValorVigente[]) {
  return vigenteEm(data, valores)?.valor ?? null;
}

const centavos = (n: number) => Math.round(n * 100) / 100;

/** Dias de `inicio` até `fim` contando os dois (mesmo dia = 1) */
export function diasCorridos(inicio: string, fim: string) {
  const ms = Date.parse(`${fim}T00:00:00Z`) - Date.parse(`${inicio}T00:00:00Z`);
  return Math.round(ms / 86_400_000) + 1;
}

/** Correção composta de `taxaMensal`% ao mês sobre `valor` por `dias` (mês de 30 dias) */
export function reajusteComposto(valor: number, taxaMensal: number, dias: number) {
  if (!(taxaMensal > 0) || !(dias > 0)) return 0;
  return centavos(valor * ((1 + taxaMensal / 100) ** (dias / 30) - 1));
}

export function calcularMetasDoMes(params: {
  dias: string[]; // dias do mês até hoje, em ordem
  hoje: string;
  valores: ValorVigente[];
  diasSemMeta: Set<string>;
  lucroPorDia: Map<string, number>;
  abatimentos?: Map<string, Abatimento>;
}): DiaMeta[] {
  const { dias, hoje, valores, diasSemMeta, lucroPorDia, abatimentos = new Map() } = params;
  let acumulado = 0;

  return dias.map((data) => {
    const lucro = centavos(lucroPorDia.get(data) ?? 0);
    const emAndamento = data === hoje;
    const vigente = vigenteEm(data, valores);
    const base = vigente?.valor ?? null;

    const motivoSemMeta =
      diaDaSemana(data) === 0
        ? 'DOMINGO'
        : diasSemMeta.has(data)
          ? 'SEM_META'
          : base === null || base <= 0
            ? 'SEM_VALOR'
            : undefined;

    if (motivoSemMeta) {
      // Domingo e feriado: sem meta, mas o lucro compensa as próximas metas. Antes de existir
      // meta (SEM_VALOR) não há acúmulo.
      const anterior = acumulado;
      if (motivoSemMeta !== 'SEM_VALOR') acumulado = centavos(acumulado - lucro);
      return {
        data,
        lucro,
        temMeta: false,
        motivoSemMeta,
        base: 0,
        reajuste: 0,
        metaOriginal: 0,
        acumulado: anterior,
        meta: 0,
        falta: 0,
        saldo: centavos(-acumulado),
        atingida: false,
        status: null,
        emAndamento,
        abatimento: 0,
        marcadaBatida: false,
      };
    }

    const reajuste = reajusteComposto(
      base!,
      vigente!.taxaMensal ?? 0,
      diasCorridos(vigente!.vigenteDesde, data),
    );
    const metaOriginal = centavos(base! + reajuste);
    const metaBruta = centavos(metaOriginal + acumulado); // negativa = crédito maior que a meta
    const meta = Math.max(0, metaBruta);
    const abatido = abatimentos.get(data);
    const abatimento = centavos(abatido?.valor ?? 0);
    const marcadaBatida = !!abatido?.batida;
    let proximo = centavos(metaBruta - lucro - abatimento);
    if (marcadaBatida) proximo = Math.min(0, proximo); // batida à mão não deixa falta
    const falta = Math.max(0, proximo);
    const atingida = falta === 0;
    const status: StatusMeta | null = !atingida
      ? emAndamento
        ? null
        : 'NAO_ATINGIDA'
      : lucro >= metaOriginal && !marcadaBatida
        ? 'ATINGIDA'
        : 'COMPENSADA';
    const dia: DiaMeta = {
      data,
      lucro,
      temMeta: true,
      base: base!,
      reajuste,
      metaOriginal,
      acumulado,
      meta,
      falta,
      saldo: centavos(-proximo),
      atingida,
      status,
      emAndamento,
      abatimento,
      marcadaBatida,
    };
    acumulado = proximo; // falta aumenta, sobra reduz a meta do próximo dia com meta
    return dia;
  });
}

// Suplementação da meta: valor abatido à mão (ex.: aporte de sócio). Cada uma vale até a próxima
// ser registrada; a última fica "em andamento" até hoje. A perda estimada de poder de compra é
// a taxa mensal proporcional aos dias de duração.
export type Suplementacao = { data: string; valor: number; motivo: string };

export function historicoSuplementacoes(
  lista: Suplementacao[],
  hoje: string,
  taxaEm: (data: string) => number,
) {
  const ordenada = [...lista].sort((a, b) => a.data.localeCompare(b.data));
  return ordenada.map((s, i) => {
    const proxima = ordenada[i + 1];
    const fim = proxima?.data ?? hoje;
    const dias = Math.max(0, diasCorridos(s.data, fim) - 1);
    const taxa = taxaEm(s.data);
    const perda = centavos((s.valor * taxa * dias) / 3000);
    return {
      ...s,
      dataFinal: proxima?.data ?? null,
      emAndamento: !proxima,
      dias,
      taxaMensal: taxa,
      perdaEstimada: perda,
      valorReal: centavos(s.valor - perda),
    };
  });
}
