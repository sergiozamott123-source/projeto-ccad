import { useEffect, useMemo, useRef, useState } from 'react'
import { numeroComAno } from '@/lib/numeroProcesso'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { Search, ArrowRight, Clock, List, X, Check, CheckCircle2, FileSignature, Undo2, BookOpen, PackageCheck, PencilLine } from 'lucide-react'
import { supabase } from '@/lib/supabase'
import { useAuth } from '@/contexts/AuthContext'
import { format, startOfDay } from 'date-fns'
import type { Processo, TtdCodigo, Avaliacao, RequisicaoAvaliacao } from '@/lib/database.types'
import { declaracaoCrpa, gerarCrpaPdf } from '@/lib/documentosCepaCrpa'
import { isEliminacao, DecisaoBadge, AvaliacaoStatusBadge } from '@/components/badges/DecisaoBadges'
import { QuadroDevolvidos } from '@/components/QuadroDevolvidos'
import { QuadroCaixasParaDevolver, QuadroCorrigidos, FaixaAvisos, type AvisoAvaliador } from '@/components/QuadrosAvaliador'
import { useCaixasParaDevolver, useCorrecoesDaCoordenacao } from '@/lib/caixasAvaliador'
import { CaixaEtiquetaBadge } from '@/components/CaixaEtiquetaBadge'
import { numeroParaLocalizar } from '@/lib/caixaEtiqueta'
import { rotuloCaixa } from '@/lib/devolucoesCaixas'
import { PainelTtd } from '@/components/PainelTtd'
import { useDevolvidosDoAvaliador, totalDevolvidos, type CaixaComDevolvidos } from '@/lib/devolvidosAvaliador'
import clsx from 'clsx'
import { DespachoPasso } from '@/components/DespachoPasso'
import { DESPACHO_VAZIO, despachoInicial, validarDespacho, type DespachoForm } from '@/lib/despachoAvaliacao'

// Uma avaliação já "resolve" o processo (não precisa mais avaliar) se ela
// ainda está válida — aguardando confirmação ou já confirmada. Se a única
// avaliação existente foi devolvida, o processo volta para a fila.
const STATUS_RESOLVE: Avaliacao['status'][] = ['confirmada', 'aguardando_confirmacao']

// ------------------------------------------------------------------
// CRPA — Confirmação de Recebimento de Processos para Avaliação
// (Fase 21). Gera-se quando o avaliador confirma explicitamente que
// recebeu a caixa — sempre associada à CEPA que originou o envio.
// ------------------------------------------------------------------

interface StatusCepaCrpa {
  cepaId: string
  cepaNumero: number
  cepaAno: number
  crpaId: string | null
  crpaNumero: number | null
  crpaAno: number | null
}

