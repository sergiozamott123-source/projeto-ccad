export type Papel = 'coordenador' | 'coordenador_substituto' | 'responsavel_pilar' | 'membro' | 'apoio_tecnico'
export type StatusUsuario = 'ativo' | 'convite_pendente'
export type Relevancia = 'alta' | 'media' | 'baixa'
export type StatusDemanda = 'pendente' | 'em_andamento' | 'concluida'
export type StatusRelatorio = 'rascunho' | 'enviado' | 'atrasado'
export type StatusTTD = 'vigente' | 'proposta' | 'descontinuado'
export type ImpactoRisco = 'alto' | 'medio' | 'baixo'
export type ProbabilidadeRisco = 'alta' | 'media' | 'baixa'
export type StatusProposta = 'em_analise' | 'aprovada' | 'rejeitada'
export type TipoReuniaoAta = 'mensal_consolidada' | 'quinzenal_frente' | 'checkpoint_trimestral'
export type StatusConsultoriaMemorial = 'a_contratar' | 'contratado' | 'concluido'
export type StatusLicitacaoDigitalizacao =
  | 'a_iniciar' | 'tr_em_validacao' | 'licitacao_aberta' | 'contratado' | 'em_execucao'
export type TipoMuralEvento =
  | 'atividade_concluida' | 'ata_registrada' | 'indicador_lancado' | 'demanda_concluida' | 'fase_concluida' | 'caixa_arquivada'

export interface Usuario {
  id: string
  nome: string
  email: string
  papel: Papel
  pilar_id: string | null
  status: StatusUsuario
  acesso_protocolo_geral: boolean
  pode_avaliar_processos: boolean
  pode_criar_requisicoes: boolean
  acesso_busca_emprestimos: boolean
  pode_confirmar_eliminacoes: boolean
  /** Menu enxuto por pessoa (ex.: 'distribuicao'). Vazio = menu completo, como sempre. Ver MENU_POR_PERFIL em AppLayout.tsx. */
  menu_perfil?: string | null
}

export interface Pilar {
  id: string
  nome: string
  prazo_meses: number
  responsavel_id: string | null
  nome_normalizado: string | null
  responsavel?: Usuario
}

export interface Fase {
  id: string
  pilar_id: string
  nome: string
  ordem: number
  percentual_conclusao: number
}

export interface Demanda {
  id: string
  titulo: string
  descricao: string
  pilar_id: string | null
  responsavel_pilar_id: string
  criado_por: string
  prazo: string
  relevancia: Relevancia
  status: StatusDemanda
  created_at: string
  concluida_em: string | null
  pilar?: Pilar
  responsavel_pilar?: Usuario
  membros?: Usuario[]
}

export interface IndicadorMensal {
  id: string
  pilar_id: string
  usuario_id: string
  mes_referencia: string
  caixas_organizadas: number
  paginas_digitalizadas: number
  documentos_indexados: number
  certificacoes_digitais: number
  evidencia_url: string | null
  created_at: string
}

export interface RelatorioMensal {
  id: string
  usuario_id: string
  pilar_id: string
  mes_referencia: string
  atividades_realizadas: string
  dificuldades: string
  horas_dedicadas: number
  evidencias_urls: string[]
  status: StatusRelatorio
  enviado_em: string | null
  demandas_relacionadas: string[]
  processos_avaliados_qtd: number
  processos_avaliados_numeros: string[]
  requisicoes_emitidas_qtd: number
  requisicoes_emitidas_caixas: string[]
  usuario?: Usuario
  pilar?: Pilar
}

export interface Risco {
  id: string
  pilar_id: string
  titulo: string
  descricao: string
  impacto: ImpactoRisco
  probabilidade: ProbabilidadeRisco
  mitigacao: string
  status: string
  pilar?: Pilar
}

export interface TtdCodigo {
  id: string
  codigo: string
  classe: string
  serie: string
  assunto: string
  especie: string
  fase_corrente: string
  fase_intermediaria: string
  destinacao_final: string
  legislacao: string
  observacao: string
  status: StatusTTD
  versao: number
  vigente_desde: string | null
}

export type StatusCaixa =
  | 'catalogada' | 'em_avaliacao' | 'aguardando_conferencia' | 'arquivada'
  // 'em_construcao' e 'distribuida' são da feature de Caixas finais por
  // setor (ver claude/plano-caixas-finais-poco-setor.md e
  // migracao_pocos_arquivamento_final.sql).
  | 'em_construcao' | 'distribuida'

export type TipoCaixa = 'entrada' | 'final'
export type DestinacaoPoco = 'eliminacao' | 'guarda_permanente'

