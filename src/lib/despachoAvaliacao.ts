// ------------------------------------------------------------------
// Fase 22 — Data do último despacho informada pelo avaliador.
//
// Regras (decisão de Sérgio, 03/12/2026):
//  * obrigatória em TODA avaliação (Eliminação e Guarda Permanente);
//  * três situações: 'data' | 'sem_data' | 'outros';
//  * data incompleta (só mês/ano ou só ano) é aceita e guardada como o
//    ÚLTIMO dia do período — o mais conservador, nunca antecipa a
//    eliminação (limitado a hoje, porque o despacho não pode ser futuro);
//  * sem data: explicação obrigatória (mín. 15 caracteres) e a eliminação
//    fica "pendente de data" até a Coordenação decidir.
// ------------------------------------------------------------------
import type { Processo } from '@/lib/database.types'

export type DespachoSituacao = 'data' | 'sem_data' | 'outros'
export type DespachoPrecisao = 'dia' | 'mes' | 'ano'

export const MIN_JUSTIFICATIVA = 15

export interface DespachoForm {
  situacao: DespachoSituacao | null
  precisao: DespachoPrecisao
  dia: string // yyyy-mm-dd (input type="date")
  mes: string // yyyy-mm   (input type="month")
  ano: string // yyyy
  justificativa: string
  conferido: boolean // "Conferi esta data no processo físico"
  veioDoProtocolo: boolean // data pré-preenchida a partir da entrada da caixa
}

export const DESPACHO_VAZIO: DespachoForm = {
  situacao: null,
  precisao: 'dia',
  dia: '',
  mes: '',
  ano: '',
  justificativa: '',
  conferido: false,
  veioDoProtocolo: false,
}

export const ROTULO_SITUACAO: Record<DespachoSituacao, string> = {
  data: 'Data informada',
  sem_data: 'Não há a informação de data de última movimentação no processo',
  outros: 'Outros',
}

function hojeIso(): string {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

function ultimoDiaDoMes(ano: number, mes: number): string {
  const ultimo = new Date(ano, mes, 0).getDate() // mes 1..12
  return `${ano}-${String(mes).padStart(2, '0')}-${String(ultimo).padStart(2, '0')}`
}

/** Monta o formulário inicial a partir do que o processo já tem. */
export function despachoInicial(p: Processo): DespachoForm {
  // Já conferido por um avaliador antes (ex.: processo devolvido para corrigir).
  if (p.despacho_situacao === 'data' && p.data_ultima_movimentacao) {
    const iso = p.data_ultima_movimentacao.slice(0, 10)
    const precisao = (p.despacho_precisao ?? 'dia') as DespachoPrecisao
    return {
      ...DESPACHO_VAZIO,
      situacao: 'data',
      precisao,
      dia: precisao === 'dia' ? iso : '',
      mes: precisao === 'mes' ? iso.slice(0, 7) : '',
      ano: precisao === 'ano' ? iso.slice(0, 4) : '',
      justificativa: p.despacho_justificativa ?? '',
    }
  }
  if (p.despacho_situacao === 'sem_data' || p.despacho_situacao === 'outros') {
    return { ...DESPACHO_VAZIO, situacao: p.despacho_situacao, justificativa: p.despacho_justificativa ?? '' }
  }
  // Ainda não conferido: se a entrada da caixa trouxe uma data, ela vem
  // preenchida para o avaliador CONFERIR (não é aceita automaticamente).
  if (p.data_ultima_movimentacao) {
    return { ...DESPACHO_VAZIO, situacao: 'data', dia: p.data_ultima_movimentacao.slice(0, 10), veioDoProtocolo: true }
  }
  // Sem data na entrada: nada pré-marcado — a célula da planilha pode
  // simplesmente ter ficado em branco.
  return { ...DESPACHO_VAZIO }
}

export interface DespachoResolvido {
  situacao: DespachoSituacao
  data: string | null // yyyy-mm-dd a gravar
  precisao: DespachoPrecisao | null
  justificativa: string | null
}

/**
 * Confere o formulário. Devolve { erro } com a frase para o avaliador, ou
 * { ok } com os valores prontos para gravar.
 */
export function validarDespacho(
  f: DespachoForm,
  anoProducao: number | null,
): { erro: string } | { ok: DespachoResolvido } {
  if (!f.situacao) return { erro: 'Informe a data do último despacho ou escolha uma das outras opções.' }

  if (f.situacao === 'sem_data' || f.situacao === 'outros') {
    const t = f.justificativa.trim()
    if (t.length < MIN_JUSTIFICATIVA) {
      return { erro: `Explique o que há no processo sobre a última movimentação (pelo menos ${MIN_JUSTIFICATIVA} caracteres).` }
    }
    return { ok: { situacao: f.situacao, data: null, precisao: null, justificativa: t } }
  }

  // situacao === 'data'
  const hoje = hojeIso()
  let inicio: string // primeiro dia do período informado
  let fim: string // último dia (o que será gravado)
  if (f.precisao === 'dia') {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(f.dia)) return { erro: 'Informe a data completa do último despacho.' }
    inicio = f.dia
    fim = f.dia
  } else if (f.precisao === 'mes') {
    if (!/^\d{4}-\d{2}$/.test(f.mes)) return { erro: 'Informe o mês e o ano do último despacho.' }
    const [a, m] = f.mes.split('-').map(Number)
    inicio = `${f.mes}-01`
    fim = ultimoDiaDoMes(a, m)
  } else {
    if (!/^\d{4}$/.test(f.ano.trim())) return { erro: 'Informe o ano do último despacho com 4 dígitos.' }
    inicio = `${f.ano.trim()}-01-01`
    fim = `${f.ano.trim()}-12-31`
  }
  if (inicio > hoje) return { erro: 'A data do último despacho não pode estar no futuro.' }
  if (anoProducao && Number(fim.slice(0, 4)) < anoProducao) {
    return { erro: `A data do último despacho não pode ser anterior ao ano de produção do processo (${anoProducao}).` }
  }
  if (Number(inicio.slice(0, 4)) < 1900) return { erro: 'Confira o ano: parece estar errado.' }
  if (!f.conferido) return { erro: 'Marque que você conferiu a data no processo físico.' }
  if (fim > hoje) fim = hoje // o despacho não pode ser depois de hoje

  const just = f.justificativa.trim()
  return { ok: { situacao: 'data', data: fim, precisao: f.precisao, justificativa: just || null } }
}

/** Texto curto para telas de conferência (ex.: Confirmar Eliminações). */
export function descreverDespacho(p: {
  despacho_situacao?: string | null
  despacho_precisao?: string | null
  data_ultima_movimentacao?: string | null
}): string | null {
  if (p.despacho_situacao !== 'data' || !p.data_ultima_movimentacao) return null
  const [a, m, d] = p.data_ultima_movimentacao.slice(0, 10).split('-')
  if (p.despacho_precisao === 'ano') return `${a} (só o ano)`
  if (p.despacho_precisao === 'mes') return `${m}/${a} (mês e ano)`
  return `${d}/${m}/${a}`
}