export function AvaliacaoProcessosCard() {
  const { profile, isCoord } = useAuth()
  const qc = useQueryClient()
  const [caixaNumero, setCaixaNumero] = useState('')
  const [caixaBusca, setCaixaBusca] = useState('') // valor efetivamente pesquisado
  const [toast, setToast] = useState<string | null>(null)

  // Perfil "avaliação" (avaliadores): tela com a Tabela TTD sempre ao lado,
  // explicação em passos e textos em linguagem simples. Para a Coordenação e
  // para quem não tem o perfil, a tela continua como era.
  const modoAvaliador = profile?.menu_perfil === 'avaliacao'
  const [ttdAberta, setTtdAberta] = useState(false)
  const [buscaPainel, setBuscaPainel] = useState('')

  // Permite ao avaliador pular a ordem padrão (ordem de lançamento no
  // sistema) e escolher manualmente qual processo pendente avaliar agora —
  // útil quando a caixa física chega fora da ordem digital. `buscaProcesso`
  // filtra a lista "Nesta caixa" por número ou assunto para achar rápido.
  const [selecionadoId, setSelecionadoId] = useState<string | null>(null)
  const [buscaProcesso, setBuscaProcesso] = useState('')

  // Processos devolvidos pela Coordenação a este avaliador (quadro "Devolvidos
  // para você"). `focoProcessoId` guarda qual processo abrir assim que a caixa
  // clicada em "Corrigir agora" terminar de carregar.
  const { data: gruposDevolvidos } = useDevolvidosDoAvaliador()
  const [focoProcessoId, setFocoProcessoId] = useState<string | null>(null)
  // Perfil avaliação: qual aviso da faixa está aberto (começam todos recolhidos).
  const [avisoAberto, setAvisoAberto] = useState<AvisoAvaliador | null>(null)
  const idsDevolvidos = useMemo(
    () => new Set((gruposDevolvidos ?? []).flatMap(g => g.processoIds)),
    [gruposDevolvidos],
  )

  // Caixas que o avaliador já terminou de avaliar (devolver ao Protocolo) e
  // processos cujo código foi corrigido na conferência — só para o perfil
  // "avaliação"; não mudam nada no banco.
  const { data: caixasParaDevolver } = useCaixasParaDevolver()
  const { data: correcoes } = useCorrecoesDaCoordenacao()
  const idsCaixasConcluidas = useMemo(
    () => new Set((caixasParaDevolver ?? []).map(c => c.caixaId)),
    [caixasParaDevolver],
  )
  // Fase 23: caixas cuja entrega ao Protocolo o avaliador já registrou.
  const idsCaixasEntregues = useMemo(
    () => new Set((caixasParaDevolver ?? []).filter(c => c.entrega).map(c => c.caixaId)),
    [caixasParaDevolver],
  )

  function abrirAvisoDevolucao() {
    setAvisoAberto('paraDevolver')
    setTimeout(() => document.getElementById('quadro-para-devolver')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
  }
  const correcaoPorProcesso = useMemo(
    () => new Map((correcoes ?? []).map(c => [c.processoId, c])),
    [correcoes],
  )

  function corrigirDevolvidos(grupo: CaixaComDevolvidos) {
    setCaixaNumero(grupo.caixaNumero)
    setCaixaBusca(grupo.caixaNumero)
    setFocoProcessoId(grupo.processoIds[0] ?? null)
  }

  function voltarParaDevolvidos() {
    setAvisoAberto('devolvidos')
    setCaixaNumero('')
    setCaixaBusca('')
    setSelecionadoId(null)
    setTimeout(() => document.getElementById('quadro-devolvidos')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 0)
  }

  // Quem não é Coordenação só pode avaliar caixas que constam numa
  // requisição pendente enviada a ele — não busca mais livremente.
  const { data: minhasRequisicoes } = useQuery({
    queryKey: ['minhas-requisicoes-pendentes', profile?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from('requisicoes_avaliacao')
        .select('*, caixa:caixa_id(numero, numero_fisico, setor, quantidade_declarada), criador:criado_por(nome)')
        .eq('avaliador_id', profile!.id)
        .eq('status', 'pendente')
        .order('created_at', { ascending: true })
      return (data ?? []) as (RequisicaoAvaliacao & {
        caixa: { numero: string; numero_fisico: string | null; setor: string | null; quantidade_declarada: number | null } | null
        criador: { nome: string } | null
      })[]
    },
    enabled: !!profile?.id && !isCoord,
  })

  // Fase 21 — antes de deixar carregar a caixa, cada requisição pendente
  // precisa ter uma CEPA emitida pelo Protocolo e, além disso, o próprio
  // avaliador precisa confirmar o recebimento (gerando a CRPA). Uma
  // consulta só, já que normalmente são poucas requisições pendentes.
  const idsRequisicoesPendentes = (minhasRequisicoes ?? []).map(r => r.id)
  const { data: cepasCrpasBrutos } = useQuery({
    queryKey: ['cepas-status', idsRequisicoesPendentes],
    queryFn: async () => {
      const { data } = await supabase
        .from('cepas')
        .select('id, requisicao_avaliacao_id, numero_sequencial, ano, crpas(id, numero_sequencial, ano)')
        .in('requisicao_avaliacao_id', idsRequisicoesPendentes)
      return (data ?? []) as any[]
    },
    enabled: !isCoord && idsRequisicoesPendentes.length > 0,
  })

  const statusPorRequisicao = useMemo(() => {
    const mapa = new Map<string, StatusCepaCrpa>()
    for (const c of cepasCrpasBrutos ?? []) {
      const crpa = Array.isArray(c.crpas) ? c.crpas[0] : c.crpas
      mapa.set(c.requisicao_avaliacao_id, {
        cepaId: c.id,
        cepaNumero: c.numero_sequencial,
        cepaAno: c.ano,
        crpaId: crpa?.id ?? null,
        crpaNumero: crpa?.numero_sequencial ?? null,
        crpaAno: crpa?.ano ?? null,
      })
    }
    return mapa
  }, [cepasCrpasBrutos])

  // Requisição selecionada para confirmar recebimento — abre o painel
  // com a declaração e o botão de confirmação explícita.
  const [confirmando, setConfirmando] = useState<{
    requisicaoId: string
    cepaId: string
    cepaNumero: number
    cepaAno: number
    caixaNumero: string
    /** Etiqueta + código ("72 (CX041)"), usado na declaração da CRPA. */
    caixaRotulo: string
    qtdProcessos: number
  } | null>(null)

  const confirmarRecebimento = useMutation({
    mutationFn: async (p: NonNullable<typeof confirmando>) => {
      if (!profile) throw new Error('Sessão expirada — recarregue a página.')
      const cepaCodigo = `CEPA ${String(p.cepaNumero).padStart(2, '0')}/${p.cepaAno}`
      const declaracao = declaracaoCrpa(p.caixaRotulo, p.qtdProcessos, cepaCodigo)
      const { data, error } = await supabase
        .from('crpas')
        .insert({ cepa_id: p.cepaId, avaliador_id: profile.id, declaracao })
        .select('numero_sequencial, ano')
        .single()
      if (error) throw error
      return { p, cepaCodigo, declaracao, numeroSequencial: data!.numero_sequencial as number, ano: data!.ano as number }
    },
    onSuccess: async ({ p, cepaCodigo, declaracao, numeroSequencial, ano }) => {
      await gerarCrpaPdf({
        numeroSequencial,
        ano,
        caixaNumero: p.caixaRotulo,
        avaliadorNome: profile?.nome ?? '—',
        qtdProcessos: p.qtdProcessos,
        cepaCodigo,
        declaracao,
        geradoEm: new Date(),
      })
      setConfirmando(null)
      qc.invalidateQueries({ queryKey: ['cepas-status'] })
      setCaixaBusca(p.caixaNumero)
    },
  })
  const [ttdSearch, setTtdSearch] = useState('')
  const [selectedTtd, setSelectedTtd] = useState<TtdCodigo | null>(null)
  // Fase 22 — data do último despacho, obrigatória para concluir a avaliação.
  const [despacho, setDespacho] = useState<DespachoForm>(DESPACHO_VAZIO)
  const [showDropdown, setShowDropdown] = useState(false)
  const dropdownRef = useRef<HTMLDivElement>(null)

  // Navegador da TTD completa — para quando a busca por palavra não acha
  // nada, porque o assunto na etiqueta do processo não bate com o texto
  // oficial da tabela (comum em processos antigos, sem padrão de escrita).
  const [mostrarTabela, setMostrarTabela] = useState(false)
  const [filtroTabela, setFiltroTabela] = useState('')

  const { data: ttdTodos, isFetching: carregandoTtdTodos } = useQuery({
    queryKey: ['ttd-todos'],
    queryFn: async () => {
      const { data } = await supabase
        .from('ttd_codigos')
        .select('*')
        .eq('status', 'vigente') // só código já em vigor pode classificar processo — "proposta" ainda não foi aprovado
        .order('classe', { ascending: true })
        .order('codigo', { ascending: true })
      return (data ?? []) as TtdCodigo[]
    },
    enabled: mostrarTabela,
    staleTime: 1000 * 60 * 10,
  })

  const gruposTabela = useMemo(() => {
    const termo = filtroTabela.trim().toLowerCase()
    const itens = (ttdTodos ?? []).filter(t =>
      !termo ||
      t.codigo?.toLowerCase().includes(termo) ||
      t.assunto?.toLowerCase().includes(termo) ||
      t.classe?.toLowerCase().includes(termo) ||
      t.serie?.toLowerCase().includes(termo),
    )
    const map = new Map<string, TtdCodigo[]>()
    for (const t of itens) {
      const chave = t.classe?.trim() || 'Sem classe definida'
      if (!map.has(chave)) map.set(chave, [])
      map.get(chave)!.push(t)
    }
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'))
  }, [ttdTodos, filtroTabela])

  function escolherTtd(ttd: TtdCodigo) {
    setSelectedTtd(ttd)
    setTtdSearch(`${ttd.codigo} — ${ttd.assunto}`)
    setShowDropdown(false)
    setMostrarTabela(false)
    setTtdAberta(false)
  }

  const hoje = startOfDay(new Date()).toISOString()

  useEffect(() => {
    function handleClick(e: MouseEvent) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) setShowDropdown(false)
    }
    document.addEventListener('mousedown', handleClick)
    return () => document.removeEventListener('mousedown', handleClick)
  }, [])

  // Some sozinho depois de alguns segundos — não precisa de botão de fechar.
  useEffect(() => {
    if (!toast) return
    const t = setTimeout(() => setToast(null), 3000)
    return () => clearTimeout(t)
  }, [toast])

  // Troca de caixa (por qualquer caminho: campo de busca, chip de atalho ou
  // depois de emitir uma CEPA) não deve carregar seleção/busca de outra caixa.
  useEffect(() => {
    setSelecionadoId(null)
    setBuscaProcesso('')
  }, [caixaBusca])

  const { data: caixaInfo, isFetching: buscandoCaixa } = useQuery({
    queryKey: ['avaliacao-caixa', caixaBusca],
    queryFn: async () => {
      const { data: caixa } = await supabase.from('caixas').select('id, numero, numero_fisico, setor').eq('numero', caixaBusca).maybeSingle()
      if (!caixa) return { caixa: null, processos: [] as Processo[], decisoes: new Map<string, string | null>() }

      const { data: processos } = await supabase
        .from('processos')
        .select('*, ttd:ttd_codigo_id(*)')
        .eq('caixa_id', caixa.id)
        .order('created_at', { ascending: true })

      const ids = (processos ?? []).map(p => p.id)
      // Para cada processo já resolvido, guardamos também a decisão (Eliminação/
      // Guarda Permanente) — usada na lista de acompanhamento da caixa.
      const decisoes = new Map<string, string | null>()
      if (ids.length > 0) {
        const { data: avals } = await supabase
          .from('avaliacoes')
          .select('processo_id, status, decisao')
          .in('processo_id', ids)
          .in('status', STATUS_RESOLVE)
        for (const a of avals ?? []) decisoes.set(a.processo_id, a.decisao)
      }

      return { caixa, processos: (processos ?? []) as Processo[], decisoes }
    },
    enabled: caixaBusca.length > 0,
  })

  const processos = caixaInfo?.processos ?? []
  const decisoes = caixaInfo?.decisoes ?? new Map<string, string | null>()
  const pendentes = processos.filter(p => !decisoes.has(p.id))
  // Se o avaliador escolheu manualmente um processo pendente (clicando na
  // lista "Nesta caixa" ou usando a busca), ele vira o atual — fora da
  // ordem padrão. Se a seleção não existir mais (já foi avaliada por outra
  // via, ou a caixa mudou), cai de volta no primeiro pendente da ordem.
  const selecionado = selecionadoId ? pendentes.find(p => p.id === selecionadoId) ?? null : null
  const atual = selecionado ?? pendentes[0] ?? null
  const totalNaCaixa = processos.length
  const concluidosNaCaixa = totalNaCaixa - pendentes.length
  const posicaoAtual = atual ? processos.findIndex(p => p.id === atual.id) + 1 : concluidosNaCaixa + 1
  const progressoPct = totalNaCaixa > 0 ? Math.round((concluidosNaCaixa / totalNaCaixa) * 100) : 0

  const resumoCaixa = useMemo(() => {
    let elim = 0
    let perm = 0
    for (const d of decisoes.values()) {
      if (isEliminacao(d)) elim++
      else perm++
    }
    return { elim, perm }
  }, [decisoes])

  // Lista "Nesta caixa" filtrada pela busca por número/assunto — é a mesma
  // tolerância simples (sem acento, case-insensitive) usada em outras buscas
  // do sistema, mas aqui comparando texto corrido (não é busca por TTD).
  const processosFiltrados = useMemo(() => {
    const termo = buscaProcesso.trim().toLowerCase()
    if (!termo) return processos
    return processos.filter(p =>
      (p.numero_documento ?? '').toLowerCase().includes(termo) ||
      (p.assunto_processo ?? '').toLowerCase().includes(termo),
    )
  }, [processos, buscaProcesso])

  // Última devolução (se houver) do processo atual, para mostrar o motivo ao avaliador
  const { data: devolucao } = useQuery({
    queryKey: ['avaliacao-devolucao', atual?.id],
    queryFn: async () => {
      const { data } = await supabase
        .from('avaliacoes')
        .select('motivo_devolucao, created_at, confirmado_em, devolvido_por:confirmado_por(nome)')
        .eq('processo_id', atual!.id)
        .eq('status', 'devolvida')
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      return data
    },
    enabled: !!atual?.id,
  })

  // "Corrigir agora": quando a caixa carrega, abre direto o processo devolvido.
  useEffect(() => {
    if (!focoProcessoId || !caixaInfo?.caixa) return
    if (pendentes.some(p => p.id === focoProcessoId)) setSelecionadoId(focoProcessoId)
    setFocoProcessoId(null)
    setTimeout(() => document.getElementById('avaliacao-processo-atual')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 50)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focoProcessoId, caixaInfo])

  useEffect(() => {
    setDespacho(atual ? despachoInicial(atual) : DESPACHO_VAZIO)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [atual?.id])

  const despachoCheck = atual ? validarDespacho(despacho, atual.ano_producao ?? null) : null
  const despachoOk = despachoCheck && 'ok' in despachoCheck ? despachoCheck.ok : null
  const despachoErro = despachoCheck && 'erro' in despachoCheck ? despachoCheck.erro : null

  useEffect(() => {
    if (atual?.ttd) {
      setSelectedTtd(atual.ttd)
      setTtdSearch(`${atual.ttd.codigo} — ${atual.ttd.assunto}`)
    } else {
      setSelectedTtd(null)
      setTtdSearch('')
    }
  }, [atual?.id])

  const { data: ttdResults } = useQuery({
    queryKey: ['ttd-search-avaliacao', ttdSearch],
    queryFn: async () => {
      if (ttdSearch.length < 2) return []
      const { data } = await supabase
        .from('ttd_codigos')
        .select('*')
        .or(`codigo.ilike.%${ttdSearch}%,assunto.ilike.%${ttdSearch}%`)
        .eq('status', 'vigente') // só código já em vigor pode classificar processo — "proposta" ainda não foi aprovado
        .limit(10)
      return (data ?? []) as TtdCodigo[]
    },
    enabled: ttdSearch.length >= 2 && ttdSearch !== `${selectedTtd?.codigo} — ${selectedTtd?.assunto}`,
  })

  const { data: avaliadosHoje } = useQuery({
    queryKey: ['minhas-avaliacoes-hoje', profile?.id, hoje],
    queryFn: async () => {
      const { data } = await supabase
        .from('avaliacoes')
        .select('*, processo:processo_id(numero_documento, ano_producao)')
        .eq('avaliado_por', profile!.id)
        .gte('created_at', hoje)
        .order('created_at', { ascending: false })
        .limit(5)
      return (data ?? []) as (Avaliacao & { processo: { numero_documento: string; ano_producao: number | null } })[]
    },
    enabled: !!profile?.id,
  })

  const { data: totalHojeCount } = useQuery({
    queryKey: ['minhas-avaliacoes-hoje-count', profile?.id, hoje],
    queryFn: async () => {
      const { count } = await supabase
        .from('avaliacoes')
        .select('*', { count: 'exact', head: true })
        .eq('avaliado_por', profile!.id)
        .gte('created_at', hoje)
      return count ?? 0
    },
    enabled: !!profile?.id,
  })

  const salvar = useMutation({
    mutationFn: async () => {
      if (!atual || !selectedTtd || !profile) return null
      // Fase 22: sem a data do último despacho (ou a explicação) não conclui.
      if (!despachoOk) throw new Error(despachoErro ?? 'Informe a data do último despacho.')
      const atualizacao: Record<string, unknown> = {
        data_ultima_movimentacao: despachoOk.data,
        sem_data_ultima_movimentacao: despachoOk.situacao !== 'data',
        despacho_situacao: despachoOk.situacao,
        despacho_precisao: despachoOk.precisao,
        despacho_justificativa: despachoOk.justificativa,
        despacho_conferido_por: profile.id,
        despacho_conferido_em: new Date().toISOString(),
      }
      if (atual.ttd_codigo_id !== selectedTtd.id) {
        atualizacao.ttd_codigo_id = selectedTtd.id
        atualizacao.requer_revisao_manual = false
      }
      const { error: e1 } = await supabase.from('processos').update(atualizacao).eq('id', atual.id)
      if (e1) throw e1
      const { error: e2 } = await supabase.from('avaliacoes').insert({
        processo_id: atual.id,
        avaliado_por: profile.id,
        decisao: selectedTtd.destinacao_final,
        pilar_id: profile.pilar_id,
        despacho_situacao: despachoOk.situacao,
        despacho_data: despachoOk.data,
        despacho_precisao: despachoOk.precisao,
        despacho_justificativa: despachoOk.justificativa,
      })
      if (e2) throw e2
      return { numero: numeroComAno(atual.numero_documento, atual.ano_producao), decisao: selectedTtd.destinacao_final }
    },
    onSuccess: (resultado) => {
      qc.invalidateQueries({ queryKey: ['avaliacao-caixa', caixaBusca] })
      qc.invalidateQueries({ queryKey: ['minhas-avaliacoes-hoje'] })
      qc.invalidateQueries({ queryKey: ['minhas-avaliacoes-hoje-count'] })
      qc.invalidateQueries({ queryKey: ['minhas-requisicoes-pendentes'] })
      qc.invalidateQueries({ queryKey: ['devolvidos-avaliador'] })
      qc.invalidateQueries({ queryKey: ['avaliacao-devolucao'] })
      qc.invalidateQueries({ queryKey: ['caixas-para-devolver'] })
      setSelectedTtd(null)
      setTtdSearch('')
      setDespacho(DESPACHO_VAZIO)
      // Depois de salvar, volta a sugerir o próximo da ordem padrão — o
      // avaliador clica/busca de novo o próximo processo físico em mãos.
      setSelecionadoId(null)
      if (resultado) {
        setToast(`Avaliação salva — processo ${resultado.numero} classificado como ${resultado.decisao || '—'}.`)
      }
    },
  })

  function buscarCaixa() {
    setCaixaBusca(caixaNumero.trim())
  }

  return (
    <div className={clsx(modoAvaliador && 'lg:grid lg:grid-cols-[minmax(0,1fr)_400px] lg:items-start lg:gap-5')}>
    <div className="card p-5 relative min-w-0">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h2 className="font-semibold text-gray-900">{modoAvaliador ? 'Avaliar processos' : 'Avaliação de Processos'}</h2>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Qual caixa está aberta, pelo número da etiqueta física */}
          {caixaInfo?.caixa && <CaixaEtiquetaBadge caixa={caixaInfo.caixa} />}
          {caixaInfo?.caixa && totalNaCaixa > 0 && (
            <span className="text-xs px-2.5 py-1 rounded-full bg-teal-50 text-teal-700 font-semibold">
              Processo {Math.min(posicaoAtual, totalNaCaixa)} de {totalNaCaixa}
            </span>
          )}
          <span className="text-xs px-2.5 py-1 rounded-full bg-gray-100 text-gray-600 font-medium">
            {totalHojeCount ?? 0} hoje
          </span>
        </div>
      </div>

      {/* Perfil avaliação: os avisos vão para uma faixa recolhida logo abaixo das caixas. */}
      {!modoAvaliador && <QuadroDevolvidos grupos={gruposDevolvidos ?? []} onCorrigir={corrigirDevolvidos} />}

      {/* Selecionar caixa: Coordenação busca livremente; os demais só
          veem as caixas que foram enviadas a eles numa requisição */}
      {isCoord ? (
        <div className="flex gap-2 mb-4">
          <input
            className="input max-w-[220px]"
            placeholder="Nº da caixa a avaliar…"
            value={caixaNumero}
            onChange={e => setCaixaNumero(e.target.value)}
            onKeyDown={e => e.key === 'Enter' && buscarCaixa()}
          />
          <button className="btn-secondary text-sm" onClick={buscarCaixa} disabled={!caixaNumero.trim()}>
            <Search size={14} /> Buscar
          </button>
        </div>
      ) : (
        <div className="mb-4">
          <label className="label">{modoAvaliador ? 'Caixas que chegaram para você' : 'Requisições pendentes para você'}</label>
          {modoAvaliador && (minhasRequisicoes ?? []).some(r => r.caixa?.numero_fisico?.trim()) && (
            <p className="-mt-1 mb-2 text-xs text-gray-500">
              O número de cada caixa é o mesmo escrito na <strong>etiqueta da caixa física</strong>. Entre parênteses,
              o código que o sistema usa por dentro.
            </p>
          )}
          {(minhasRequisicoes ?? []).length === 0 ? (
            <p className="text-sm text-gray-500">
              {modoAvaliador
                ? 'Nenhuma caixa esperando você no momento. Quando o Protocolo enviar uma, ela aparece aqui.'
                : 'Nenhuma requisição pendente no momento. Aguarde a Coordenação enviar uma caixa para você avaliar.'}
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {[...(minhasRequisicoes ?? [])].sort((a, b) => {
                // Primeiro o que pede ação: confirmar recebimento, depois devolver ao Protocolo.
                const rank = (r: typeof a) => {
                  const st = statusPorRequisicao.get(r.id)
                  if (modoAvaliador && idsCaixasConcluidas.has(r.caixa_id)) return 1
                  if (!st) return 3
                  return st.crpaId ? 2 : 0
                }
                return rank(a) - rank(b)
              }).map(r => {
                const caixaNumero = r.caixa?.numero ?? '—'
                // Nos botões aparece primeiro o número da ETIQUETA (o que o
                // avaliador lê na caixa física) e, menor, o código do sistema.
                const etiqueta = numeroParaLocalizar(r.caixa)
                const codigoSistema = r.caixa?.numero_fisico?.trim() ? (
                  <span className="font-normal opacity-75">(sistema: {caixaNumero})</span>
                ) : null
                const qtdProcessos = r.caixa?.quantidade_declarada ?? 0
                const status = statusPorRequisicao.get(r.id)

                if (modoAvaliador && idsCaixasConcluidas.has(r.caixa_id)) {
                  const entregue = idsCaixasEntregues.has(r.caixa_id)
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setCaixaBusca(caixaNumero)}
                      className={clsx(
                        'text-xs px-3 py-1.5 rounded-full border font-medium flex items-center gap-1.5 transition-colors',
                        caixaBusca === caixaNumero
                          ? 'bg-emerald-600 text-white border-emerald-600'
                          : 'border-emerald-300 bg-emerald-50 text-emerald-900 hover:border-emerald-400',
                      )}
                    >
                      <PackageCheck size={12} />
                      Caixa {etiqueta} {codigoSistema} · {entregue ? 'entregue, aguardando o Protocolo confirmar' : 'avaliação concluída — devolva ao Protocolo'}
                    </button>
                  )
                }

                if (!status) {
                  return (
                    <span
                      key={r.id}
                      title="O Protocolo ainda não emitiu a CEPA (Confirmação de Envio) desta caixa."
                      className="text-xs px-3 py-1.5 rounded-full border border-dashed border-gray-300 text-gray-500 font-medium"
                    >
                      Caixa {etiqueta} {codigoSistema} · {modoAvaliador ? 'aguardando o Protocolo emitir a CEPA' : 'aguardando emissão da CEPA'}
                    </span>
                  )
                }

                if (!status.crpaId) {
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() =>
                        setConfirmando({
                          requisicaoId: r.id,
                          cepaId: status.cepaId,
                          cepaNumero: status.cepaNumero,
                          cepaAno: status.cepaAno,
                          caixaNumero,
                          caixaRotulo: rotuloCaixa(r.caixa),
                          qtdProcessos,
                        })
                      }
                      className="text-xs px-3 py-1.5 rounded-full border border-amber-300 bg-amber-50 text-amber-800 font-medium hover:border-amber-400 flex items-center gap-1.5"
                    >
                      <FileSignature size={12} />
                      Caixa {etiqueta} {codigoSistema} · {modoAvaliador ? 'confirme que recebeu' : 'confirmar recebimento'}
                    </button>
                  )
                }

                return (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => setCaixaBusca(caixaNumero)}
                    className={clsx(
                      'text-xs px-3 py-1.5 rounded-full border font-medium transition-colors',
                      caixaBusca === caixaNumero
                        ? 'bg-teal-500 text-white border-teal-500'
                        : 'bg-white border-gray-300 text-gray-700 hover:border-teal-400',
                    )}
                  >
                    Caixa {etiqueta} {codigoSistema} · {modoAvaliador ? 'pronta para avaliar' : 'enviada por'} {modoAvaliador ? '' : (r.criador?.nome?.split(' ')[0] ?? '—')}
                  </button>
                )
              })}
            </div>
          )}

          {confirmando && (
            <div className="mt-3 bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs">
              <p className="font-semibold text-gray-900 mb-1.5 flex items-center gap-1.5">
                <FileSignature size={13} />
                Confirmação de Recebimento de Processos para Avaliação (CRPA)
              </p>
              <p className="text-gray-700 mb-2 leading-relaxed">
                {declaracaoCrpa(
                  confirmando.caixaRotulo,
                  confirmando.qtdProcessos,
                  `CEPA ${String(confirmando.cepaNumero).padStart(2, '0')}/${confirmando.cepaAno}`,
                )}
              </p>
              <p className="text-gray-500 mb-3">
                Ao confirmar, você assina eletronicamente este recebimento em seu nome
                {profile?.nome ? ` (${profile.nome})` : ''} e a caixa fica liberada para avaliação.
              </p>
              {confirmarRecebimento.isError && (
                <p className="text-red-600 mb-2">Erro ao confirmar o recebimento. Tente novamente.</p>
              )}
              <div className="flex gap-2">
                <button
                  className="btn-primary text-xs py-1.5 px-3"
                  disabled={confirmarRecebimento.isPending}
                  onClick={() => confirmarRecebimento.mutate(confirmando)}
                >
                  {confirmarRecebimento.isPending ? 'Confirmando…' : 'Confirmar recebimento e gerar CRPA'}
                </button>
                <button
                  type="button"
                  className="text-gray-500 hover:text-gray-700"
                  onClick={() => setConfirmando(null)}
                >
                  Cancelar
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {modoAvaliador && (
        <>
          <FaixaAvisos
            aberto={avisoAberto}
            onAlternar={a => setAvisoAberto(atual => (atual === a ? null : a))}
            devolvidos={totalDevolvidos(gruposDevolvidos ?? [])}
            paraDevolver={(caixasParaDevolver ?? []).length}
            paraDevolverSoEntregues={(caixasParaDevolver ?? []).length > 0 && (caixasParaDevolver ?? []).every(c => c.entrega)}
            corrigidos={(correcoes ?? []).length}
          />
          {avisoAberto === 'devolvidos' && (
            <QuadroDevolvidos grupos={gruposDevolvidos ?? []} onCorrigir={corrigirDevolvidos} />
          )}
          {avisoAberto === 'paraDevolver' && (
            <QuadroCaixasParaDevolver
              caixas={caixasParaDevolver ?? []}
              onAbrir={numero => {
                setCaixaNumero(numero)
                setCaixaBusca(numero)
              }}
            />
          )}
          {avisoAberto === 'corrigidos' && <QuadroCorrigidos itens={correcoes ?? []} />}
      {modoAvaliador && (
        <details className="mb-4 rounded-xl border border-gray-200 bg-gray-50 p-3">
          <summary className="cursor-pointer text-sm font-semibold text-gray-900">Como funciona, em 3 passos</summary>
          <ol className="mt-3 grid gap-2 sm:grid-cols-3">
            <li className="rounded-lg bg-white p-3 text-xs text-gray-700">
              <p className="mb-1 text-sm font-semibold text-gray-900">1. Receba a caixa</p>
              Quando o Protocolo enviar, o botão da caixa pede para você <strong>confirmar que recebeu</strong>. Depois ela fica pronta para avaliar.
            </li>
            <li className="rounded-lg bg-white p-3 text-xs text-gray-700">
              <p className="mb-1 text-sm font-semibold text-gray-900">2. Avalie cada processo</p>
              Leia o assunto, escolha o código na TTD ao lado e confirme. O próximo processo abre sozinho.
            </li>
            <li className="rounded-lg bg-white p-3 text-xs text-gray-700">
              <p className="mb-1 text-sm font-semibold text-gray-900">3. Devolva ao Protocolo</p>
              Ao avaliar o último processo, <strong>entregue os processos físicos ao Protocolo</strong> e clique em <strong>"Entreguei ao Protocolo"</strong> (gera o TDPA). O Protocolo confirma que recebeu, e o que for corrigido aparece aqui em azul.
            </li>
          </ol>
        </details>
      )}
        </>
      )}

      {caixaBusca && buscandoCaixa && (
        <p className="text-sm text-gray-500 py-4">Buscando…</p>
      )}

      {caixaBusca && !buscandoCaixa && !caixaInfo?.caixa && (
        <p className="text-sm text-orange-600 bg-orange-50 rounded-lg px-3 py-2">
          Caixa {caixaBusca} não encontrada. Confira o número ou catalogue os processos dela primeiro.
        </p>
      )}

      {caixaInfo?.caixa && totalNaCaixa === 0 && (
        <p className="text-sm text-gray-500 py-4">Essa caixa ainda não tem processos catalogados.</p>
      )}

      {/* Barra de progresso da caixa — sempre visível enquanto há uma
          caixa carregada, para o avaliador nunca se sentir perdido no
          meio da tarefa. */}
      {caixaInfo?.caixa && totalNaCaixa > 0 && (
        <div className="mb-4">
          <div className="h-1.5 rounded-full bg-gray-100 overflow-hidden">
            <div
              className="h-full rounded-full bg-teal-500 transition-all duration-500"
              style={{ width: `${atual ? progressoPct : 100}%` }}
            />
          </div>
        </div>
      )}

      {/* Tela de conclusão da caixa */}
      {caixaInfo?.caixa && totalNaCaixa > 0 && !atual && (
        <div className="text-center py-6 mb-2">
          <div className="w-14 h-14 rounded-full bg-teal-50 border border-teal-200 text-teal-600 flex items-center justify-center mx-auto mb-3">
            <CheckCircle2 size={26} />
          </div>
          <p className="font-semibold text-gray-900 mb-1">Caixa {numeroParaLocalizar(caixaInfo.caixa)} concluída!</p>
          {caixaInfo.caixa.numero_fisico?.trim() && (
            <p className="text-xs text-gray-400 -mt-0.5 mb-1">no sistema: {caixaInfo.caixa.numero}</p>
          )}
          <p className="text-sm text-gray-500 mb-4">Você avaliou todos os {totalNaCaixa} processos desta caixa.</p>
          {modoAvaliador && (
            <div className="mx-auto mb-4 flex max-w-md items-start gap-2 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-left text-sm text-emerald-900">
              <PackageCheck size={18} className="mt-0.5 shrink-0" />
              {idsCaixasEntregues.has(caixaInfo.caixa.id) ? (
                <p>
                  <strong>Entrega registrada.</strong> Agora falta o Protocolo confirmar que recebeu. A caixa sai da
                  sua lista quando a confirmação for feita.
                </p>
              ) : (
                <div>
                  <p>
                    <strong>Próximo passo:</strong> entregue os processos físicos desta caixa ao Protocolo e registre a
                    entrega no Portal. A conferência é feita lá, e você não precisa esperar por ela.
                  </p>
                  {idsCaixasConcluidas.has(caixaInfo.caixa.id) && (
                    <button
                      type="button"
                      onClick={abrirAvisoDevolucao}
                      className="mt-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-800"
                    >
                      <PackageCheck size={13} /> Já entreguei: registrar a entrega
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
          <div className="flex justify-center gap-3 flex-wrap">
            <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-2 min-w-[6.5rem]">
              <p className="text-lg font-bold text-gray-900">{totalNaCaixa}</p>
              <p className="text-xs text-gray-500 uppercase tracking-wide">Avaliados</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-2 min-w-[6.5rem]">
              <p className="text-lg font-bold text-red-600">{resumoCaixa.elim}</p>
              <p className="text-xs text-gray-500 uppercase tracking-wide">Eliminação</p>
            </div>
            <div className="bg-gray-50 border border-gray-200 rounded-xl px-4 py-2 min-w-[6.5rem]">
              <p className="text-lg font-bold text-teal-600">{resumoCaixa.perm}</p>
              <p className="text-xs text-gray-500 uppercase tracking-wide">Guarda Perm.</p>
            </div>
          </div>
        </div>
      )}

      {atual && (
        <div id="avaliacao-processo-atual" className="mb-4 scroll-mt-4">
          {devolucao && (
            <div className="mb-4 rounded-xl border-2 border-red-500 bg-white p-4">
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2.5 py-0.5 text-xs font-semibold text-red-800">
                  <Undo2 size={11} /> Devolvido pela Coordenação
                </span>
                <span className="text-xs text-gray-500">
                  Processo {numeroComAno(atual.numero_documento, atual.ano_producao)}
                  {(() => {
                    const por = Array.isArray(devolucao.devolvido_por) ? devolucao.devolvido_por[0] : devolucao.devolvido_por
                    const quando = devolucao.confirmado_em ?? devolucao.created_at
                    return ` · devolvido${por?.nome ? ` por ${por.nome}` : ''}${quando ? ` em ${format(new Date(quando), 'dd/MM/yyyy')}` : ''}`
                  })()}
                </span>
              </div>
              <div className="rounded-md border-l-4 border-red-500 bg-red-50 px-3 py-2.5">
                <p className="text-xs font-semibold uppercase tracking-wide text-red-800">Motivo da devolução</p>
                <p className="text-base text-gray-900">{devolucao.motivo_devolucao || 'Motivo não informado. Fale com a Coordenação.'}</p>
              </div>
              <div className="mt-3 grid gap-2 sm:grid-cols-3">
                <div className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-gray-700">
                  <p className="font-semibold text-teal-700">1. Leia o motivo</p>
                  Ele explica o que a Coordenação pede para rever.
                </div>
                <div className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-gray-700">
                  <p className="font-semibold text-teal-700">2. Escolha o código correto</p>
                  {modoAvaliador ? 'Busque pelo assunto ou pelo código na tabela TTD, ao lado.' : 'Busque pelo assunto ou pelo código na tabela TTD, logo abaixo.'}
                </div>
                <div className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-gray-700">
                  <p className="font-semibold text-teal-700">3. Confira a data e salve</p>
                  Confira a data do último despacho e salve. O processo volta para a Coordenação confirmar.
                </div>
              </div>
              {(gruposDevolvidos ?? []).length > 0 && (
                <button type="button" className="btn-secondary text-xs mt-3" onClick={voltarParaDevolvidos}>
                  Voltar à lista de devolvidos
                </button>
              )}
            </div>
          )}
          {/* O que é o processo: número, ano, interessado e — o mais
              importante para escolher a classificação — o assunto. */}
          <div className="bg-gray-50 rounded-lg p-3 mb-4">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-500 mb-1.5">
              <span>
                Processo <strong className="font-mono text-gray-800">{numeroComAno(atual.numero_documento, atual.ano_producao)}</strong>
                {' '}· {atual.ano_producao ?? '—'}{atual.ano_producao_complemento ?? ''}
              </span>
              {atual.interessado && (
                <span>Interessado: <strong className="text-gray-800">{atual.interessado}</strong></span>
              )}
            </div>
            <p className="text-sm text-gray-800 leading-relaxed">
              {atual.assunto_processo || 'Este processo não tem assunto cadastrado — confira o documento físico antes de classificar.'}
            </p>
          </div>

          {/* Passo 1 — encontrar o código */}
          <div className="flex items-start gap-3">
            <span
              className={clsx(
                'shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border mt-0.5 transition-colors',
                selectedTtd ? 'bg-teal-50 border-teal-200 text-teal-600' : 'bg-teal-500 border-teal-500 text-white',
              )}
            >
              {selectedTtd ? <Check size={14} /> : 1}
            </span>
            <div className="flex-1 min-w-0" ref={dropdownRef}>
              <p className="font-semibold text-gray-900 text-sm mb-0.5">
                {modoAvaliador ? 'Escolha o código na Tabela de Temporalidade (TTD)' : 'Encontre o código na Tabela de Temporalidade (TTD)'}
              </p>
              {modoAvaliador ? (
                <>
                  <p className="text-xs text-gray-500 mb-2">
                    <span className="hidden lg:inline">
                      Use a tabela ao lado: digite o código ou uma palavra do assunto (ex.: convênio) e clique em <strong>Usar este código</strong>.
                    </span>
                    <span className="lg:hidden">
                      Abra a tabela, procure o código ou uma palavra do assunto (ex.: convênio) e toque em <strong>Usar este código</strong>.
                    </span>
                  </p>
                  <button type="button" className="btn-secondary mb-2 text-sm lg:hidden" onClick={() => setTtdAberta(true)}>
                    <BookOpen size={14} /> Abrir a Tabela TTD
                  </button>
                  {!selectedTtd && (
                    <p className="rounded-lg border border-dashed border-gray-300 px-3 py-2 text-xs text-gray-500">
                      Nenhum código escolhido ainda.
                    </p>
                  )}
                </>
              ) : (
              <p className="text-xs text-gray-500 mb-2">
                Digite parte do código (ex.: 020.1) ou uma palavra do assunto acima (ex.: convênio).
              </p>
              )}
              {!modoAvaliador && (<>
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  className="input pl-8 text-sm"
                  placeholder="Buscar código ou assunto na TTD…"
                  value={ttdSearch}
                  onChange={e => { setTtdSearch(e.target.value); setShowDropdown(true); if (!e.target.value) setSelectedTtd(null) }}
                  onFocus={() => setShowDropdown(true)}
                />
                {ttdSearch.length > 0 && ttdSearch.length < 2 && (
                  <p className="text-xs text-gray-500 mt-1">Digite ao menos 2 letras para buscar.</p>
                )}
                {showDropdown && ttdSearch.length >= 2 && ttdSearch !== `${selectedTtd?.codigo} — ${selectedTtd?.assunto}` && (
                  <div className="absolute z-30 mt-1 w-full bg-white border border-gray-200 rounded-xl shadow-lg max-h-60 overflow-y-auto">
                    {(ttdResults ?? []).length > 0 ? (
                      (ttdResults ?? []).map(ttd => (
                        <button
                          key={ttd.id}
                          type="button"
                          className="w-full text-left px-3 py-2 hover:bg-gray-50 border-b last:border-0 text-xs"
                          onClick={() => escolherTtd(ttd)}
                        >
                          <span className="font-mono font-semibold text-teal-600">{ttd.codigo}</span> — {ttd.assunto}
                        </button>
                      ))
                    ) : (
                      <p className="px-3 py-3 text-xs text-gray-500">
                        Nenhum código encontrado para "{ttdSearch}".
                      </p>
                    )}
                  </div>
                )}
              </div>
              <button
                type="button"
                onClick={() => { setFiltroTabela(''); setMostrarTabela(true) }}
                className="text-xs text-teal-600 hover:text-teal-700 font-medium inline-flex items-center gap-1 mt-1.5"
              >
                <List size={12} /> Não achou? Navegue pela tabela completa da TTD
              </button>
              </>)}

              {selectedTtd && (
                <div className="mt-3 bg-teal-50 border border-teal-100 rounded-lg px-3 py-2.5 text-xs space-y-1">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-gray-500">Código escolhido</span>
                    <span className="font-mono font-semibold text-gray-800">{selectedTtd.codigo}</span>
                  </div>
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-gray-500">Destinação final</span>
                    <DecisaoBadge destino={selectedTtd.destinacao_final} />
                  </div>
                  {(selectedTtd.classe || selectedTtd.serie) && (
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-gray-500">Classe/Série</span>
                      <span className="text-gray-700 text-right">{[selectedTtd.classe, selectedTtd.serie].filter(Boolean).join(' / ')}</span>
                    </div>
                  )}
                  {selectedTtd.fase_corrente && (
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-gray-500">Fase corrente</span>
                      <span className="text-gray-700">{selectedTtd.fase_corrente}</span>
                    </div>
                  )}
                </div>
              )}
              {selectedTtd && isEliminacao(selectedTtd.destinacao_final) && (
                <p className="mt-2 text-xs text-amber-700 flex items-center gap-1.5">
                  <Clock size={12} />
                  Como é Eliminação, esta avaliação vai para conferência do Responsável do Eixo antes de valer.
                </p>
              )}
            </div>
          </div>

          {/* Passo 2 — data do último despacho (Fase 22) */}
          <DespachoPasso
            numero={2}
            form={despacho}
            onChange={setDespacho}
            completo={!!despachoOk}
            ehEliminacao={!!selectedTtd && isEliminacao(selectedTtd.destinacao_final)}
          />

          {/* Passo 3 — confirmar e avançar */}
          <div className="flex items-start gap-3 mt-4 pt-4 border-t border-gray-100">
            <span
              className={clsx(
                'shrink-0 w-7 h-7 rounded-full flex items-center justify-center text-xs font-bold border mt-0.5 transition-colors',
                selectedTtd && despachoOk ? 'bg-teal-500 border-teal-500 text-white' : 'bg-gray-100 border-gray-200 text-gray-500',
              )}
            >
              3
            </span>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-gray-900 text-sm mb-0.5">Confirme e avance</p>
              <p className="text-xs text-gray-500 mb-3">
                {!selectedTtd
                  ? 'Escolha um código no passo 1 para liberar a confirmação.'
                  : !despachoOk
                    ? (despachoErro ?? 'Complete o passo 2 para liberar a confirmação.')
                    : 'Confira o código e a data acima e confirme para salvar esta avaliação.'}
              </p>
              {salvar.isError && (
                <p className="mb-2 text-xs text-red-600">
                  Erro ao salvar a avaliação. {(salvar.error as Error | null)?.message?.includes('chk_') ? 'Confira a data do último despacho e a explicação.' : 'Tente novamente.'}
                </p>
              )}
              <button
                className="btn-primary text-sm w-full justify-center py-2.5"
                disabled={!selectedTtd || !despachoOk || salvar.isPending}
                onClick={() => salvar.mutate()}
              >
                {salvar.isPending ? 'Salvando…' : 'Confirmar avaliação e ir para o próximo'} <ArrowRight size={14} />
              </button>
              <p className="text-xs text-gray-500 text-center mt-1.5">
                Isso salva a decisão deste processo e já abre o próximo da caixa.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Acompanhamento de todos os processos desta caixa — para o
          avaliador sempre saber quanto já fez e quanto falta. */}
      {caixaInfo?.caixa && totalNaCaixa > 0 && (
        <div className="border-t border-gray-100 pt-3 mt-2">
          <div className="flex items-center justify-between mb-2 gap-2 flex-wrap">
            <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide">
              Nesta caixa · {totalNaCaixa} processo{totalNaCaixa === 1 ? '' : 's'}
            </p>
            {selecionado && (
              <span className="text-xs px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 font-medium border border-amber-200">
                Fora da ordem padrão
              </span>
            )}
          </div>
          <div className="relative mb-2">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
            <input
              type="text"
              value={buscaProcesso}
              onChange={e => setBuscaProcesso(e.target.value)}
              placeholder="Buscar processo por número ou assunto…"
              className="w-full text-xs pl-8 pr-7 py-1.5 rounded-lg border border-gray-200 focus:outline-none focus:ring-2 focus:ring-teal-400/40 focus:border-teal-400"
            />
            {buscaProcesso && (
              <button
                onClick={() => setBuscaProcesso('')}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-700"
                title="Limpar busca"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <p className="text-xs text-gray-500 mb-1.5">
            Clique em um processo pendente para avaliá-lo agora, fora da ordem da lista.
          </p>
          <div className="divide-y divide-gray-100 max-h-64 overflow-y-auto">
            {processosFiltrados.length === 0 && (
              <p className="text-xs text-gray-500 py-3 text-center">Nenhum processo encontrado para "{buscaProcesso}".</p>
            )}
            {processosFiltrados.map(p => {
              const i = processos.findIndex(pr => pr.id === p.id)
              const decisao = decisoes.get(p.id)
              const isDone = decisoes.has(p.id)
              const isCurrent = atual?.id === p.id
              return (
                <div
                  key={p.id}
                  role={isDone ? undefined : 'button'}
                  tabIndex={isDone ? undefined : 0}
                  onClick={() => !isDone && setSelecionadoId(p.id)}
                  onKeyDown={e => {
                    if (!isDone && (e.key === 'Enter' || e.key === ' ')) {
                      e.preventDefault()
                      setSelecionadoId(p.id)
                    }
                  }}
                  className={clsx(
                    'flex items-center gap-3 py-2 text-xs rounded-lg',
                    isCurrent && 'bg-teal-50/70 -mx-2 px-2',
                    !isDone && !isCurrent && 'cursor-pointer hover:bg-gray-50 -mx-2 px-2',
                  )}
                >
                  <span
                    className={clsx(
                      'w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold shrink-0 border',
                      isDone
                        ? 'bg-teal-500 border-teal-500 text-white'
                        : isCurrent
                        ? 'bg-teal-50 border-teal-400 text-teal-700'
                        : 'bg-gray-50 border-gray-200 text-gray-500',
                    )}
                  >
                    {isDone ? <Check size={11} /> : i + 1}
                  </span>
                  <span className="font-mono text-gray-600 shrink-0">{numeroComAno(p.numero_documento, p.ano_producao)}</span>
                  <span className="text-gray-500 truncate flex-1">{p.assunto_processo || '—'}</span>
                  {!isDone && idsDevolvidos.has(p.id) && (
                    <span className="shrink-0 inline-flex items-center gap-1 rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-800">
                      <Undo2 size={10} /> Devolvido
                    </span>
                  )}
                  {isDone && correcaoPorProcesso.has(p.id) && (
                    <span
                      className="shrink-0 inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-xs font-semibold text-sky-800"
                      title={`Você usou ${correcaoPorProcesso.get(p.id)!.codigoAvaliador}; a Coordenação corrigiu para ${correcaoPorProcesso.get(p.id)!.codigoAtual}.`}
                    >
                      <PencilLine size={10} /> Corrigido: {correcaoPorProcesso.get(p.id)!.codigoAvaliador} → {correcaoPorProcesso.get(p.id)!.codigoAtual}
                    </span>
                  )}
                  {isDone && <DecisaoBadge destino={decisao} className="shrink-0" />}
                </div>
              )
            })}
          </div>
        </div>
      )}

      {/* Mini-histórico */}
      {(avaliadosHoje ?? []).length > 0 && (
        <div className="border-t border-gray-100 pt-3 mt-2">
          <p className="text-xs font-medium text-gray-500 mb-2">Avaliados recentemente</p>
          <div className="space-y-1.5">
            {(avaliadosHoje ?? []).map(a => (
              <div key={a.id} className="flex items-center gap-3 text-xs">
                <span className="font-mono text-gray-500 w-24 shrink-0">{numeroComAno(a.processo?.numero_documento, a.processo?.ano_producao)}</span>
                <span className="w-32 shrink-0"><DecisaoBadge destino={a.decisao} /></span>
                <AvaliacaoStatusBadge status={a.status} className="shrink-0" />
                <span className="text-gray-500 ml-auto shrink-0">{format(new Date(a.created_at), 'HH:mm')}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Navegador da tabela TTD completa, para quando a busca por
          palavra não encontra nada (assunto do processo antigo, sem
          padrão, não bate com o texto oficial da tabela). */}
      {mostrarTabela && (
        <div className="fixed inset-0 z-50 flex items-stretch justify-end">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMostrarTabela(false)} />
          <div className="relative w-full sm:w-[480px] bg-white h-full shadow-2xl flex flex-col">
            <div className="flex items-center justify-between px-4 py-3 border-b border-gray-100 shrink-0">
              <div>
                <h3 className="font-semibold text-gray-900 text-sm">Tabela de Temporalidade (TTD) completa</h3>
                <p className="text-xs text-gray-500 mt-0.5">Navegue por classe e clique no código que mais se aplica.</p>
              </div>
              <button onClick={() => setMostrarTabela(false)} className="text-gray-400 hover:text-gray-700 shrink-0 ml-2">
                <X size={18} />
              </button>
            </div>
            <div className="px-4 py-2 border-b border-gray-100 shrink-0">
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                <input
                  className="input pl-8 text-sm"
                  placeholder="Filtrar por código, classe, série ou assunto…"
                  value={filtroTabela}
                  onChange={e => setFiltroTabela(e.target.value)}
                  autoFocus
                />
              </div>
            </div>
            <div className="flex-1 overflow-y-auto px-4 py-3">
              {carregandoTtdTodos ? (
                <p className="text-sm text-gray-500 py-6 text-center">Carregando tabela…</p>
              ) : gruposTabela.length === 0 ? (
                <p className="text-sm text-gray-500 py-6 text-center">Nenhum código encontrado para esse filtro.</p>
              ) : (
                gruposTabela.map(([classe, itens]) => (
                  <div key={classe} className="mb-4">
                    <p className="text-xs font-semibold text-gray-500 uppercase tracking-wide mb-1.5 sticky top-0 bg-white py-1">
                      {classe} <span className="font-normal normal-case text-gray-500">· {itens.length} código{itens.length === 1 ? '' : 's'}</span>
                    </p>
                    <div className="space-y-1">
                      {itens.map(ttd => (
                        <button
                          key={ttd.id}
                          type="button"
                          onClick={() => escolherTtd(ttd)}
                          className="w-full text-left px-2.5 py-2 rounded-lg hover:bg-gray-50 border border-transparent hover:border-gray-200 text-xs transition-colors"
                        >
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-mono font-semibold text-teal-600">{ttd.codigo}</span>
                            <span className="text-gray-700">{ttd.assunto}</span>
                          </div>
                          <div className="text-gray-500 mt-0.5 flex items-center gap-2 flex-wrap">
                            {ttd.serie && <span>Série: {ttd.serie}</span>}
                            <DecisaoBadge destino={ttd.destinacao_final} />
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Aviso de confirmação — some sozinho depois de alguns segundos */}
      {toast && (
        <div className="fixed left-1/2 bottom-6 -translate-x-1/2 z-50 max-w-[calc(100vw-2rem)]">
          <div className="flex items-center gap-2.5 bg-gray-900 text-white text-sm font-medium px-4 py-3 rounded-xl shadow-2xl">
            <span className="w-5 h-5 rounded-full bg-teal-500 flex items-center justify-center shrink-0">
              <Check size={12} />
            </span>
            <span>{toast}</span>
          </div>
        </div>
      )}
    </div>

    {modoAvaliador && (
      <aside className="hidden lg:block lg:sticky lg:top-0 lg:h-[calc(100vh-6rem)]">
        <PainelTtd
          busca={buscaPainel}
          onBusca={setBuscaPainel}
          onEscolher={atual ? escolherTtd : undefined}
          codigoEscolhido={selectedTtd?.codigo ?? null}
          subtitulo={atual ? undefined : 'Consulte a tabela. Ao avaliar um processo, é aqui que você escolhe o código.'}
        />
      </aside>
    )}

    {modoAvaliador && ttdAberta && (
      <div className="fixed inset-0 z-50 flex items-stretch justify-end lg:hidden">
        <div className="absolute inset-0 bg-black/40" onClick={() => setTtdAberta(false)} />
        <div className="relative h-full w-full bg-gray-50 p-2 shadow-2xl sm:w-[460px]">
          <PainelTtd
            busca={buscaPainel}
            onBusca={setBuscaPainel}
            onFechar={() => setTtdAberta(false)}
            onEscolher={atual ? escolherTtd : undefined}
            codigoEscolhido={selectedTtd?.codigo ?? null}
            subtitulo={atual ? undefined : 'Consulte a tabela. Ao avaliar um processo, é aqui que você escolhe o código.'}
          />
        </div>
      </div>
    )}
    </div>
  )
}