export interface Caixa {
  id: string
  numero: string | null
  // Número físico da caixa (o escrito na etiqueta dela e usado no
  // controle do Protocolo, ex.: "280") — distinto de `numero`, que é o
  // código interno gerado pelo sistema (ex.: "CX003"). Adicionado na
  // Fase 20; fica `null` para caixas sem planilha de origem.
  // Ver migracao_fase20_numero_fisico_caixa.sql.
  numero_fisico?: string | null
  setor: string
  status: StatusCaixa
  quantidade_declarada: number | null
  conferido_por: string | null
  conferido_em: string | null
  conferidor?: Usuario
  // Caixas finais por setor (ver plano-caixas-finais-poco-setor.md):
  // `tipo` distingue uma caixa de entrada (CX001, CX002... como sempre
  // existiu) de um "poço" de arquivamento final (acumula processos de
  // várias caixas de entrada, do mesmo setor+destinação, até juntar
  // volume suficiente). `destinacao` só é preenchida nas caixas tipo
  // 'final'. Ambos os campos são novos e, para qualquer caixa criada
  // antes dessa feature, `tipo` já vem 'entrada' automaticamente.
  tipo: TipoCaixa
  destinacao: DestinacaoPoco | null
}

export type Interessado = 'CDTIV' | 'PMV'

export type StatusEmprestimoProcesso = 'arquivado' | 'emprestado'

export interface Processo {
  id: string
  caixa_id: string
  ttd_codigo_id: string | null
  numero_documento: string
  interessado: string
  assunto_processo: string
  setor_origem: string | null
  ano_producao: number
  ano_producao_complemento: string | null
  observacao_intake: string | null
  data_ultima_movimentacao: string | null
  sem_data_ultima_movimentacao: boolean
  // Fase 22 — conferência do último despacho pelo avaliador. Nulo =
  // ainda não conferido (dado do Protocolo/planilha ou legado).
  despacho_situacao: 'data' | 'sem_data' | 'outros' | null
  despacho_precisao: 'dia' | 'mes' | 'ano' | null
  despacho_justificativa: string | null
  despacho_conferido_por: string | null
  despacho_conferido_em: string | null
  requer_revisao_manual: boolean
  potencial_expositivo: boolean
  status_emprestimo: StatusEmprestimoProcesso
  created_at: string
  // Caixa final (poço) para onde este processo foi distribuído, quando já
  // processado — distinta de `caixa_id`, que continua sendo sempre a
  // caixa de ENTRADA (de onde o processo veio, nunca muda). Fica em
  // branco até a distribuição automática acontecer (ver
  // migracao_pocos_arquivamento_final.sql).
  caixa_final_id: string | null
  caixa?: Caixa
  caixa_final?: Caixa
  ttd?: TtdCodigo
  avaliacoes?: Avaliacao[]
  emprestimos?: Emprestimo[]
}

export type StatusAvaliacao = 'aguardando_confirmacao' | 'confirmada' | 'devolvida'

export interface Avaliacao {
  id: string
  processo_id: string
  avaliado_por: string
  decisao: string
  ata_referencia: string | null
  status: StatusAvaliacao
  motivo_devolucao: string | null
  confirmado_por: string | null
  confirmado_em: string | null
  pilar_id: string | null
  codigo_original_id: string | null
  // Fase 22 — o que o avaliador informou sobre o último despacho.
  despacho_situacao: 'data' | 'sem_data' | 'outros' | null
  despacho_data: string | null
  despacho_precisao: 'dia' | 'mes' | 'ano' | null
  despacho_justificativa: string | null
  created_at: string
  processo?: Processo
  avaliador?: Usuario
  confirmador?: Usuario
}

export type StatusRequisicaoAvaliacao = 'pendente' | 'concluida' | 'cancelada'

export interface RequisicaoAvaliacao {
  id: string
  caixa_id: string
  avaliador_id: string
  criado_por: string
  status: StatusRequisicaoAvaliacao
  data_entrega: string
  created_at: string
  concluida_em: string | null
  caixa?: Caixa
  avaliador?: Usuario
  criador?: Usuario
}

// CEPA/CRPA (Fase 21) — ver migracao_fase21_cepa_crpa.sql.
// numero_sequencial e ano são preenchidos sozinhos pelo banco (gatilho
// no INSERT) — a tela nunca informa esses dois campos.
export interface Cepa {
  id: string
  numero_sequencial: number
  ano: number
  requisicao_avaliacao_id: string
  caixa_id: string
  avaliador_id: string
  gerado_por: string
  gerado_em: string
  declaracao: string
  created_at: string
  caixa?: Caixa
  avaliador?: Usuario
  gerador?: Usuario
  crpa?: Crpa | null
}

