// Fase 22 — passo "Data do último despacho" na tela de avaliação.
// O avaliador, com o processo físico na mão, informa a data do último
// despacho ou explica por que ela não existe. Sem isso a avaliação não
// pode ser concluída (ver src/lib/despachoAvaliacao.ts).
import { CalendarClock, Check, AlertTriangle } from 'lucide-react'
import clsx from 'clsx'
import { format } from 'date-fns'
import {
  MIN_JUSTIFICATIVA,
  ROTULO_SITUACAO,
  type DespachoForm,
  type DespachoPrecisao,
  type DespachoSituacao,
} from '@/lib/despachoAvaliacao'

interface Props {
  numero: number
  form: DespachoForm
  onChange: (f: DespachoForm) => void
  completo: boolean
  ehEliminacao: boolean
}

const OPCOES: { valor: DespachoSituacao; texto: string; ajuda?: string }[] = [
  { valor: 'data', texto: 'Informar a data do último despacho' },
  { valor: 'sem_data', texto: ROTULO_SITUACAO.sem_data },
  { valor: 'outros', texto: 'Outros', ajuda: 'Data ilegível, folhas faltando, despacho sem data etc.' },
]

const PRECISOES: { valor: DespachoPrecisao; texto: string }[] = [
  { valor: 'dia', texto: 'Data completa' },
  { valor: 'mes', texto: 'Só mês e ano' },
  { valor: 'ano', texto: 'Só o ano' },
]

export function DespachoPasso({ numero, form, onChange, completo, ehEliminacao }: Props) {
  const set = (parcial: Partial<DespachoForm>) => onChange({ ...form, ...parcial })
  const semData = form.situacao === 'sem_data' || form.situacao === 'outros'
  const faltam = Math.max(0, MIN_JUSTIFICATIVA - form.justificativa.trim().length)

  return (
    <div className="flex items-start gap-3 mt-4 pt-4 border-t border-gray-100">
      <span
        className={clsx(
          'shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border mt-0.5 transition-colors',
          completo ? 'bg-teal-50 border-teal-200 text-teal-600' : 'bg-teal-500 border-teal-500 text-white',
        )}
      >
        {completo ? <Check size={14} /> : numero}
      </span>
      <div className="flex-1 min-w-0">
        <p className="font-semibold text-gray-900 text-sm mb-0.5 flex items-center gap-1.5 flex-wrap">
          <CalendarClock size={14} className="text-teal-600" /> Data do último despacho
          <span className="text-[11px] font-medium text-red-600">obrigatório</span>
        </p>
        <p className="text-xs text-gray-500 mb-2">
          Confira no processo físico. O prazo de guarda começa a contar desta data.
        </p>

        <div className="space-y-2" role="radiogroup" aria-label="Data do último despacho">
          {OPCOES.map(op => {
            const ativo = form.situacao === op.valor
            return (
              <label
                key={op.valor}
                className={clsx(
                  'flex items-start gap-2.5 rounded-lg border px-3 py-2 text-sm cursor-pointer transition-colors',
                  ativo ? 'border-teal-400 bg-teal-50' : 'border-gray-200 hover:bg-gray-50',
                )}
              >
                <input
                  type="radio"
                  name="despacho-situacao"
                  className="mt-1"
                  checked={ativo}
                  onChange={() => set({ situacao: op.valor })}
                />
                <span className="flex-1">
                  <span className="text-gray-800">{op.texto}</span>
                  {op.ajuda && <span className="block text-xs text-gray-500">{op.ajuda}</span>}
                </span>
              </label>
            )
          })}
        </div>

        {form.situacao === 'data' && (
          <div className="mt-3 rounded-lg border border-gray-200 bg-white px-3 py-3 space-y-2.5">
            <div className="flex flex-wrap gap-1.5">
              {PRECISOES.map(p => (
                <button
                  key={p.valor}
                  type="button"
                  onClick={() => set({ precisao: p.valor })}
                  className={clsx(
                    'rounded-full border px-3 py-1 text-xs font-medium',
                    form.precisao === p.valor
                      ? 'border-teal-500 bg-teal-500 text-white'
                      : 'border-gray-300 text-gray-600 hover:bg-gray-50',
                  )}
                >
                  {p.texto}
                </button>
              ))}
            </div>
            {form.precisao === 'dia' && (
              <input type="date" className="input w-48" value={form.dia} onChange={e => set({ dia: e.target.value })} />
            )}
            {form.precisao === 'mes' && (
              <input type="month" className="input w-48" value={form.mes} onChange={e => set({ mes: e.target.value })} />
            )}
            {form.precisao === 'ano' && (
              <input
                type="number"
                inputMode="numeric"
                min={1900}
                max={new Date().getFullYear()}
                placeholder="1991"
                className="input w-32"
                value={form.ano}
                onChange={e => set({ ano: e.target.value })}
              />
            )}
            {form.precisao !== 'dia' && (
              <p className="text-xs text-gray-500">
                O sistema considera o último dia do período informado. Assim a eliminação nunca é antecipada.
              </p>
            )}
            {form.veioDoProtocolo && (
              <p className="text-xs text-amber-700">
                Esta data veio da entrada da caixa
                {form.dia ? ` (${format(new Date(form.dia + 'T12:00:00'), 'dd/MM/yyyy')})` : ''}. Confira com o
                processo e corrija se precisar.
              </p>
            )}
            <label className="flex items-start gap-2 text-sm text-gray-800 cursor-pointer">
              <input
                type="checkbox"
                className="mt-1"
                checked={form.conferido}
                onChange={e => set({ conferido: e.target.checked })}
              />
              Conferi esta data no processo físico.
            </label>
          </div>
        )}

        {semData && (
          <div className="mt-3 space-y-1.5">
            <label className="block text-xs font-medium text-gray-700" htmlFor="despacho-justificativa">
              Explique o que há no processo sobre a última movimentação
            </label>
            <textarea
              id="despacho-justificativa"
              rows={3}
              className="input w-full"
              placeholder="Ex.: a última folha tem um carimbo sem data; o despacho anterior é de 1992."
              value={form.justificativa}
              onChange={e => set({ justificativa: e.target.value })}
            />
            {faltam > 0 && <p className="text-xs text-gray-500">Faltam {faltam} caracteres.</p>}
            {ehEliminacao && (
              <p className="text-xs text-amber-700 flex items-start gap-1.5">
                <AlertTriangle size={12} className="mt-0.5 shrink-0" />
                Sem data, a eliminação deste processo fica pendente até a Coordenação decidir.
              </p>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
