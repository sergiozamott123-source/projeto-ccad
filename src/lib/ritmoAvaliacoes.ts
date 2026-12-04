// ------------------------------------------------------------------
// Ritmo das avaliações (Dashboard › Avaliações) — decisões de Sérgio,
// 04/12/2026:
//  * conta o REGISTRO do avaliador (avaliacoes.created_at), não a
//    confirmação da conferência;
//  * cada processo conta UMA vez, no período da sua PRIMEIRA avaliação —
//    a correção depois de uma devolução não conta de novo (mede processos
//    avaliados, não retrabalho). O avaliador e a destinação considerados
//    são os dessa primeira avaliação;
//  * visão por mês ou por semana (semana de segunda a domingo), filtro por
//    avaliador, divisão Eliminação × Guarda Permanente e total acumulado;
//  * o histórico começa quando o Portal passou a registrar avaliações:
//    processos migrados da planilha antiga, sem avaliação, ficam de fora.
// ------------------------------------------------------------------
import { supabase } from '@/lib/supabase'
import { isEliminacao } from '@/components/badges/DecisaoBadges'

export type Granularidade = 'mes' | 'semana'

export interface PrimeiraAvaliacao {
  processoId: string
  data: Date
  avaliadorId: string | null
  avaliadorNome: string
  eliminacao: boolean
}

export interface PontoRitmo {
  chave: string // 'YYYY-MM' ou 'YYYY-MM-DD' (segunda-feira da semana)
  rotulo: string // 'Set/26' ou '06/10'
  eliminacao: number
  guarda: number
  total: number
  acumulado: number
}

const MESES = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez']
const p2 = (n: number) => String(n).padStart(2, '0')

/** Segunda-feira (00:00, hora local) da semana da data. */
export function inicioDaSemana(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate())
  const dia = x.getDay() // 0 = domingo
  x.setDate(x.getDate() - (dia === 0 ? 6 : dia - 1))
  return x
}

function chaveDe(d: Date, g: Granularidade): string {
  if (g === 'mes') return `${d.getFullYear()}-${p2(d.getMonth() + 1)}`
  const s = inicioDaSemana(d)
  return `${s.getFullYear()}-${p2(s.getMonth() + 1)}-${p2(s.getDate())}`
}

function rotuloDe(chave: string, g: Granularidade): string {
  if (g === 'mes') {
    const [a, m] = chave.split('-')
    return `${MESES[Number(m) - 1]}/${a.slice(2)}`
  }
  const [, m, d] = chave.split('-')
  return `${d}/${m}`
}

function proximaChave(chave: string, g: Granularidade): string {
  if (g === 'mes') {
    const [a, m] = chave.split('-').map(Number)
    return m === 12 ? `${a + 1}-01` : `${a}-${p2(m + 1)}`
  }
  const [a, m, d] = chave.split('-').map(Number)
  const x = new Date(a, m - 1, d + 7)
  return `${x.getFullYear()}-${p2(x.getMonth() + 1)}-${p2(x.getDate())}`
}

/**
 * Reduz a lista de avaliações à PRIMEIRA de cada processo.
 * Entrada: linhas com processo_id, created_at, avaliador e decisão.
 */
export function primeirasAvaliacoes(
  linhas: { processo_id: string; created_at: string; avaliado_por: string | null; decisao: string | null; avaliador_nome?: string | null }[],
): PrimeiraAvaliacao[] {
  const porProcesso = new Map<string, (typeof linhas)[number]>()
  for (const l of linhas) {
    const atual = porProcesso.get(l.processo_id)
    if (!atual || l.created_at < atual.created_at) porProcesso.set(l.processo_id, l)
  }
  return Array.from(porProcesso.values()).map(l => ({
    processoId: l.processo_id,
    data: new Date(l.created_at),
    avaliadorId: l.avaliado_por,
    avaliadorNome: l.avaliador_nome?.trim() || 'Sem nome',
    eliminacao: isEliminacao(l.decisao),
  }))
}

/**
 * Série contínua (sem buracos) do primeiro período com avaliação até o
 * período atual. `ultimos` limita a quantidade de períodos exibidos, mas o
 * acumulado continua contando desde o início.
 */
export function montarSerie(
  itens: PrimeiraAvaliacao[],
  g: Granularidade,
  opcoes: { avaliadorId?: string | null; hoje?: Date; ultimos?: number } = {},
): PontoRitmo[] {
  const hoje = opcoes.hoje ?? new Date()
  const filtrados = opcoes.avaliadorId ? itens.filter(i => i.avaliadorId === opcoes.avaliadorId) : itens
  if (!itens.length) return []

  const contagem = new Map<string, { e: number; gp: number }>()
  for (const it of filtrados) {
    const k = chaveDe(it.data, g)
    const c = contagem.get(k) ?? { e: 0, gp: 0 }
    if (it.eliminacao) c.e++
    else c.gp++
    contagem.set(k, c)
  }

  // A série começa no primeiro período com avaliação de QUALQUER avaliador,
  // para que trocar o filtro não mude o eixo do tempo.
  const primeira = itens.reduce((min, i) => (i.data < min ? i.data : min), itens[0].data)
  let k = chaveDe(primeira, g)
  const fim = chaveDe(hoje, g)
  const serie: PontoRitmo[] = []
  let acumulado = 0
  for (let guarda = 0; guarda < 2000; guarda++) {
    const c = contagem.get(k) ?? { e: 0, gp: 0 }
    acumulado += c.e + c.gp
    serie.push({ chave: k, rotulo: rotuloDe(k, g), eliminacao: c.e, guarda: c.gp, total: c.e + c.gp, acumulado })
    if (k >= fim) break
    k = proximaChave(k, g)
  }
  return opcoes.ultimos && serie.length > opcoes.ultimos ? serie.slice(-opcoes.ultimos) : serie
}

/** Avaliadores que aparecem nas primeiras avaliações (para o filtro). */
export function avaliadoresDe(itens: PrimeiraAvaliacao[]): { id: string; nome: string }[] {
  const m = new Map<string, string>()
  for (const i of itens) if (i.avaliadorId) m.set(i.avaliadorId, i.avaliadorNome)
  return Array.from(m, ([id, nome]) => ({ id, nome })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'))
}

/**
 * Busca TODAS as avaliações (em páginas de 1.000, o limite do Supabase) e
 * devolve só a primeira de cada processo.
 */
export async function buscarPrimeirasAvaliacoes(): Promise<PrimeiraAvaliacao[]> {
  const PAGINA = 1000
  const linhas: { processo_id: string; created_at: string; avaliado_por: string | null; decisao: string | null; avaliador_nome: string | null }[] = []
  for (let de = 0; de < 200_000; de += PAGINA) {
    const { data, error } = await supabase
      .from('avaliacoes')
      .select('id, processo_id, created_at, avaliado_por, decisao, avaliador:avaliado_por(nome)')
      .order('created_at', { ascending: true })
      .order('id', { ascending: true })
      .range(de, de + PAGINA - 1)
    if (error) throw error
    for (const r of (data ?? []) as unknown as {
      processo_id: string
      created_at: string
      avaliado_por: string | null
      decisao: string | null
      avaliador: { nome: string | null } | null
    }[]) {
      linhas.push({
        processo_id: r.processo_id,
        created_at: r.created_at,
        avaliado_por: r.avaliado_por,
        decisao: r.decisao,
        avaliador_nome: r.avaliador?.nome ?? null,
      })
    }
    if (!data || data.length < PAGINA) break
  }
  return primeirasAvaliacoes(linhas)
}