// TDPA — Termo de Devolução de Processos Avaliados (Fase 23). Uma linha por
// requisição: o avaliador registra a entrega (registrar_entrega_devolucao) e o
// Protocolo confirma o recebimento (confirmar_recebimento_devolucao). Ninguém
// grava direto na tabela. Ver migracao_fase23_devolucao_caixas_tdpa.sql.
export interface DevolucaoCaixa {
  id: string
  numero_sequencial: number
  ano: number
  requisicao_avaliacao_id: string
  caixa_id: string
  avaliador_id: string
  qtd_processos: number
  entregue_em: string
  declaracao_entrega: string
  recebido_por: string | null
  recebido_em: string | null
  declaracao_recebimento: string | null
  observacao_recebimento: string | null
  created_at: string
}

export interface Crpa {
  id: string
  numero_sequencial: number
  ano: number
  cepa_id: string
  avaliador_id: string
  confirmado_em: string
  declaracao: string
  created_at: string
  cepa?: Cepa
  avaliador?: Usuario
}

export interface Emprestimo {
  id: string
  processo_id: string
  solicitante_nome: string
  solicitante_matricula: string
  protocolista_id: string
  desarquivado_em: string
  prazo_previsto: string
  devolvido_em: string | null
  recebido_por_id: string | null
  declaracao_retirada_url: string | null
  declaracao_devolucao_url: string | null
  created_at: string
  processo?: Processo
  protocolista?: Usuario
  recebido_por?: Usuario
  prorrogacoes?: EmprestimoProrrogacao[]
}

export interface EmprestimoProrrogacao {
  id: string
  emprestimo_id: string
  prazo_anterior: string
  prazo_novo: string
  motivo: string | null
  autorizado_por_id: string
  created_at: string
  autorizado_por?: Usuario
}

export interface PropostaRevisaoTtd {
  id: string
  ttd_codigo_id: string | null
  proposto_por: string
  justificativa: string
  status: StatusProposta
  usuario?: Usuario
  ttd?: TtdCodigo
}

export interface ReuniaoAta {
  id: string
  tipo: TipoReuniaoAta
  pilar_id: string | null
  data_reuniao: string
  resumo: string | null
  encaminhado_nrh: boolean
  criado_por: string | null
  created_at: string
  pilar?: Pilar
}

export interface DepartamentoMapeado {
  id: string
  nome: string
  mapeado: boolean
  mapeado_por: string | null
  data_mapeamento: string | null
  mapeado_por_usuario?: Usuario
}

export interface ProtocoloBoasPraticas {
  id: string
  versao: number
  conteudo: string
  atualizado_por: string | null
  atualizado_em: string
  atualizado_por_usuario?: Usuario
}

export interface BenchmarkingRegistro {
  id: string
  instituicao: string
  data_visita: string | null
  notas: string | null
  registrado_por: string | null
  created_at: string
}

export interface ConsultoriaMemorial {
  id: string
  especialista: string | null
  area: string
  status: StatusConsultoriaMemorial
  data_contratacao: string | null
}

export interface ProjetoMemorial {
  id: string
  conceito_layout: string | null
  orcamento_estimado: number | null
  atualizado_por: string | null
  atualizado_em: string
}

export interface LicitacaoDigitalizacao {
  id: string
  status: StatusLicitacaoDigitalizacao
  tr_validado: boolean
  dotacao_confirmada: boolean
  empresa_contratada: string | null
  data_assinatura: string | null
  data_inicio_execucao: string | null
  atualizado_por: string | null
  atualizado_em: string
}

export interface AtividadeFase {
  id: string
  fase_id: string
  titulo: string
  concluida: boolean
  concluida_por: string | null
  concluida_em: string | null
  criado_por: string | null
  created_at: string
  concluida_por_usuario?: Usuario
}

export interface MuralEvento {
  id: string
  tipo: TipoMuralEvento
  pilar_id: string | null
  usuario_id: string | null
  descricao: string
  ocorrido_em: string
  pilar?: Pilar
  usuario?: Usuario
}

export interface DigitalizacaoMetaAnual {
  id: string
  ano_execucao: number
  caixas_meta: number
  paginas_meta: number
  documentos_meta: number
  certificacoes_meta: number
  investimento_meta: number
  investimento_realizado: number | null
  atualizado_por: string | null
  atualizado_em: string
}

export interface RelatorioSalvo {
  id: string
  nome: string
  filtros: Record<string, any>
  colunas: string[]
  criado_por: string | null
  created_at: string
}

export interface SetorCdtiv {
  id: string
  sigla: string
  ativo: boolean
  criado_em: string
}

// Volume mínimo configurável para fechar um poço de arquivamento final
// (ver claude/plano-caixas-finais-poco-setor.md). Tabela "singleton" — só
// existe a linha com id = true.
export interface ConfigArquivamentoFinal {
  id: boolean
  quantidade_minima_eliminacao: number
  quantidade_minima_guarda_permanente: number
  atualizado_por: string | null
  atualizado_em: string
}

