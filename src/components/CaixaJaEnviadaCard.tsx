// Aviso da tela de Distribuição quando a planilha traz uma caixa que JÁ FOI ENVIADA.
//
// Antes, o sistema só dizia "esta caixa já foi enviada" e parava. Agora ele também
// compara a planilha com o que está gravado no sistema (processo a processo, pelo
// número e pelo ano) e explica o que descobriu:
//   - se está tudo igual, só confirma;
//   - se a planilha tem processos que o sistema não tem (ex.: um processo que
//     chegou na caixa física e ficou fora da primeira lista), oferece ACRESCENTAR
//     esses processos à caixa, depois de uma confirmação;
//   - se o sistema tem processos que não estão na planilha, ou o assunto é
//     diferente, apenas AVISA. Esta tela nunca remove nem altera um processo.
//
// Regras de segurança (decididas com o Coordenador em 26/11/2026):
//   - só acrescenta; nada que já existe é alterado ou apagado;
//   - só permite acrescentar enquanto a caixa está "em avaliação";
//   - quem tem a permissão de criar requisições (as mesmas pessoas que já enviam caixas)
//     pode confirmar a atualização.
import { useEffect, useState } from 'react'
import { XCircle, AlertTriangle, CheckCircle2, PlusCircle, Info, Loader2 } from 'lucide-react'
import { format } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { normalizarTexto, type ProcessoDetectado } from '@/lib/parsePlanilhaEmLotes'

export interface CaixaExistenteInfo {
  caixa_id: string
  numero_sistema: string
  status: string
  data_entrega: string | null
  avaliador_nome: string | null
}

interface ProcessoNoSistema {
  id: string
  numero_documento: string | null
  ano_producao: number | null
  assunto_processo: string | null
}

interface Props {
  numeroFisico: string
  processosPlanilha: ProcessoDetectado[]
  info: CaixaExistenteInfo
  onAtualizado: () => void
}

function dataBr(iso: string | null) {
  return iso ? format(new Date(iso + 'T00:00:00'), 'dd/MM/yyyy') : 'data não registrada'
}

function anoDe(texto: string): number | null {
  const m = texto.trim().match(/^(\d{4})/)
  return m ? Number(m[1]) : null
}

// Dois processos são "o mesmo" quando têm o mesmo número e o mesmo ano de produção.
function chave(numero: string | null, ano: number | null) {
  return `${(numero ?? '').toString().replace(/\s+/g, '').toLowerCase()}|${ano ?? ''}`
}

const STATUS_QUE_PERMITE_ACRESCENTAR = ['em_avaliacao']

const ROTULO_STATUS: Record<string, string> = {
  catalogada: 'catalogada',
  distribuida: 'distribuída',
  em_avaliacao: 'em avaliação',
  aguardando_conferencia: 'aguardando conferência',
  em_construcao: 'em construção',
  arquivada: 'arquivada',
}

