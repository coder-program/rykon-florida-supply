export type PeriodoFuncionamento = { dia: number; abre: string; fecha: string }

export const DIAS_SEMANA = ['Domingo', 'Segunda', 'Terça', 'Quarta', 'Quinta', 'Sexta', 'Sábado']

const PADRAO = { abre: '08:00', fecha: '18:00' }

// Dias e horários de funcionamento do cliente (o motorista vê se está aberto na hora da entrega).
// shortcut: um período por dia na tela (a API aceita mais, ex.: pausa do almoço); abrir para
// vários quando algum cliente precisar
export function HorarioFuncionamentoCampos({
  value,
  onChange,
}: {
  value: PeriodoFuncionamento[]
  onChange: (v: PeriodoFuncionamento[]) => void
}) {
  const doDia = (dia: number) => value.find((p) => p.dia === dia)
  const mudar = (dia: number, periodo: Omit<PeriodoFuncionamento, 'dia'> | null) =>
    onChange(
      [...value.filter((p) => p.dia !== dia), ...(periodo ? [{ dia, ...periodo }] : [])].sort(
        (a, b) => a.dia - b.dia,
      ),
    )

  return (
    <fieldset className="space-y-1.5">
      <legend className="mb-1 text-xs font-medium text-gray-700">
        Dias e horários de funcionamento
      </legend>
      {DIAS_SEMANA.map((nome, dia) => {
        const p = doDia(dia)
        return (
          <div key={nome} className="flex flex-wrap items-center gap-2 text-sm">
            <label className="flex w-28 items-center gap-2 text-gray-700">
              <input
                type="checkbox"
                className="h-4 w-4 accent-green-600"
                checked={!!p}
                onChange={(e) => mudar(dia, e.target.checked ? PADRAO : null)}
              />
              {nome}
            </label>
            {p ? (
              <>
                <input
                  type="time"
                  aria-label={`${nome}: abre às`}
                  value={p.abre}
                  required
                  onChange={(e) => mudar(dia, { abre: e.target.value, fecha: p.fecha })}
                  className="min-h-10 rounded-lg border border-gray-300 px-2"
                />
                <span className="text-gray-500">às</span>
                <input
                  type="time"
                  aria-label={`${nome}: fecha às`}
                  value={p.fecha}
                  required
                  onChange={(e) => mudar(dia, { abre: p.abre, fecha: e.target.value })}
                  className="min-h-10 rounded-lg border border-gray-300 px-2"
                />
              </>
            ) : (
              <span className="text-gray-400">Fechado</span>
            )}
          </div>
        )
      })}
    </fieldset>
  )
}
