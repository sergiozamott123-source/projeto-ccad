// Dashboard › Avaliações: "Ritmo das avaliações" (aprovado por Sérgio em
// 04/12/2026). Regras de contagem em src/lib/ritmoAvaliacoes.ts.
import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, AreaChart, Area, LabelList, ResponsiveContainer } from 'recharts'
import { TrendingUp } from 'lucide-react'
import clsx from 'clsx'
import { COR } from '@/lib/coresCcad'
import { avaliadoresDe, buscarPrimeirasAvaliacoes, montarSerie, type Granularidade } from '@/lib/ritmoAvaliacoes'

// Vocabulário do Portal: Eliminação = vermelho, Guarda Permanente = verde-água.
const COR_ELIM = COR.erro
const COR_GUARDA = COR.primaria
const SEMANAS_VISIVEIS = 12

const fmt = (n: number) => n.toLocaleString('pt-BR')

export function PainelRitmoAvaliacoes() {
  const [gran, setGran] = useState<Granularidade>('mes')
  const [avaliadorId, setAvaliadorId] = useState<string>('')

  const { data: itens, isLoading, isError } = useQuery({
    queryKey: ['ritmo-avaliacoes'],
    queryFn: buscarPrimeirasAvaliacoes,
    staleTime: 5 * 60 * 1000,
  })

  const avaliadores = useMemo(() => avaliadoresDe(itens ?? []), [itens])
  const serie = useMemo(
    () =>
      montarSerie(itens ?? [], gran, {
        avaliadorId: avaliadorId || null,
        ultimos: gran === 'semana' ? SEMANAS_VISIVEIS : undefined,
      }),
    [itens, gran, avaliadorId],
  )

  const atual = serie[serie.length - 1]
  const anterior = serie[serie.length - 2]
  const nomeAvaliador = avaliadores.find(a => a.id === avaliadorId)?.nome

  return (
    <div className="card p-5">
      <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 mb-4">
        <div>
          <h3 className="font-semibold text-gray-900 text-sm mb-0.5 flex items-center gap-1.5">
            <TrendingUp size={15} className="text-teal-600" /> Ritmo das avaliações
          </h3>
          <p className="text-xs text-gray-500">
            Processos avaliados pelos avaliadores, pela data do registro. Cada processo conta uma vez, na primeira
            avaliação (correções depois de devolução não contam de novo).
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap shrink-0">
          <div className="inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5 text-xs" role="group" aria-label="Período">
            {([
              { key: 'mes', label: 'Por mês' },
              { key: 'semana', label: 'Por semana' },
            ] as { key: Granularidade; label: string }[]).map(o => (
              <button
                key={o.key}
                type="button"
                onClick={() => setGran(o.key)}
                className={clsx(
                  'px-3 py-1.5 rounded-md font-medium transition-colors',
                  gran === o.key ? 'bg-white text-teal-700 shadow-sm' : 'text-gray-500 hover:text-gray-700',
                )}
              >
                {o.label}
              </button>
            ))}
          </div>
          <select
            className="input text-xs py-1.5 w-auto"
            aria-label="Avaliador"
            value={avaliadorId}
            onChange={e => setAvaliadorId(e.target.value)}
          >
            <option value="">Todos os avaliadores</option>
            {avaliadores.map(a => (
              <option key={a.id} value={a.id}>
                {a.nome}
              </option>
            ))}
          </select>
        </div>
      </div>

      {isLoading && <p className="text-sm text-gray-500 py-10 text-center">Carregando avaliações…</p>}
      {isError && (
        <p className="text-sm text-red-600 py-10 text-center">Não foi possível carregar as avaliações. Atualize a página.</p>
      )}
      {!isLoading && !isError && !serie.length && (
        <p className="text-sm text-gray-500 py-10 text-center">Ainda não há avaliações registradas no Portal.</p>
      )}

      {!isLoading && !isError && serie.length > 0 && (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-5">
            {[
              { rotulo: gran === 'mes' ? 'Neste mês (até hoje)' : 'Nesta semana', valor: atual?.total ?? 0 },
              { rotulo: gran === 'mes' ? 'Mês anterior' : 'Semana anterior', valor: anterior?.total ?? 0 },
              { rotulo: 'Total desde o início', valor: atual?.acumulado ?? 0 },
            ].map(k => (
              <div key={k.rotulo} className="rounded-lg bg-gray-50 border border-gray-100 px-3 py-3">
                <p className="text-xs text-gray-500">{k.rotulo}</p>
                <p className="text-xl font-bold text-gray-900 tabular-nums">{fmt(k.valor)}</p>
              </div>
            ))}
          </div>

          <div className="flex items-center gap-4 text-xs text-gray-600 mb-1">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: COR_ELIM }} /> Eliminação
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-sm" style={{ background: COR_GUARDA }} /> Guarda Permanente
            </span>
            {nomeAvaliador && <span className="text-gray-500">· só {nomeAvaliador}</span>}
          </div>
          <div
            role="img"
            aria-label={`Processos avaliados por ${gran === 'mes' ? 'mês' : 'semana'}, separados em Eliminação e Guarda Permanente`}
            style={{ width: '100%', height: 260 }}
          >
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={serie} margin={{ top: 18, right: 8, bottom: 4, left: 0 }} barCategoryGap="28%">
                <CartesianGrid vertical={false} stroke={COR.divisoria} />
                <XAxis
                  dataKey="rotulo"
                  tick={{ fontSize: 11, fill: COR.textoSecundario }}
                  axisLine={{ stroke: COR.borda }}
                  tickLine={false}
                  interval={0}
                />
                <YAxis allowDecimals={false} width={36} tick={{ fontSize: 11, fill: COR.textoSecundario }} axisLine={false} tickLine={false} />
                <Tooltip
                  cursor={{ fill: COR.fundo }}
                  formatter={(v, nome) => [fmt(Number(v ?? 0)), nome === 'eliminacao' ? 'Eliminação' : 'Guarda Permanente']}
                  labelFormatter={r => (gran === 'semana' ? `Semana de ${String(r)}` : String(r))}
                />
                <Bar dataKey="eliminacao" stackId="d" fill={COR_ELIM} maxBarSize={28} isAnimationActive={false} />
                <Bar dataKey="guarda" stackId="d" fill={COR_GUARDA} radius={[4, 4, 0, 0]} maxBarSize={28} isAnimationActive={false}>
                  <LabelList
                    dataKey="total"
                    position="top"
                    style={{ fontSize: 11, fill: COR.texto, fontWeight: 600 }}
                    formatter={v => (Number(v) ? fmt(Number(v)) : '')}
                  />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>

          <p className="text-xs font-medium text-gray-600 mt-5 mb-1">Total acumulado</p>
          <div role="img" aria-label="Total acumulado de processos avaliados" style={{ width: '100%', height: 140 }}>
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={serie} margin={{ top: 16, right: 28, bottom: 4, left: 0 }}>
                <CartesianGrid vertical={false} stroke={COR.divisoria} />
                <XAxis dataKey="rotulo" tick={{ fontSize: 11, fill: COR.textoSecundario }} axisLine={{ stroke: COR.borda }} tickLine={false} interval={0} />
                <YAxis allowDecimals={false} width={36} tick={{ fontSize: 11, fill: COR.textoSecundario }} axisLine={false} tickLine={false} />
                <Tooltip formatter={v => [fmt(Number(v ?? 0)), 'Acumulado']} labelFormatter={r => (gran === 'semana' ? `Até a semana de ${String(r)}` : `Até ${String(r)}`)} />
                <Area
                  type="monotone"
                  dataKey="acumulado"
                  stroke={COR.marinho}
                  strokeWidth={2}
                  fill={COR.marinho}
                  fillOpacity={0.08}
                  dot={{ r: 3, fill: COR.marinho, strokeWidth: 0 }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
          {gran === 'semana' && (
            <p className="text-[11px] text-gray-400 mt-2">
              Mostrando as últimas {SEMANAS_VISIVEIS} semanas (segunda a domingo). O acumulado conta desde a primeira avaliação.
            </p>
          )}
        </>
      )}
    </div>
  )
}