// Supabase DB type wrapper (for createClient generic)
export interface Database {
  public: {
    Tables: {
      usuarios: { Row: Usuario; Insert: Partial<Usuario>; Update: Partial<Usuario> }
      pilares: { Row: Pilar; Insert: Partial<Pilar>; Update: Partial<Pilar> }
      fases: { Row: Fase; Insert: Partial<Fase>; Update: Partial<Fase> }
      demandas: { Row: Demanda; Insert: Partial<Demanda>; Update: Partial<Demanda> }
      indicadores_mensais: { Row: IndicadorMensal; Insert: Partial<IndicadorMensal>; Update: Partial<IndicadorMensal> }
      relatorios_mensais: { Row: RelatorioMensal; Insert: Partial<RelatorioMensal>; Update: Partial<RelatorioMensal> }
      riscos: { Row: Risco; Insert: Partial<Risco>; Update: Partial<Risco> }
      ttd_codigos: { Row: TtdCodigo; Insert: Partial<TtdCodigo>; Update: Partial<TtdCodigo> }
      caixas: { Row: Caixa; Insert: Partial<Caixa>; Update: Partial<Caixa> }
      processos: { Row: Processo; Insert: Partial<Processo>; Update: Partial<Processo> }
      avaliacoes: { Row: Avaliacao; Insert: Partial<Avaliacao>; Update: Partial<Avaliacao> }
      emprestimos: { Row: Emprestimo; Insert: Partial<Emprestimo>; Update: Partial<Emprestimo> }
      emprestimo_prorrogacoes: { Row: EmprestimoProrrogacao; Insert: Partial<EmprestimoProrrogacao>; Update: Partial<EmprestimoProrrogacao> }
      requisicoes_avaliacao: { Row: RequisicaoAvaliacao; Insert: Partial<RequisicaoAvaliacao>; Update: Partial<RequisicaoAvaliacao> }
      cepas: { Row: Cepa; Insert: Partial<Cepa>; Update: Partial<Cepa> }
      crpas: { Row: Crpa; Insert: Partial<Crpa>; Update: Partial<Crpa> }
      devolucoes_caixas: { Row: DevolucaoCaixa; Insert: Partial<DevolucaoCaixa>; Update: Partial<DevolucaoCaixa> }
      propostas_revisao_ttd: { Row: PropostaRevisaoTtd; Insert: Partial<PropostaRevisaoTtd>; Update: Partial<PropostaRevisaoTtd> }
      reunioes_atas: { Row: ReuniaoAta; Insert: Partial<ReuniaoAta>; Update: Partial<ReuniaoAta> }
      departamentos_mapeados: { Row: DepartamentoMapeado; Insert: Partial<DepartamentoMapeado>; Update: Partial<DepartamentoMapeado> }
      protocolo_boas_praticas: { Row: ProtocoloBoasPraticas; Insert: Partial<ProtocoloBoasPraticas>; Update: Partial<ProtocoloBoasPraticas> }
      benchmarking_registros: { Row: BenchmarkingRegistro; Insert: Partial<BenchmarkingRegistro>; Update: Partial<BenchmarkingRegistro> }
      consultoria_memorial: { Row: ConsultoriaMemorial; Insert: Partial<ConsultoriaMemorial>; Update: Partial<ConsultoriaMemorial> }
      projeto_memorial: { Row: ProjetoMemorial; Insert: Partial<ProjetoMemorial>; Update: Partial<ProjetoMemorial> }
      licitacao_digitalizacao: { Row: LicitacaoDigitalizacao; Insert: Partial<LicitacaoDigitalizacao>; Update: Partial<LicitacaoDigitalizacao> }
      digitalizacao_metas_anuais: { Row: DigitalizacaoMetaAnual; Insert: Partial<DigitalizacaoMetaAnual>; Update: Partial<DigitalizacaoMetaAnual> }
      atividades_fase: { Row: AtividadeFase; Insert: Partial<AtividadeFase>; Update: Partial<AtividadeFase> }
      mural_eventos: { Row: MuralEvento; Insert: Partial<MuralEvento>; Update: Partial<MuralEvento> }
      relatorios_salvos: { Row: RelatorioSalvo; Insert: Partial<RelatorioSalvo>; Update: Partial<RelatorioSalvo> }
      setores_cdtiv: { Row: SetorCdtiv; Insert: Partial<SetorCdtiv>; Update: Partial<SetorCdtiv> }
      config_arquivamento_final: { Row: ConfigArquivamentoFinal; Insert: Partial<ConfigArquivamentoFinal>; Update: Partial<ConfigArquivamentoFinal> }
    }
    Views: Record<string, never>
    Functions: Record<string, never>
    Enums: Record<string, never>
  }
}