export function CaixaJaEnviadaCard({ numeroFisico, processosPlanilha, info, onAtualizado }: Props) {
  const [noSistema, setNoSistema] = useState<ProcessoNoSistema[] | 'carregando' | 'erro'>('carregando')
  const [confirmando, setConfirmando] = useState(false)
  const [conferi, setConferi] = useState(false)
  const [gravando, setGravando] = useState(false)
  const [sucesso, setSucesso] = useState<string | null>(null)
  const [erro, setErro] = useState<string | null>(null)

  async function carregar() {
    const { data, error } = await supabase
      .from('processos')
      .select('id, numero_documento, ano_producao, assunto_processo')
      .eq('caixa_id', info.caixa_id)
    if (error) setNoSistema('erro')
    else setNoSistema((data ?? []) as ProcessoNoSistema[])
  }

  useEffect(() => {
    setNoSistema('carregando')
    carregar()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [info.caixa_id])

  const cabecalho = (
    <p className="font-semibold text-gray-900">
      Caixa {numeroFisico} · {processosPlanilha.length} processo{processosPlanilha.length === 1 ? '' : 's'} na planilha
    </p>
  )
  const jaEnviada = (
    <>
      Esta caixa <strong>já foi enviada</strong> em {dataBr(info.data_entrega)} (código {info.numero_sistema}
      {info.avaliador_nome ? `, para ${info.avaliador_nome}` : ''}). Ela <strong>não será enviada de novo</strong>.
    </>
  )

  if (noSistema === 'carregando') {
    return (
      <div className="flex gap-3 rounded-lg border border-gray-200 bg-white px-4 py-3 text-sm text-gray-600">
        <Loader2 size={20} className="mt-0.5 shrink-0 animate-spin text-gray-400" />
        <div>
          {cabecalho}
          <p className="mt-0.5">Comparando a planilha com o que está gravado no sistema…</p>
        </div>
      </div>
    )
  }

  if (noSistema === 'erro') {
    return (
      <div className="flex gap-3 rounded-lg border border-red-200 bg-red-50/60 px-4 py-3">
        <XCircle size={20} className="mt-0.5 shrink-0 text-red-600" />
        <div className="text-sm">
          {cabecalho}
          <p className="mt-0.5 text-gray-700">
            {jaEnviada} Não consegui comparar a lista com a do sistema agora. Confira a internet e volte a esta tela.
          </p>
        </div>
      </div>
    )
  }

  // --- comparação ---
  const chavesSistema = new Map<string, ProcessoNoSistema>()
  for (const p of noSistema) chavesSistema.set(chave(p.numero_documento, p.ano_producao), p)
  const chavesPlanilha = new Set<string>()
  const faltando: ProcessoDetectado[] = []
  const assuntoDiferente: { numero: string; ano: string; naPlanilha: string; noSistema: string }[] = []
  for (const p of processosPlanilha) {
    const k = chave(p.numero, anoDe(p.ano))
    if (chavesPlanilha.has(k)) continue // linha repetida na própria planilha
    chavesPlanilha.add(k)
    const achado = chavesSistema.get(k)
    if (!achado) faltando.push(p)
    else if (normalizarTexto(achado.assunto_processo) !== normalizarTexto(p.assunto)) {
      assuntoDiferente.push({
        numero: p.numero,
        ano: p.ano,
        naPlanilha: p.assunto,
        noSistema: achado.assunto_processo ?? '',
      })
    }
  }
  const sobras = noSistema.filter(p => !chavesPlanilha.has(chave(p.numero_documento, p.ano_producao)))
  const podeAcrescentar = STATUS_QUE_PERMITE_ACRESCENTAR.includes(info.status)

  async function acrescentar() {
    setGravando(true)
    setErro(null)
    try {
      // Reconfere no momento do clique, para nunca gravar duas vezes o mesmo processo.
      const { data: agora, error: eLer } = await supabase
        .from('processos')
        .select('id, numero_documento, ano_producao')
        .eq('caixa_id', info.caixa_id)
      if (eLer) throw eLer
      const jaTem = new Set((agora ?? []).map(p => chave(p.numero_documento, p.ano_producao)))
      const aGravar = faltando.filter(p => !jaTem.has(chave(p.numero, anoDe(p.ano))))
      if (aGravar.length === 0) {
        setSucesso('Nada a acrescentar: os processos já estavam gravados.')
        setConfirmando(false)
        await carregar()
        onAtualizado()
        return
      }

      const setores = new Set(aGravar.map(p => p.setorOrigem.trim()).filter(Boolean))
      if (setores.size > 0) {
        const { error: eSet } = await supabase
          .from('setores_cdtiv')
          .upsert([...setores].map(sigla => ({ sigla })), { onConflict: 'sigla', ignoreDuplicates: true })
        if (eSet) throw eSet
      }

      let gravados = 0
      for (const p of aGravar) {
        const anoMatch = p.ano.trim().match(/^(\d{4})(.*)$/)
        const { error: eProc } = await supabase.from('processos').insert({
          caixa_id: info.caixa_id,
          numero_documento: p.numero.trim(),
          ano_producao: anoMatch ? Number(anoMatch[1]) : null,
          ano_producao_complemento: anoMatch && anoMatch[2].trim() ? anoMatch[2].trim() : null,
          assunto_processo: p.assunto.trim(),
          setor_origem: p.setorOrigem.trim() || null,
          interessado: null,
          data_ultima_movimentacao: p.dataDespacho || null,
          sem_data_ultima_movimentacao: !p.dataDespacho,
        })
        if (eProc) {
          if (gravados > 0) {
            // Mantém o total declarado coerente com o que chegou a ser gravado.
            await supabase
              .from('caixas')
              .update({ quantidade_declarada: (agora ?? []).length + gravados })
              .eq('id', info.caixa_id)
          }
          throw new Error(
            `${gravados} de ${aGravar.length} processo(s) foram gravados antes do erro "${eProc.message}". ` +
              'Não tente de novo antes de avisar o Coordenador.',
          )
        }
        gravados++
      }

      const { error: eQtd } = await supabase
        .from('caixas')
        .update({ quantidade_declarada: (agora ?? []).length + gravados })
        .eq('id', info.caixa_id)
      if (eQtd) throw new Error('Os processos foram gravados, mas não consegui atualizar o total declarado da caixa. Avise o Coordenador.')

      setSucesso(
        `${gravados} processo${gravados === 1 ? '' : 's'} acrescentado${gravados === 1 ? '' : 's'} à caixa ${info.numero_sistema}` +
          (info.avaliador_nome ? `. ${info.avaliador_nome} já pode vê-lo${gravados === 1 ? '' : 's'} na tela de avaliação.` : '.'),
      )
      setConfirmando(false)
      setConferi(false)
      await carregar()
      onAtualizado()
    } catch (e) {
      const msg = e instanceof Error ? e.message : (e as { message?: string })?.message
      setErro(msg || 'Erro ao gravar. Nada foi alterado além do que está descrito acima.')
    } finally {
      setGravando(false)
    }
  }

  return (
    <div className="space-y-2.5 rounded-lg border border-amber-300 bg-amber-50/60 px-4 py-3 text-sm">
      <div className="flex gap-3">
        {faltando.length > 0 ? (
          <AlertTriangle size={20} className="mt-0.5 shrink-0 text-amber-600" />
        ) : (
          <CheckCircle2 size={20} className="mt-0.5 shrink-0 text-green-600" />
        )}
        <div className="space-y-1.5">
          {cabecalho}
          <p className="text-gray-700">{jaEnviada}</p>
          <p className="text-gray-700">
            No sistema, a caixa tem <strong>{noSistema.length}</strong> processo{noSistema.length === 1 ? '' : 's'}; na planilha,{' '}
            <strong>{chavesPlanilha.size}</strong>.
            {faltando.length === 0 && sobras.length === 0 && assuntoDiferente.length === 0 && ' A planilha e o sistema conferem.'}
          </p>
        </div>
      </div>

      {sucesso && (
        <div className="flex gap-2 rounded-md border border-green-200 bg-green-50 px-3 py-2 text-green-800">
          <CheckCircle2 size={16} className="mt-0.5 shrink-0" />
          <span>{sucesso}</span>
        </div>
      )}

      {faltando.length > 0 && (
        <div className="space-y-2 rounded-md border border-amber-200 bg-white px-3 py-2.5">
          <p className="font-medium text-gray-900">
            {faltando.length === 1 ? 'Há 1 processo na planilha que não está na caixa do sistema:' : `Há ${faltando.length} processos na planilha que não estão na caixa do sistema:`}
          </p>
          <ul className="list-disc pl-5 text-gray-700">
            {faltando.map(p => (
              <li key={`${p.numero}|${p.ano}`}>
                <strong>{p.numero}/{p.ano}</strong>
                {p.assunto ? ` — ${p.assunto}` : ''}
              </li>
            ))}
          </ul>

          {!podeAcrescentar ? (
            <p className="flex gap-2 text-gray-700">
              <Info size={16} className="mt-0.5 shrink-0 text-gray-500" />
              <span>
                A caixa já está na etapa <strong>{ROTULO_STATUS[info.status] ?? info.status}</strong>, e por isso não é possível acrescentar processos por aqui.
                Avise o Coordenador.
              </span>
            </p>
          ) : !confirmando ? (
            <button
              type="button"
              className="btn-primary inline-flex items-center gap-2"
              onClick={() => {
                setConfirmando(true)
                setSucesso(null)
                setErro(null)
              }}
            >
              <PlusCircle size={16} /> Acrescentar {faltando.length === 1 ? 'este processo' : `estes ${faltando.length} processos`} à caixa
            </button>
          ) : (
            <div className="space-y-2 rounded-md bg-amber-50 px-3 py-2.5 text-gray-800">
              <p>
                Vou <strong>gravar {faltando.length} processo{faltando.length === 1 ? '' : 's'} novo{faltando.length === 1 ? '' : 's'}</strong> na caixa {info.numero_sistema} e atualizar o total
                declarado para {noSistema.length + faltando.length}. {info.avaliador_nome ? `${info.avaliador_nome} passa a ver ${faltando.length === 1 ? 'o processo' : 'os processos'} na tela de avaliação. ` : ''}
                <strong>Nada que já está na caixa é alterado ou removido.</strong>
              </p>
              <label className="flex items-start gap-2">
                <input type="checkbox" className="mt-1" checked={conferi} onChange={e => setConferi(e.target.checked)} />
                <span>Conferi que {faltando.length === 1 ? 'este processo está' : 'estes processos estão'} fisicamente na caixa {numeroFisico}.</span>
              </label>
              <div className="flex gap-2">
                <button type="button" className="btn-primary" disabled={!conferi || gravando} onClick={acrescentar}>
                  {gravando ? 'Gravando…' : 'Confirmar e acrescentar'}
                </button>
                <button type="button" className="btn-secondary" disabled={gravando} onClick={() => setConfirmando(false)}>
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {sobras.length > 0 && (
        <div className="flex gap-2 text-gray-700">
          <Info size={16} className="mt-0.5 shrink-0 text-gray-500" />
          <span>
            O sistema tem {sobras.length} processo{sobras.length === 1 ? '' : 's'} nesta caixa que <strong>não aparece{sobras.length === 1 ? '' : 'm'} na planilha</strong>:{' '}
            {sobras.slice(0, 8).map(p => `${p.numero_documento}/${p.ano_producao ?? '?'}`).join(', ')}
            {sobras.length > 8 ? ` e mais ${sobras.length - 8}` : ''}. Esta tela <strong>nunca remove</strong> processos; confira com o Coordenador.
          </span>
        </div>
      )}

      {assuntoDiferente.length > 0 && (
        <div className="flex gap-2 text-gray-700">
          <Info size={16} className="mt-0.5 shrink-0 text-gray-500" />
          <span>
            {assuntoDiferente.length} processo{assuntoDiferente.length === 1 ? '' : 's'} com <strong>assunto diferente</strong> entre a planilha e o sistema (por exemplo,{' '}
            {assuntoDiferente[0].numero}/{assuntoDiferente[0].ano}). Não é alterado por aqui.
          </span>
        </div>
      )}

      {erro && (
        <div className="flex gap-2 rounded-md border border-red-200 bg-red-50 px-3 py-2 text-red-800">
          <XCircle size={16} className="mt-0.5 shrink-0" />
          <span>{erro}</span>
        </div>
      )}
    </div>
  )
}
