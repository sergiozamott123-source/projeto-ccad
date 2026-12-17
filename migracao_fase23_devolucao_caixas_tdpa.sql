-- ============================================================
-- CCAD Platform — Migração Fase 23
-- Devolução das caixas ao Protocolo, com registro dos dois lados:
--   1) o AVALIADOR declara que entregou a caixa física ao Protocolo
--      (botão "Entreguei ao Protocolo");
--   2) o PROTOCOLO confirma que recebeu (botão "Confirmar recebimento").
-- Os dois atos formam o TDPA — Termo de Devolução de Processos
-- Avaliados (TDPA 01/2026, 02/2026...), com assinatura eletrônica dos
-- dois lados, no mesmo padrão da CEPA/CRPA (Fase 21).
--
-- Pedido do Sérgio (17/12/2026), a partir do caso da Caixa CX022: o
-- avaliador dizia que tinha entregue, o Protocolo não confirmava, e
-- não havia registro de nenhum dos dois lados.
--
-- NADA do que já existe muda: a trava da Fase 19, a conferência e a
-- distribuição para os poços continuam iguais. Este registro é só do
-- caminho físico da caixa.
--
-- Seguro para rodar mais de uma vez (idempotente).
-- ============================================================

-- ------------------------------------------------------------
-- 1) Tabela
-- ------------------------------------------------------------
create table if not exists devolucoes_caixas (
  id uuid primary key default uuid_generate_v4(),
  numero_sequencial int not null,
  ano int not null,
  requisicao_avaliacao_id uuid not null references requisicoes_avaliacao(id),
  caixa_id uuid not null references caixas(id),
  avaliador_id uuid not null references usuarios(id),
  qtd_processos int not null default 0,
  -- Lado do avaliador
  entregue_em timestamptz not null default now(),
  declaracao_entrega text not null,
  -- Lado do Protocolo (vazio até a confirmação)
  recebido_por uuid references usuarios(id),
  recebido_em timestamptz,
  declaracao_recebimento text,
  observacao_recebimento text,
  created_at timestamptz not null default now()
);

create unique index if not exists uq_devolucoes_requisicao on devolucoes_caixas(requisicao_avaliacao_id);
create unique index if not exists uq_devolucoes_numero on devolucoes_caixas(ano, numero_sequencial);
create index if not exists idx_devolucoes_pendentes on devolucoes_caixas(entregue_em) where recebido_em is null;
create index if not exists idx_devolucoes_avaliador on devolucoes_caixas(avaliador_id);

-- ------------------------------------------------------------
-- 2) Segurança (RLS)
-- Leitura: o próprio avaliador, a Coordenação e o Protocolo.
-- Gravação: NINGUÉM grava direto na tabela. Tudo passa pelas duas
-- funções abaixo, que conferem quem está clicando e não deixam
-- alterar data, nome ou número depois de registrado.
-- ------------------------------------------------------------
alter table devolucoes_caixas enable row level security;

drop policy if exists "devolucoes_select" on devolucoes_caixas;
create policy "devolucoes_select" on devolucoes_caixas for select to authenticated
  using (
    avaliador_id = auth.uid()
    or get_my_papel() in ('coordenador','coordenador_substituto')
    or exists (
      select 1 from usuarios
      where id = auth.uid()
        and (pode_criar_requisicoes = true or pode_confirmar_eliminacoes = true)
    )
  );

-- ------------------------------------------------------------
-- 3) Avaliador: "Entreguei ao Protocolo"
-- ------------------------------------------------------------
create or replace function registrar_entrega_devolucao(p_requisicao_id uuid)
returns devolucoes_caixas
language plpgsql security definer set search_path = public
as $$
declare
  v_req requisicoes_avaliacao%rowtype;
  v_caixa caixas%rowtype;
  v_total int;
  v_avaliados int;
  v_cepa text;
  v_rotulo text;
  v_ano int := extract(year from (now() at time zone 'America/Sao_Paulo'))::int;
  v_numero int;
  v_nova devolucoes_caixas%rowtype;
