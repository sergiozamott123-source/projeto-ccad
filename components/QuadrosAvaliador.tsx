import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { PackageCheck, PencilLine, ArrowRight, Undo2, FileSignature, Clock3, Download, AlertTriangle } from 'lucide-react'
import { format } from 'date-fns'
import clsx from 'clsx'
import type { CaixaParaDevolver, CorrecaoDaCoordenacao } from '@/lib/caixasAvaliador'
import { useAuth } from '@/contexts/AuthContext'
import {
  codigoTdpa,
  devolucaoAtrasada,
  gerarTdpaPdf,
  previaDeclaracaoEntrega,
  registrarEntrega,
} from '@/lib/devolucoesCaixas'

/**
 * Quadro verde "Devolva ao Protocolo" — aparece quando o avaliador terminou
 * de avaliar todos os processos de uma caixa. Desde a Fase 23 (17/12/2026)
 * o avaliador registra a entrega com o botão "Entreguei ao Protocolo", que
 * gera o TDPA; a caixa sai da lista quando o Protocolo confirma o recebimento.
 */
export function QuadroCaixasParaDevolver({
  caixas,
  onAbrir,
}: {
  caixas: CaixaParaDevolver[]
  onAbrir: (caixaNumero: string) => void
}) {
  const { profile } = useAuth()
  const qc = useQueryClient()
  const [confirmando, setConfirmando] = useState<string | null>(null) // requisicaoId
  const [erro, setErro] = useState<string | null>(null)

  const entregar = useMutation({
    mutationFn: (c: CaixaParaDevolver) => registrarEntrega(c.requisicaoId),
    onSuccess: async nova => {
      setConfirmando(null)
      setErro(null)
      await qc.invalidateQueries({ queryKey: ['caixas-para-devolver'] })
      qc.invalidateQueries({ queryKey: ['minhas-devolucoes'] })
      try {
        await gerarTdpaPdf(nova.id)
      } catch {
        /* o registro já foi feito; o PDF pode ser baixado de novo no botão "Baixar TDPA" */
      }
    },
    onError: (e: unknown) => setErro(e instanceof Error ? e.message : 'Não consegui registrar a entrega. Tente de novo.'),
  })

  if (caixas.length === 0) return null
  const aEntregar = caixas.filter(c => !c.entrega)
  const entregues = caixas.filter(c => c.entrega)

  return (
    <div id="quadro-para-devolver" className="mb-5 rounded-xl border border-emerald-300 bg-emerald-50 p-4">
      <h3 className="flex items-center gap-2 font-semibold text-emerald-900">
        <PackageCheck size={16} />
        {aEntregar.length > 0
          ? `Devolva ao Protocolo: ${aEntregar.length} ${aEntregar.length === 1 ? 'caixa avaliada' : 'caixas avaliadas'}`
          : `${entregues.length === 1 ? 'Caixa entregue' : 'Caixas entregues'}: aguardando o Protocolo confirmar`}
      </h3>
      <p className="mt-0.5 text-xs text-gray-700">
        Ao terminar uma caixa, <strong>entregue os processos físicos ao Protocolo</strong> o quanto antes. Na hora em que
        entregar, clique em <strong>"Entreguei ao Protocolo"</strong>: o sistema registra a data e a hora e gera o
        TDPA (Termo de Devolução de Processos Avaliados), assinado em seu nome.
      </p>
      <p className="mt-1 text-xs text-gray-600">
        Depois, o Protocolo confirma no Portal que recebeu. Aí a caixa sai desta lista.
      </p>

      <div className="mt-3 space-y-2">
        {caixas.map(c => {
          const atrasada = c.entrega && devolucaoAtrasada({ entregue_em: c.entrega.entregueEm, recebido_em: null })
          return (
            <div key={c.requisicaoId} className="rounded-lg border border-emerald-200 bg-white px-3 py-2">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-gray-900">
                    <span className="font-bold">Caixa {c.caixaEtiqueta ?? c.caixaNumero}</span>
                    {c.caixaEtiqueta && <span className="text-xs text-gray-500"> (sistema: {c.caixaNumero})</span>}
                    {' · '}
                    {c.total} {c.total === 1 ? 'processo avaliado' : 'processos avaliados'}
                  </p>
                  {c.entrega && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-amber-800">
                      <Clock3 size={12} />
                      Entregue em {format(new Date(c.entrega.entregueEm), "dd/MM 'às' HH:mm")} (
                      {codigoTdpa(c.entrega.numeroSequencial, c.entrega.ano)}) · aguardando o Protocolo confirmar
                    </p>
                  )}
                  {atrasada && (
                    <p className="mt-0.5 flex items-center gap-1 text-xs text-red-700">
                      <AlertTriangle size={12} />
                      Já passou de 3 dias. A Coordenação foi avisada para cobrar a confirmação do Protocolo.
                    </p>
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={() => onAbrir(c.caixaNumero)}
                    className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline"
                  >
                    Ver a caixa <ArrowRight size={12} />
                  </button>
                  {c.entrega ? (
                    <button
                      type="button"
                      onClick={() => gerarTdpaPdf(c.entrega!.devolucaoId)}
                      className="inline-flex items-center gap-1.5 rounded-full border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:text-gray-900"
                    >
                      <Download size={13} /> Baixar TDPA
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setErro(null)
                        setConfirmando(v => (v === c.requisicaoId ? null : c.requisicaoId))
                      }}
                      className="inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <PackageCheck size={13} /> Entreguei ao Protocolo
                    </button>
                  )}
                </div>
              </div>

              {confirmando === c.requisicaoId && !c.entrega && (
                <div className="mt-3 rounded-lg border border-emerald-200 bg-emerald-50/60 p-3 text-xs">
                  <p className="mb-1.5 flex items-center gap-1.5 font-semibold text-gray-900">
                    <FileSignature size={13} /> Termo de Devolução de Processos Avaliados (TDPA)
                  </p>
                  <p className="mb-2 leading-relaxed text-gray-700">{previaDeclaracaoEntrega(c.caixaRotulo, c.total)}</p>
                  <p className="mb-3 text-gray-500">
                    Só confirme se você <strong>já entregou</strong> a caixa física. Ao confirmar, você assina
                    eletronicamente esta entrega{profile?.nome ? ` em seu nome (${profile.nome})` : ''} e o PDF é baixado.
                  </p>
                  {erro && <p className="mb-2 text-red-600">{erro}</p>}
                  <div className="flex gap-2">
                    <button
                      className="btn-primary px-3 py-1.5 text-xs"
                      disabled={entregar.isPending}
                      onClick={() => entregar.mutate(c)}
                    >
                      {entregar.isPending ? 'Registrando…' : 'Confirmar entrega e gerar TDPA'}
                    </button>
                    <button type="button" className="text-gray-500 hover:text-gray-700" onClick={() => setConfirmando(null)}>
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

/**
 * Quadro azul "Corrigidos pela Coordenação" — só informa: mostra o código que
 * o avaliador usou e o código que ficou depois da conferência.
 */
export function QuadroCorrigidos({ itens }: { itens: CorrecaoDaCoordenacao[] }) {
  if (itens.length === 0) return null

  return (
    <div className="mb-5 rounded-xl border border-sky-200 bg-sky-50 p-4">
      <h3 className="flex items-center gap-2 font-semibold text-sky-900">
        <PencilLine size={16} />
        Corrigidos pela Coordenação: {itens.length} {itens.length === 1 ? 'processo' : 'processos'} (últimos 30 dias)
      </h3>
      <p className="mt-1 text-xs text-gray-700">
        Na conferência, o código {itens.length === 1 ? 'deste processo foi ajustado' : 'destes processos foi ajustado'}.
        É só para você saber — não precisa fazer nada.
      </p>
      <ul className="mt-3 space-y-2">
        {itens.map(i => (
          <li key={i.avaliacaoId} className="rounded-lg border border-sky-200 bg-white px-3 py-2 text-xs text-gray-700">
            <p className="text-sm text-gray-900">
              <span className="font-mono font-semibold">Processo {i.numeroProcesso}</span>
              {i.caixaNumero && <span className="text-gray-500"> · Caixa {i.caixaNumero}</span>}
            </p>
            <p className="mt-1">
              Você usou <span className="font-mono font-semibold">{i.codigoAvaliador}</span>
              {i.assuntoAvaliador ? ` (${i.assuntoAvaliador})` : ''}
            </p>
            <p>
              Ficou <span className="font-mono font-semibold text-sky-800">{i.codigoAtual}</span>
              {i.assuntoAtual ? ` (${i.assuntoAtual})` : ''}
            </p>
            <p className="mt-0.5 text-gray-500">
              {i.corrigidoPor ? `Corrigido por ${i.corrigidoPor}` : 'Corrigido pela Coordenação'}
              {i.corrigidoEm ? ` em ${format(new Date(i.corrigidoEm), 'dd/MM')}` : ''}
            </p>
          </li>
        ))}
      </ul>
    </div>
  )
}

export type AvisoAvaliador = 'devolvidos' | 'paraDevolver' | 'corrigidos'

/**
 * Faixa compacta de avisos: três botões com a contagem de cada um. O detalhe só
 * abre ao clicar (quem abre e o conteúdo ficam por conta de quem usa a faixa).
 * Assim a lista de caixas continua sendo a primeira coisa que o avaliador vê.
 */
export function FaixaAvisos({
  aberto,
  onAlternar,
  devolvidos,
  paraDevolver,
  paraDevolverSoEntregues = false,
  corrigidos,
}: {
  aberto: AvisoAvaliador | null
  onAlternar: (aviso: AvisoAvaliador) => void
  devolvidos: number
  paraDevolver: number
  /** true quando todas já foram entregues e só falta o Protocolo confirmar. */
  paraDevolverSoEntregues?: boolean
  corrigidos: number
}) {
  const botoes: { id: AvisoAvaliador; total: number; rotulo: string; icone: React.ReactNode; cor: string; corAtiva: string }[] = [
    {
      id: 'devolvidos',
      total: devolvidos,
      rotulo: devolvidos === 1 ? 'processo devolvido para revisar' : 'processos devolvidos para revisar',
      icone: <Undo2 size={13} />,
      cor: 'border-red-300 bg-red-50 text-red-800 hover:border-red-400',
      corAtiva: 'border-red-600 bg-red-600 text-white',
    },
    {
      id: 'paraDevolver',
      total: paraDevolver,
      rotulo: paraDevolverSoEntregues
        ? (paraDevolver === 1 ? 'caixa entregue, aguardando o Protocolo' : 'caixas entregues, aguardando o Protocolo')
        : (paraDevolver === 1 ? 'caixa para devolver ao Protocolo' : 'caixas para devolver ao Protocolo'),
      icone: <PackageCheck size={13} />,
      cor: 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:border-emerald-400',
      corAtiva: 'border-emerald-600 bg-emerald-600 text-white',
    },
    {
      id: 'corrigidos',
      total: corrigidos,
      rotulo: corrigidos === 1 ? 'corrigido pela Coordenação' : 'corrigidos pela Coordenação',
      icone: <PencilLine size={13} />,
      cor: 'border-sky-300 bg-sky-50 text-sky-900 hover:border-sky-400',
      corAtiva: 'border-sky-600 bg-sky-600 text-white',
    },
  ]
  const visiveis = botoes.filter(b => b.total > 0)
  if (visiveis.length === 0) return null

  return (
    <div id="faixa-avisos" className="mb-3 flex flex-wrap items-center gap-2">
      <span className="text-xs font-semibold uppercase tracking-wide text-gray-500">Avisos</span>
      {visiveis.map(b => (
        <button
          key={b.id}
          type="button"
          aria-expanded={aberto === b.id}
          onClick={() => onAlternar(b.id)}
          className={clsx(
            'inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition-colors',
            aberto === b.id ? b.corAtiva : b.cor,
          )}
        >
          {b.icone}
          <span className="font-bold">{b.total}</span> {b.rotulo}
        </button>
      ))}
    </div>
  )
}
