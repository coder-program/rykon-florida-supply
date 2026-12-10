export type PeriodoFuncionamento = { dia: number; abre: string; fecha: string }

const DIAS = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb']

// Dia da semana (0 = domingo) e hora "HH:MM" no horário de Brasília
function agoraEmBrasilia(agora: Date) {
  const partes = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(agora)
  const parte = (tipo: string) => partes.find((p) => p.type === tipo)?.value ?? ''
  const dia = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parte('weekday'))
  return { dia, hora: `${parte('hour')}:${parte('minute')}` }
}

// Fecha depois da meia-noite (ex.: 18:00 às 02:00): aberto da abertura até o fim do dia.
// shortcut: a madrugada seguinte não conta como aberta; tratar se algum cliente precisar
const abertoNoPeriodo = (p: PeriodoFuncionamento, hora: string) =>
  p.fecha > p.abre ? hora >= p.abre && hora < p.fecha : hora >= p.abre

/**
 * Situação do estabelecimento agora: aberto (verde) ou fechado (vermelho).
 * null = cliente sem horário cadastrado.
 */
export function situacaoFuncionamento(
  periodos: PeriodoFuncionamento[] | null | undefined,
  agora = new Date(),
): { aberto: boolean; texto: string } | null {
  if (!periodos?.length) return null
  const { dia, hora } = agoraEmBrasilia(agora)
  const hoje = periodos.filter((p) => p.dia === dia).sort((a, b) => a.abre.localeCompare(b.abre))
  const atual = hoje.find((p) => abertoNoPeriodo(p, hora))
  if (atual) return { aberto: true, texto: `Aberto agora · fecha às ${atual.fecha}` }
  const proximo = hoje.find((p) => p.abre > hora)
  return {
    aberto: false,
    texto: proximo
      ? `Fechado agora · abre às ${proximo.abre}`
      : 'Fechado agora · não abre mais hoje',
  }
}

/** "Seg 08:00–18:00 · Sáb 08:00–12:00" (dias sem período ficam fora) */
export function resumoHorario(periodos: PeriodoFuncionamento[] | null | undefined) {
  return [...(periodos ?? [])]
    .sort((a, b) => a.dia - b.dia || a.abre.localeCompare(b.abre))
    .map((p) => `${DIAS[p.dia]} ${p.abre}–${p.fecha}`)
    .join(' · ')
}