begin
  select * into v_req from requisicoes_avaliacao where id = p_requisicao_id;
  if not found then
    raise exception 'Requisição não encontrada.';
  end if;
  if v_req.avaliador_id <> auth.uid() then
    raise exception 'Só o(a) avaliador(a) da caixa pode registrar a entrega.';
  end if;
  if v_req.status not in ('pendente','concluida') then
    raise exception 'Esta requisição foi cancelada.';
  end if;
  if exists (select 1 from devolucoes_caixas where requisicao_avaliacao_id = p_requisicao_id) then
    raise exception 'A entrega desta caixa já foi registrada.';
  end if;

  select * into v_caixa from caixas where id = v_req.caixa_id;

  select count(*) into v_total from processos where caixa_id = v_req.caixa_id;
  select count(distinct a.processo_id) into v_avaliados
    from avaliacoes a join processos p on p.id = a.processo_id
   where p.caixa_id = v_req.caixa_id
     and a.status in ('confirmada','aguardando_confirmacao');
  if v_total = 0 or v_avaliados < v_total then
    raise exception 'Ainda há processos desta caixa sem avaliação (% de %).', v_avaliados, v_total;
  end if;

  select 'CEPA ' || lpad(numero_sequencial::text, 2, '0') || '/' || ano
    into v_cepa
    from cepas where requisicao_avaliacao_id = p_requisicao_id
   limit 1;

  v_rotulo := case
    when coalesce(trim(v_caixa.numero_fisico), '') <> '' then v_caixa.numero_fisico || ' (' || v_caixa.numero || ')'
    else v_caixa.numero
  end;

  -- Numeração anual sem buracos nem repetição, mesmo com dois cliques ao
  -- mesmo tempo: a trava vale só até o fim desta transação.
  perform pg_advisory_xact_lock(hashtext('tdpa_numeracao'));
  select coalesce(max(numero_sequencial), 0) + 1 into v_numero
    from devolucoes_caixas where ano = v_ano;

  insert into devolucoes_caixas (
    numero_sequencial, ano, requisicao_avaliacao_id, caixa_id, avaliador_id,
    qtd_processos, entregue_em, declaracao_entrega
  ) values (
    v_numero, v_ano, v_req.id, v_req.caixa_id, v_req.avaliador_id,
    v_total, now(),
    'Declaro, para os devidos fins, que entreguei ao Protocolo a Caixa ' || v_rotulo
      || ', contendo ' || v_total || ' processo(s) avaliado(s)'
      || coalesce(', recebida para avaliação em atendimento à ' || v_cepa, '')
      || '.'
  )
  returning * into v_nova;

  return v_nova;
end;
$$;

grant execute on function registrar_entrega_devolucao(uuid) to authenticated;

-- ------------------------------------------------------------
-- 4) Protocolo: "Confirmar recebimento"
-- p_observacao é opcional (ex.: "faltou o processo 1234/2010").
-- ------------------------------------------------------------
create or replace function confirmar_recebimento_devolucao(p_devolucao_id uuid, p_observacao text default null)
returns devolucoes_caixas
language plpgsql security definer set search_path = public
as $$
declare
  v_dev devolucoes_caixas%rowtype;
  v_caixa caixas%rowtype;
  v_avaliador text;
  v_rotulo text;
  v_obs text := nullif(trim(coalesce(p_observacao, '')), '');
begin
  if not (
    get_my_papel() in ('coordenador','coordenador_substituto')
    or exists (
      select 1 from usuarios
      where id = auth.uid()
        and (pode_criar_requisicoes = true or pode_confirmar_eliminacoes = true)
    )
  ) then
    raise exception 'Só o Protocolo ou a Coordenação podem confirmar o recebimento.';
  end if;

  select * into v_dev from devolucoes_caixas where id = p_devolucao_id for update;
  if not found then
    raise exception 'Devolução não encontrada.';
  end if;
  if v_dev.recebido_em is not null then
    raise exception 'O recebimento desta caixa já foi confirmado.';
  end if;

  select * into v_caixa from caixas where id = v_dev.caixa_id;
  select nome into v_avaliador from usuarios where id = v_dev.avaliador_id;
  v_rotulo := case
    when coalesce(trim(v_caixa.numero_fisico), '') <> '' then v_caixa.numero_fisico || ' (' || v_caixa.numero || ')'
    else v_caixa.numero
  end;

  update devolucoes_caixas
     set recebido_por = auth.uid(),
         recebido_em = now(),
         observacao_recebimento = v_obs,
         declaracao_recebimento =
           'Declaro, para os devidos fins, que recebi do(a) avaliador(a) ' || coalesce(v_avaliador, '—')
           || ' a Caixa ' || v_rotulo || ', contendo ' || v_dev.qtd_processos || ' processo(s) avaliado(s), '
           || 'em devolução registrada no TDPA ' || lpad(v_dev.numero_sequencial::text, 2, '0') || '/' || v_dev.ano
           || case when v_obs is null then ', sem ressalvas.' else ', com a seguinte ressalva: ' || v_obs || '.' end
   where id = p_devolucao_id
  returning * into v_dev;

  return v_dev;
end;
$$;

grant execute on function confirmar_recebimento_devolucao(uuid, text) to authenticated;
