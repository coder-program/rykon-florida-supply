import {
  resumoHorario,
  situacaoFuncionamento,
  type PeriodoFuncionamento,
} from '../lib/funcionamento'

// Verde = aberto agora; vermelho = fechado (pelo horário cadastrado no cliente)
export function Funcionamento({
  periodos,
  detalhado = false,
}: {
  periodos?: PeriodoFuncionamento[] | null
  detalhado?: boolean
}) {
  const situacao = situacaoFuncionamento(periodos)
  if (!situacao) {
    return detalhado ? (
      <p className="mt-2 text-xs text-gray-400">Horário de funcionamento não cadastrado</p>
    ) : null
  }
  return (
    <div className="mt-2">
      <span
        className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
          situacao.aberto ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'
        }`}
      >
        <span
          aria-hidden
          className={`h-2 w-2 rounded-full ${situacao.aberto ? 'bg-emerald-500' : 'bg-red-500'}`}
        />
        {situacao.texto}
      </span>
      {detalhado && <p className="mt-1.5 text-xs text-gray-500">{resumoHorario(periodos)}</p>}
    </div>
  )
}
