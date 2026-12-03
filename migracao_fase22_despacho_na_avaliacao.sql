-- ============================================================
-- CCAD Platform — Migração Fase 22
-- Data do último despacho passa a ser informada pelo AVALIADOR,
-- com o processo físico na mão, no momento da avaliação
-- (decisão de Sérgio em 03/12/2026).
--
-- Regras combinadas:
--   * Vale para TODOS os processos avaliados (Eliminação e Guarda
--     Permanente).
--   * O avaliador escolhe uma de três situações:
--       'data'     -> informa a data do último despacho;
--       'sem_data' -> "Não há a informação de data de última
--                     movimentação no processo" (com explicação);
--       'outros'   -> data ilegível, folhas faltando etc. (com
--                     explicação).
--   * Data incompleta (só mês/ano ou só o ano) é aceita: o sistema
--     guarda o ÚLTIMO dia do período, que é o mais conservador
--     (nunca antecipa a eliminação), e registra a precisão.
--   * Sem data ('sem_data' ou 'outros'): a eliminação fica
--     "pendente de data" até a Coordenação decidir.
--
-- Esta migração só ACRESCENTA colunas e regras de conferência.
-- Não altera nem apaga nenhum dado existente. Os processos antigos
-- ficam com as colunas novas em branco (= ainda não conferido pelo
-- avaliador).
-- ============================================================

-- ------------------------------------------------------------
-- 1) Na AVALIAÇÃO: o que o avaliador respondeu (histórico fiel,
--    mesmo que depois o processo seja reavaliado).
-- ------------------------------------------------------------
alter table avaliacoes add column if not exists despacho_situacao text;
alter table avaliacoes add column if not exists despacho_data date;
alter table avaliacoes add column if not exists despacho_precisao text;
alter table avaliacoes add column if not exists despacho_justificativa text;

alter table avaliacoes drop constraint if exists chk_avaliacoes_despacho;
alter table avaliacoes add constraint chk_avaliacoes_despacho check (
  despacho_situacao is null
  or (despacho_situacao = 'data'
      and despacho_data is not null
      and despacho_precisao in ('dia', 'mes', 'ano'))
  or (despacho_situacao in ('sem_data', 'outros')
      and despacho_data is null
      and length(trim(coalesce(despacho_justificativa, ''))) >= 15)
);

comment on column avaliacoes.despacho_situacao is
  'O que o avaliador informou sobre o último despacho: data | sem_data | outros. Nulo = avaliação anterior à Fase 22.';
comment on column avaliacoes.despacho_data is
  'Data do último despacho informada pelo avaliador. Com precisão mes/ano, é o último dia do período.';
comment on column avaliacoes.despacho_precisao is
  'dia | mes | ano: o quanto da data constava no processo físico.';
comment on column avaliacoes.despacho_justificativa is
  'Explicação obrigatória (mín. 15 caracteres) quando não há data (sem_data/outros); opcional quando há.';

-- ------------------------------------------------------------
-- 2) No PROCESSO: a situação atual, para telas e relatórios.
--    data_ultima_movimentacao e sem_data_ultima_movimentacao já
--    existem (Fase 11) e continuam sendo usadas.
-- ------------------------------------------------------------
alter table processos add column if not exists despacho_situacao text;
alter table processos add column if not exists despacho_precisao text;
alter table processos add column if not exists despacho_justificativa text;
alter table processos add column if not exists despacho_conferido_por uuid references usuarios(id);
alter table processos add column if not exists despacho_conferido_em timestamptz;

alter table processos drop constraint if exists chk_processos_despacho_situacao;
alter table processos add constraint chk_processos_despacho_situacao check (
  (despacho_situacao is null or despacho_situacao in ('data', 'sem_data', 'outros'))
  and (despacho_precisao is null or despacho_precisao in ('dia', 'mes', 'ano'))
);

comment on column processos.despacho_situacao is
  'Situação do último despacho conferida pelo avaliador: data | sem_data | outros. Nulo = ainda não conferido pelo avaliador (dado do Protocolo/planilha ou legado).';
comment on column processos.despacho_conferido_por is
  'Avaliador que conferiu a data do último despacho no processo físico.';

-- Para os relatórios de "eliminação pendente de data".
create index if not exists idx_processos_despacho_situacao on processos(despacho_situacao);

-- ------------------------------------------------------------
-- Conferência (somente leitura) — rode depois, se quiser ver:
-- select column_name from information_schema.columns
--  where table_name in ('avaliacoes','processos') and column_name like 'despacho%';
-- ------------------------------------------------------------
