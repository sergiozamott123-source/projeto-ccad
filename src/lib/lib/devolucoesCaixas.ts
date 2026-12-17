// Devolução das caixas ao Protocolo — TDPA (Fase 23, pedido do Sérgio em
// 17/12/2026). Na ida a caixa já tinha CEPA (Protocolo envia) e CRPA
// (avaliador recebe). Na volta não havia registro nenhum: o avaliador dizia
// que entregou e o Protocolo não confirmava. Agora:
//   1) o avaliador clica "Entreguei ao Protocolo" (registrar_entrega_devolucao);
//   2) o Protocolo clica "Confirmar recebimento" (confirmar_recebimento_devolucao).
// Os dois atos ficam no mesmo documento, o TDPA (Termo de Devolução de
// Processos Avaliados), com assinatura eletrônica dos dois lados.
// Se o Protocolo não confirmar em 3 dias, a Coordenação recebe um alerta.
import { useQuery } from '@tanstack/react-query'
import { format } from 'date-fns'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { carregarModeloDocumento, setorCcad, dataHoraPorExtenso, tabelaComQuebra } from '@/lib/pdfCcad'
import { numeroComAno } from '@/lib/numeroProcesso'
import type { DevolucaoCaixa } from '@/lib/database.types'

/** Prazo para o Protocolo confirmar o recebimento antes de a Coordenação ser alertada. */
export const PRAZO_CONFIRMACAO_HORAS = 72

/**
 * Requisições já concluídas antes desta data não pedem o registro de entrega
 * (as caixas antigas já voltaram fisicamente). As requisições ainda abertas,
 * como a da CX022, pedem sempre.
 */
export const INICIO_REGISTRO_DEVOLUCAO = '2026-12-17'

export function codigoTdpa(numeroSequencial: number, ano: number) {
  return `TDPA ${String(numeroSequencial).padStart(2, '0')}/${ano}`
}

export function horasDesde(iso: string, agora: Date = new Date()) {
  return (agora.getTime() - new Date(iso).getTime()) / 3_600_000
}

export function devolucaoAtrasada(d: { entregue_em: string; recebido_em: string | null }, agora: Date = new Date()) {
  return !d.recebido_em && horasDesde(d.entregue_em, agora) > PRAZO_CONFIRMACAO_HORAS
}

export function textoTempoDesde(iso: string, agora: Date = new Date()) {
  const horas = horasDesde(iso, agora)
  if (horas < 24) return 'hoje'
  const dias = Math.floor(horas / 24)
  return dias === 1 ? 'há 1 dia' : `há ${dias} dias`
}

/** Rótulo da caixa: número da etiqueta com o código do sistema, ou só o código. */
export function rotuloCaixa(c: { numero: string | null; numero_fisico?: string | null } | null | undefined) {
  if (!c) return '—'
  const fisico = (c.numero_fisico ?? '').trim()
  return fisico ? `${fisico} (${c.numero ?? '—'})` : (c.numero ?? '—')
}

/** Texto que o avaliador lê antes de clicar (o texto oficial é montado pelo banco). */
export function previaDeclaracaoEntrega(caixa: string, qtd: number) {
  return `Declaro, para os devidos fins, que entreguei ao Protocolo a Caixa ${caixa}, contendo ${qtd} processo(s) avaliado(s).`
}

/** Texto que o Protocolo lê antes de clicar (o texto oficial é montado pelo banco). */
export function previaDeclaracaoRecebimento(avaliador: string, caixa: string, qtd: number, tdpa: string) {
  return `Declaro, para os devidos fins, que recebi do(a) avaliador(a) ${avaliador} a Caixa ${caixa}, contendo ${qtd} processo(s) avaliado(s), em devolução registrada no ${tdpa}.`
}

// ------------------------------------------------------------------
// Consultas
// ------------------------------------------------------------------

export type DevolucaoComNomes = DevolucaoCaixa & {
  caixa: { numero: string | null; numero_fisico: string | null } | null
  avaliador: { nome: string } | null
  recebedor: { nome: string } | null
}

const SELECT_COM_NOMES =
  '*, caixa:caixa_id(numero, numero_fisico), avaliador:avaliador_id(nome), recebedor:recebido_por(nome)'

function umSo<T>(v: T | T[] | null | undefined): T | null {
  if (Array.isArray(v)) return v[0] ?? null
  return v ?? null
}

function normalizar(linhas: unknown[]): DevolucaoComNomes[] {
  return (linhas as Record<string, unknown>[]).map(l => ({
    ...(l as unknown as DevolucaoCaixa),
    caixa: umSo(l.caixa as DevolucaoComNomes['caixa']),
    avaliador: umSo(l.avaliador as DevolucaoComNomes['avaliador']),
    recebedor: umSo(l.recebedor as DevolucaoComNomes['recebedor']),
  }))
}

export async function buscarDevolucoes(filtro: { pendentes?: boolean; avaliadorId?: string } = {}) {
  let q = supabase.from('devolucoes_caixas').select(SELECT_COM_NOMES).order('entregue_em', { ascending: true })
  if (filtro.pendentes) q = q.is('recebido_em', null)
  if (filtro.avaliadorId) q = q.eq('avaliador_id', filtro.avaliadorId)
  const { data, error } = await q
  if (error) throw error
  return normalizar(data ?? [])
}

/** Devoluções que o Protocolo ainda precisa confirmar (mais antigas primeiro). */
export function useDevolucoesAReceber(habilitado = true) {
  return useQuery({
    queryKey: ['devolucoes-a-receber'],
    queryFn: () => buscarDevolucoes({ pendentes: true }),
    enabled: habilitado,
    staleTime: 30 * 1000,
  })
}

