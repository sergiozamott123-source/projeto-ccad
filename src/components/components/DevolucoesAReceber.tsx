// Lista "Caixas devolvidas pelos avaliadores" (Fase 23) — o Protocolo confere
// a caixa física e confirma o recebimento, completando o TDPA. A lista vem
// sempre do banco (não some ao trocar de tela) e fica vazia/escondida quando
// não há nada esperando. Aparece em Distribuição de caixas (Ana), em
// Conferência de Caixas e em Conferir avaliações (Ariadne e Júlia).
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { PackageCheck, FileSignature, AlertTriangle, Download } from 'lucide-react'
import { format } from 'date-fns'
import clsx from 'clsx'
import { useAuth } from '@/contexts/AuthContext'
import {
  codigoTdpa,
  confirmarRecebimento,
  devolucaoAtrasada,
  gerarTdpaPdf,
  previaDeclaracaoRecebimento,
  rotuloCaixa,
  textoTempoDesde,
  useDevolucoesAReceber,
  type DevolucaoComNomes,
} from '@/lib/devolucoesCaixas'

export function DevolucoesAReceber() {
  const { profile, isCoord } = useAuth()
  const qc = useQueryClient()
  const podeConfirmar = isCoord || !!profile?.pode_criar_requisicoes || !!profile?.pode_confirmar_eliminacoes
  const { data: devolucoes } = useDevolucoesAReceber(podeConfirmar)
  const [abertoId, setAbertoId] = useState<string | null>(null)
  const [observacao, setObservacao] = useState('')
  const [erro, setErro] = useState<string | null>(null)

  const confirmar = useMutation({
    mutationFn: (d: DevolucaoComNomes) => confirmarRecebimento(d.id, observacao),
    onSuccess: async d => {
      setAbertoId(null)
      setObservacao('')
      setErro(null)
      qc.invalidateQueries({ queryKey: ['devolucoes-a-receber'] })
      qc.invalidateQueries({ queryKey: ['devolucoes-lista'] })
      qc.invalidateQueries({ queryKey: ['fluxo-caixas'] })
      try {
        await gerarTdpaPdf(d.id)
      } catch {
        /* recebimento já registrado; o PDF pode ser baixado de novo em "CEPAs, CRPAs e TDPAs" */
      }
    },
    onError: (e: unknown) => setErro(e instanceof Error ? e.message : 'Não consegui confirmar. Tente de novo.'),
  })

  if (!podeConfirmar || !devolucoes || devolucoes.length === 0) return null

  return (
    <div className="card p-5 border-2 border-amber-300 bg-amber-50/40">
      <div className="flex items-start gap-3 mb-3">
        <PackageCheck className="text-amber-700 mt-0.5" size={20} />
        <div>
          <h2 className="font-semibold text-gray-900">
            Caixas devolvidas pelos avaliadores: confirme o recebimento ({devolucoes.length})
          </h2>
          <p className="text-xs text-gray-600 mt-0.5">
            O avaliador registrou que entregou estas caixas ao Protocolo. Confira a caixa física (o PDF traz a relação
            dos processos) e clique em <strong>Confirmar recebimento</strong>. Se faltar algum processo, escreva na
            ressalva. Depois de 3 dias sem confirmação, a Coordenação é avisada.
          </p>
        </div>
      </div>

      <div className="space-y-2">
        {devolucoes.map(d => {
          const atrasada = devolucaoAtrasada(d)
          const caixa = rotuloCaixa(d.caixa)
          const tdpa = codigoTdpa(d.numero_sequencial, d.ano)
          return (
            <div
              key={d.id}
              className={clsx(
                'rounded-lg border bg-white px-3 py-2.5',
                atrasada ? 'border-red-300' : 'border-gray-200',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="text-sm min-w-0">
                  <p>
                    <span className="font-semibold text-gray-900">Caixa {caixa}</span>
                    <span className="text-gray-500"> — {d.avaliador?.nome ?? '—'} — {d.qtd_processos} processo(s)</span>
                  </p>
                  <p className="text-xs text-gray-500 mt-0.5">
                    {tdpa} · entregue em {format(new Date(d.entregue_em), "dd/MM/yyyy 'às' HH:mm")} ({textoTempoDesde(d.entregue_em)})
                  </p>
                  {atrasada && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs font-medium text-red-700">
                      <AlertTriangle size={12} /> Mais de 3 dias sem confirmação
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => gerarTdpaPdf(d.id)}
                    className="flex items-center gap-1.5 text-xs font-medium text-gray-600 hover:text-gray-900 border border-gray-300 rounded-full px-3 py-1.5"
                    title="Baixar o TDPA com a relação dos processos, para conferir a caixa"
                  >
                    <Download size={13} /> Relação
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setErro(null)
                      setObservacao('')
                      setAbertoId(v => (v === d.id ? null : d.id))
                    }}
                    className="flex items-center gap-1.5 text-xs font-semibold text-white bg-amber-600 hover:bg-amber-700 rounded-full px-3 py-1.5"
                  >
                    <PackageCheck size={13} /> Confirmar recebimento
                  </button>
                </div>
              </div>

              {abertoId === d.id && (
                <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs">
                  <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-gray-900">
                    <FileSignature size={13} /> Recebimento da devolução ({tdpa})
                  </p>
                  <p className="mb-2 leading-relaxed text-gray-700">
                    {previaDeclaracaoRecebimento(d.avaliador?.nome ?? '—', caixa, d.qtd_processos, tdpa)}
                  </p>
                  <label className="mb-1 block font-medium text-gray-700" htmlFor={`obs-${d.id}`}>
                    Ressalva (opcional) — use só se a caixa chegou com diferença
                  </label>
                  <textarea
                    id={`obs-${d.id}`}
                    className="input mb-2 text-xs"
                    rows={2}
                    maxLength={500}
                    placeholder="Ex.: faltou o processo 1234/2010"
                    value={observacao}
                    onChange={e => setObservacao(e.target.value)}
                  />
                  <p className="mb-3 text-gray-500">
                    Ao confirmar, você assina eletronicamente este recebimento
                    {profile?.nome ? ` em seu nome (${profile.nome})` : ''} e o TDPA completo é baixado.
                  </p>
                  {erro && <p className="mb-2 text-red-600">{erro}</p>}
                  <div className="flex gap-2">
                    <button
                      className="btn-primary px-3 py-1.5 text-xs"
                      disabled={confirmar.isPending}
                      onClick={() => confirmar.mutate(d)}
                    >
                      {confirmar.isPending ? 'Confirmando…' : 'Confirmar recebimento e completar o TDPA'}
                    </button>
                    <button type="button" className="text-gray-500 hover:text-gray-700" onClick={() => setAbertoId(null)}>
                      Cancelar
                    </button>
                  </div>
                </div>
              )}
            </div>
          )
        })}
      </div>
    </div>
  )
}