/** Todas as devoluções do avaliador logado (entregues, recebidas ou não). */
export function useMinhasDevolucoes() {
  const { profile } = useAuth()
  return useQuery({
    queryKey: ['minhas-devolucoes', profile?.id],
    queryFn: () => buscarDevolucoes({ avaliadorId: profile!.id }),
    enabled: !!profile?.id,
    staleTime: 30 * 1000,
  })
}

// ------------------------------------------------------------------
// Ações (sempre pelas funções do banco, que conferem quem clicou)
// ------------------------------------------------------------------

export async function registrarEntrega(requisicaoId: string) {
  const { data, error } = await supabase.rpc('registrar_entrega_devolucao', { p_requisicao_id: requisicaoId })
  if (error) throw new Error(error.message)
  return data as DevolucaoCaixa
}

export async function confirmarRecebimento(devolucaoId: string, observacao: string) {
  const { data, error } = await supabase.rpc('confirmar_recebimento_devolucao', {
    p_devolucao_id: devolucaoId,
    p_observacao: observacao.trim() || null,
  })
  if (error) throw new Error(error.message)
  return data as DevolucaoCaixa
}

// ------------------------------------------------------------------
// PDF do TDPA — reimpresso na hora a partir dos dados gravados (mesmo
// padrão da CEPA/CRPA: nenhum PDF fica guardado em disco).
// ------------------------------------------------------------------

export async function gerarTdpaPdf(id: string) {
  const { data, error } = await supabase.from('devolucoes_caixas').select(SELECT_COM_NOMES).eq('id', id).single()
  if (error) throw error
  const d = normalizar([data])[0]

  const { data: procs } = await supabase
    .from('processos')
    .select('numero_documento, ano_producao, assunto_processo')
    .eq('caixa_id', d.caixa_id)
    .order('created_at', { ascending: true })
    .limit(5000)

  const { JsPDF, M } = await carregarModeloDocumento()
  const codigo = codigoTdpa(d.numero_sequencial, d.ano)
  const caixa = rotuloCaixa(d.caixa)
  const avaliador = d.avaliador?.nome ?? '—'
  const doc = M.novoDocumento(
    { sistema: 'ccad', setor: setorCcad('Protocolo Geral · Arquivo'), tituloPdf: codigo },
    JsPDF,
  )

  let y = M.titulo(doc, { chapeu: codigo, texto: 'Termo de Devolução de Processos Avaliados' })
  y = M.ficha(
    doc,
    [
      ['Caixa', caixa],
      ['Avaliador(a)', avaliador],
      ['Quantidade de processos', String(d.qtd_processos)],
      ['Entregue ao Protocolo em', format(new Date(d.entregue_em), "dd/MM/yyyy 'às' HH:mm")],
      [
        'Recebimento pelo Protocolo',
        d.recebido_em
          ? `${format(new Date(d.recebido_em), "dd/MM/yyyy 'às' HH:mm")} — ${d.recebedor?.nome ?? '—'}`
          : 'Pendente',
      ],
    ],
    y,
  )

  // Parte 1 — entrega (avaliador)
  y = M.paragrafo(doc, '1. Entrega pelo(a) avaliador(a)', y + 2, { tamanho: 11, alinhamento: 'left', cor: '#193651', estilo: 'titulo' })
  y = M.paragrafo(doc, d.declaracao_entrega, y)
  y = M.assinatura(doc, {
    nome: avaliador,
    cargo: 'Avaliador(a) — CCAD/CDTIV',
    y: y + 14,
    eletronica: { data: dataHoraPorExtenso(new Date(d.entregue_em)) },
  })

  // Parte 2 — recebimento (Protocolo)
  y = M.paragrafo(doc, '2. Recebimento pelo Protocolo', y + 2, { tamanho: 11, alinhamento: 'left', cor: '#193651', estilo: 'titulo' })
  if (d.recebido_em && d.declaracao_recebimento) {
    y = M.paragrafo(doc, d.declaracao_recebimento, y)
    y = M.assinatura(doc, {
      nome: d.recebedor?.nome ?? '—',
      cargo: 'Protocolo — CCAD/CDTIV',
      y: y + 14,
      eletronica: { data: dataHoraPorExtenso(new Date(d.recebido_em)) },
    })
  } else {
    y = M.paragrafo(
      doc,
      'O Protocolo ainda não confirmou o recebimento desta caixa. Este termo fica completo quando a confirmação for registrada no Portal da CCAD.',
      y,
      { cor: '#9A3412' },
    )
  }

  // Relação dos processos, com coluna para conferência à mão
  y = M.paragrafo(doc, 'Relação dos processos da caixa', y + 4, { tamanho: 11, alinhamento: 'left', cor: '#193651', estilo: 'titulo' })
  await tabelaComQuebra(
    doc,
    ['Nº', 'Processo (nº/ano)', 'Assunto', 'Conferido'],
    (procs ?? []).map((p, i) => [
      String(i + 1),
      numeroComAno(p.numero_documento as string, p.ano_producao as number),
      String(p.assunto_processo ?? '').slice(0, 110),
      '',
    ]),
    y,
    { tamanhoFonte: 8 },
  )

  M.finalizar(doc, { codigo, geradoEm: new Date() })
  doc.save(`${codigo.replace(/[^\w-]/g, '-')}-caixa-${(d.caixa?.numero ?? 'caixa').replace(/[^\w-]/g, '-')}.pdf`)
}
