-- =====================================================================
--  CENTRAL DE MANUTENÇÃO — Manutenção AT: bancos reguladores
--  Rode depois do 6_central.sql e do 7_reclamacoes.sql (usa a tabela município → base).
--  Pode rodar de novo sem problema: não apaga bancos, ações nem etapas já ajustadas.
--
--  Três frentes: Comissionar, Blindar e Repor (furto). Cada frente tem as suas etapas, e cada
--  etapa vira uma ação do banco, com responsável e prazo. O banco fica na primeira etapa ainda
--  não feita; quando todas estão feitas, ele está concluído.
-- =====================================================================

-- ---------------------------------------------------------------
-- 1. tabelas
-- ---------------------------------------------------------------
create table if not exists at_frentes (
  id    text primary key check (id ~ '^[a-z_]+$'),
  nome  text not null,
  ordem int  not null default 10
);
insert into at_frentes (id, nome, ordem) values
 ('comissionar', 'Comissionar', 10), ('blindar', 'Blindar', 20), ('repor', 'Repor (furto)', 30)
on conflict (id) do nothing;

create table if not exists at_etapas (
  id          bigint generated always as identity primary key,
  frente      text not null references at_frentes(id),
  nome        text not null check (length(trim(nome)) between 1 and 60),
  ordem       int  not null,
  responsavel text,          -- quem assume a etapa por padrão
  dias        int check (dias between 1 and 365),  -- prazo automático, contado de quando o banco entra na etapa
  ativa       boolean not null default true
);

create table if not exists at_reguladores (
  id           bigint generated always as identity primary key,
  frente       text not null references at_frentes(id),
  plaqueta     text not null check (length(trim(plaqueta)) between 1 and 30),
  alimentador  text,
  cidade       text,
  base         text,
  servico      text,
  si           text,          -- número da SI
  si_status    text,
  si_inicio    timestamp,     -- hora local, como está na SI
  si_fim       timestamp,
  equipe       text,          -- responsáveis pela SI
  impedimento  text,          -- preenchido = o banco está travado
  obs          text,
  etapa_id     bigint references at_etapas(id),   -- etapa atual (null = concluído)
  etapa_desde  date,
  concluido_em date,
  arquivado    boolean not null default false,
  hist         jsonb not null default '[]',
  criado_em    timestamptz not null default now(),
  criado_por   text,
  atualizado_em timestamptz not null default now()
);
-- o mesmo banco pode estar em duas frentes, mas não duas vezes em aberto na mesma
create unique index if not exists at_reguladores_uk on at_reguladores (plaqueta, frente) where concluido_em is null and not arquivado;

create table if not exists at_acoes (
  id           bigint generated always as identity primary key,
  regulador_id bigint not null references at_reguladores(id) on delete cascade,
  etapa_id     bigint references at_etapas(id),   -- null = ação avulsa
  titulo       text,
  responsavel  text,
  prazo        date,
  feito        boolean not null default false,
  feito_em     date,
  feito_por    text,
  obs          text,
  criado_em    timestamptz not null default now(),
  check (etapa_id is not null or length(trim(coalesce(titulo, ''))) > 0)
);
create unique index if not exists at_acoes_etapa_uk on at_acoes (regulador_id, etapa_id) where etapa_id is not null;
create index if not exists at_acoes_reg_ix on at_acoes (regulador_id);

-- etapas iniciais (só entram se a frente ainda não tiver nenhuma; ajuste na tela "Etapas e responsáveis")
insert into at_etapas (frente, nome, ordem)
select x.frente, x.nome, x.ordem from (values
  ('comissionar', 'Instalar células em campo', 1), ('comissionar', 'Cadastrar no G2M', 2), ('comissionar', 'Cadastrar no OPER', 3),
  ('comissionar', 'Programar SI', 4), ('comissionar', 'Automatizar e comissionar', 5),
  ('blindar', 'Vistoriar em campo', 1), ('blindar', 'Separar material', 2), ('blindar', 'Programar SI', 3), ('blindar', 'Blindar', 4),
  ('repor', 'Registrar o furto', 1), ('repor', 'Separar material', 2), ('repor', 'Instalar células em campo', 3), ('repor', 'Cadastrar no G2M', 4),
  ('repor', 'Cadastrar no OPER', 5), ('repor', 'Programar SI', 6), ('repor', 'Automatizar e comissionar', 7)
) as x(frente, nome, ordem)
where not exists (select 1 from at_etapas e where e.frente = x.frente);

alter table at_frentes     enable row level security;
alter table at_etapas      enable row level security;
alter table at_reguladores enable row level security;
alter table at_acoes       enable row level security;
drop policy if exists ver on at_frentes;
create policy ver on at_frentes for select to authenticated using (central_nivel('reguladores') is not null);
drop policy if exists ver on at_etapas;
create policy ver on at_etapas for select to authenticated using (central_nivel('reguladores') is not null);
-- banco sem base definida só aparece para quem tem todas as bases
drop policy if exists ver on at_reguladores;
create policy ver on at_reguladores for select to authenticated using (central_pode_ver('reguladores', coalesce(base, '?')));
drop policy if exists ver on at_acoes;
create policy ver on at_acoes for select to authenticated
  using (exists (select 1 from at_reguladores r where r.id = at_acoes.regulador_id and central_pode_ver('reguladores', coalesce(r.base, '?'))));

-- seção e card na tela inicial
insert into central_sistemas (id, nome, descricao, secao, icone, url, tipo, acesso, cor, ordem, ativo)
values ('reguladores', 'Bancos reguladores', 'Avanço de cada banco: comissionar, blindar e repor furtados, com responsável e prazo por etapa',
        'Manutenção AT', 'circuit-changeover', '#/at', 'interno', 'restrito', '#B8862E', 100, true)
on conflict (id) do nothing;
do $$
begin
  if to_regclass('public.central_secoes') is not null then
    insert into central_secoes (nome, ordem, icone)
    select 'Manutenção AT', coalesce(max(ordem), 0) + 10, 'building-broadcast-tower' from central_secoes
    on conflict (nome) do nothing;
  end if;
end $$;

-- ---------------------------------------------------------------
-- 2. apoio (uso interno das funções abaixo)
-- ---------------------------------------------------------------
create or replace function at_hoje() returns date
language sql stable as $$ select (now() at time zone 'America/Sao_Paulo')::date $$;

create or replace function at_txt(t text, n int) returns text
language sql immutable as $$ select nullif(left(trim(regexp_replace(coalesce(t, ''), '\s+', ' ', 'g')), n), '') $$;

-- "Valença" também acha "Valença do Piauí"
create or replace function at_base_da_cidade(p_cidade text) returns text
language sql stable security definer set search_path = public as $$
  select base from municipio_base
   where chave in (central_norm(p_cidade), central_norm(p_cidade) || ' DO PIAUI')
   order by length(chave) limit 1
$$;

create or replace function at_log(p_id bigint, p_txt text) returns void
language sql security definer set search_path = public as $$
  update at_reguladores
     set hist = hist || jsonb_build_array(jsonb_build_object('em', now(), 'por', central_email(), 'txt', p_txt)), atualizado_em = now()
   where id = p_id
$$;

create or replace function at_checar(p_id bigint) returns void
language plpgsql stable security definer set search_path = public as $$
declare v_base text;
begin
  select coalesce(base, '?') into v_base from at_reguladores where id = p_id and not arquivado;
  if not found then raise exception 'Banco regulador não encontrado.'; end if;
  if not central_pode_editar('reguladores', v_base) then raise exception 'Você não pode alterar bancos dessa base.'; end if;
end $$;

-- cria as ações das etapas que o banco ainda não tem
create or replace function at_criar_acoes(p_id bigint) returns void
language sql security definer set search_path = public as $$
  insert into at_acoes (regulador_id, etapa_id, responsavel)
  select r.id, e.id, e.responsavel from at_reguladores r join at_etapas e on e.frente = r.frente and e.ativa
   where r.id = p_id
  on conflict do nothing
$$;

-- etapa atual = primeira etapa ativa ainda não feita
create or replace function at_recalcular(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v_et bigint; v_dias int; r at_reguladores;
begin
  select * into r from at_reguladores where id = p_id for update;
  select e.id, e.dias into v_et, v_dias from at_acoes a join at_etapas e on e.id = a.etapa_id and e.ativa
   where a.regulador_id = p_id and not a.feito order by e.ordem, e.id limit 1;
  if v_et is null then
    if r.concluido_em is null then
      update at_reguladores set etapa_id = null, etapa_desde = at_hoje(), concluido_em = at_hoje(), impedimento = null, atualizado_em = now() where id = p_id;
      perform at_log(p_id, 'Banco concluído');
    end if;
  elsif r.etapa_id is distinct from v_et or r.concluido_em is not null then
    update at_reguladores set etapa_id = v_et, etapa_desde = at_hoje(), concluido_em = null, atualizado_em = now() where id = p_id;
    if v_dias is not null then
      update at_acoes set prazo = at_hoje() + v_dias where regulador_id = p_id and etapa_id = v_et and prazo is null;
    end if;
  end if;
end $$;

-- deixa o banco na etapa pedida: as anteriores ficam feitas, ela e as seguintes em aberto (null = tudo feito)
create or replace function at_posicionar(p_id bigint, p_etapa bigint, p_data date) returns void
language plpgsql security definer set search_path = public as $$
declare v_ordem int;
begin
  if p_etapa is null then v_ordem := 2147483647;
  else
    select e.ordem into v_ordem from at_etapas e join at_reguladores r on r.frente = e.frente
     where e.id = p_etapa and e.ativa and r.id = p_id;
    if not found then raise exception 'Essa etapa não é da frente do banco.'; end if;
  end if;
  update at_acoes a set feito = true, feito_em = p_data, feito_por = central_email()
    from at_etapas e where e.id = a.etapa_id and a.regulador_id = p_id and e.ativa and e.ordem < v_ordem and not a.feito;
  update at_acoes a set feito = false, feito_em = null, feito_por = null
    from at_etapas e where e.id = a.etapa_id and a.regulador_id = p_id and e.ativa and e.ordem >= v_ordem and a.feito;
  perform at_recalcular(p_id);
end $$;

-- ---------------------------------------------------------------
-- 3. leitura
-- ---------------------------------------------------------------
create or replace function at_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select case when central_nivel('reguladores') is null then null else jsonb_build_object(
    'nivel', central_nivel('reguladores'), 'bases', central_bases('reguladores'), 'hoje', at_hoje(),
    'frentes', (select jsonb_agg(to_jsonb(f) order by f.ordem) from at_frentes f),
    'etapas', (select coalesce(jsonb_agg(to_jsonb(e) order by e.ordem, e.id), '[]') from at_etapas e where e.ativa)) end
$$;

create or replace function at_dados() returns setof jsonb
language sql stable security invoker set search_path = public as $$
  select (to_jsonb(r) - 'arquivado') || jsonb_build_object('acoes',
           (select coalesce(jsonb_agg((to_jsonb(a) - 'regulador_id') || jsonb_build_object('titulo', coalesce(e.nome, a.titulo))
                                      order by e.ordem nulls last, a.id), '[]')
              from at_acoes a left join at_etapas e on e.id = a.etapa_id
             where a.regulador_id = r.id and (a.etapa_id is null or e.ativa)))
    from at_reguladores r where not r.arquivado order by r.id
$$;

-- número do card na tela inicial
create or replace function at_resumo() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('abertos', count(*),
           'atrasados', count(*) filter (where r.si_fim < (now() at time zone 'America/Sao_Paulo')
             and not (r.si_fim::time = '00:00' and r.si_fim::date = at_hoje())
             or exists (select 1 from at_acoes a left join at_etapas e on e.id = a.etapa_id
                         where a.regulador_id = r.id and not a.feito and a.prazo < at_hoje() and (a.etapa_id is null or e.ativa))))
    from at_reguladores r where not r.arquivado and r.concluido_em is null
$$;

-- ---------------------------------------------------------------
-- 4. bancos (editar ou admin, nas bases liberadas)
-- ---------------------------------------------------------------
-- só mexe nos campos que vierem em p
create or replace function at_salvar(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint := nullif(p->>'id', '')::bigint; v_base text; v_frente text; r at_reguladores; v_txt text;
begin
  if v_id is not null then
    perform at_checar(v_id);
    select * into r from at_reguladores where id = v_id;
  else
    v_frente := p->>'frente';
    if not exists (select 1 from at_frentes where id = v_frente) then raise exception 'Escolha a frente.'; end if;
  end if;
  if (v_id is null or p ? 'plaqueta') and at_txt(p->>'plaqueta', 30) is null then raise exception 'Informe a plaqueta.'; end if;

  v_base := case when central_base_exibicao(p->>'base') is not null then central_base_exibicao(p->>'base')
                 when p ? 'cidade' and at_base_da_cidade(p->>'cidade') is not null then at_base_da_cidade(p->>'cidade')
                 else r.base end;
  if not central_pode_editar('reguladores', coalesce(v_base, '?')) then
    raise exception '%', case when v_base is null then 'Não achei a base dessa cidade. Escolha a base.' else 'Você não pode cadastrar bancos na base ' || v_base || '.' end;
  end if;
  if nullif(p->>'si_inicio', '')::timestamp > nullif(p->>'si_fim', '')::timestamp then raise exception 'O fim da SI está antes do início.'; end if;

  begin
    if v_id is null then
      insert into at_reguladores (frente, plaqueta, alimentador, cidade, base, servico, si, si_status, si_inicio, si_fim, equipe, impedimento, obs, criado_por)
      values (v_frente, upper(at_txt(p->>'plaqueta', 30)), upper(at_txt(p->>'alimentador', 30)), at_txt(p->>'cidade', 80), v_base, at_txt(p->>'servico', 120),
              at_txt(p->>'si', 30), at_txt(p->>'si_status', 80), nullif(p->>'si_inicio', '')::timestamp, nullif(p->>'si_fim', '')::timestamp,
              at_txt(p->>'equipe', 120), at_txt(p->>'impedimento', 300), nullif(left(trim(coalesce(p->>'obs', '')), 1000), ''), central_email())
      returning id into v_id;
      perform at_criar_acoes(v_id);
      if nullif(p->>'etapa_id', '') is not null then perform at_posicionar(v_id, (p->>'etapa_id')::bigint, null);
      else perform at_recalcular(v_id); end if;
      perform at_log(v_id, 'Banco cadastrado');
    else
      update at_reguladores set
        plaqueta    = case when p ? 'plaqueta' then upper(at_txt(p->>'plaqueta', 30)) else plaqueta end,
        alimentador = case when p ? 'alimentador' then upper(at_txt(p->>'alimentador', 30)) else alimentador end,
        cidade      = case when p ? 'cidade' then at_txt(p->>'cidade', 80) else cidade end,
        base        = v_base,
        servico     = case when p ? 'servico' then at_txt(p->>'servico', 120) else servico end,
        si          = case when p ? 'si' then at_txt(p->>'si', 30) else si end,
        si_status   = case when p ? 'si_status' then at_txt(p->>'si_status', 80) else si_status end,
        si_inicio   = case when p ? 'si_inicio' then nullif(p->>'si_inicio', '')::timestamp else si_inicio end,
        si_fim      = case when p ? 'si_fim' then nullif(p->>'si_fim', '')::timestamp else si_fim end,
        equipe      = case when p ? 'equipe' then at_txt(p->>'equipe', 120) else equipe end,
        impedimento = case when p ? 'impedimento' then at_txt(p->>'impedimento', 300) else impedimento end,
        obs         = case when p ? 'obs' then nullif(left(trim(coalesce(p->>'obs', '')), 1000), '') else obs end,
        atualizado_em = now()
       where id = v_id;
      if (select si_inicio > si_fim from at_reguladores where id = v_id) then raise exception 'O fim da SI está antes do início.'; end if;
      if p ? 'impedimento' and at_txt(p->>'impedimento', 300) is distinct from r.impedimento then
        v_txt := coalesce('Impedimento: ' || at_txt(p->>'impedimento', 300), 'Impedimento resolvido');
      elsif p ? 'si_status' and at_txt(p->>'si_status', 80) is distinct from r.si_status then
        v_txt := 'SI: ' || coalesce(at_txt(p->>'si_status', 80), 'sem status');
      elsif (p ? 'si_inicio' and nullif(p->>'si_inicio', '')::timestamp is distinct from r.si_inicio)
         or (p ? 'si_fim' and nullif(p->>'si_fim', '')::timestamp is distinct from r.si_fim) then v_txt := 'Datas da SI alteradas';
      else v_txt := 'Dados atualizados'; end if;
      perform at_log(v_id, v_txt);
    end if;
  exception when unique_violation then
    raise exception 'O banco % já está em aberto nessa frente.', upper(at_txt(p->>'plaqueta', 30));
  end;
  return v_id;
end $$;

create or replace function at_mover(p_id bigint, p_etapa bigint) returns void
language plpgsql security definer set search_path = public as $$
declare v_nome text;
begin
  perform at_checar(p_id);
  perform at_posicionar(p_id, p_etapa, at_hoje());
  select nome into v_nome from at_etapas where id = p_etapa;
  if v_nome is not null then perform at_log(p_id, 'Movido para ' || v_nome); end if;
exception when unique_violation then
  raise exception 'Esse banco já tem outro registro em aberto na mesma frente.';
end $$;

create or replace function at_arquivar(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
begin
  if central_nivel('reguladores') is distinct from 'admin' then raise exception 'Só o administrador arquiva bancos.'; end if;
  perform at_checar(p_id);
  perform at_log(p_id, 'Banco arquivado');
  update at_reguladores set arquivado = true where id = p_id;
end $$;

-- ---------------------------------------------------------------
-- 5. ações
-- ---------------------------------------------------------------
-- p = {id} para alterar, {regulador_id, titulo} para criar uma ação avulsa; só mexe no que vier
create or replace function at_acao_salvar(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint := nullif(p->>'id', '')::bigint; a at_acoes; n at_acoes; v_nome text; v_reg bigint;
begin
  if v_id is null then
    v_reg := (p->>'regulador_id')::bigint;
    perform at_checar(v_reg);
    if at_txt(p->>'titulo', 160) is null then raise exception 'Escreva a ação.'; end if;
    insert into at_acoes (regulador_id, titulo, responsavel, prazo, obs)
    values (v_reg, at_txt(p->>'titulo', 160), at_txt(p->>'responsavel', 120), nullif(p->>'prazo', '')::date, at_txt(p->>'obs', 500))
    returning id into v_id;
    perform at_log(v_reg, 'Nova ação: ' || at_txt(p->>'titulo', 160));
    return v_id;
  end if;
  select * into a from at_acoes where id = v_id;
  if not found then raise exception 'Ação não encontrada.'; end if;
  perform at_checar(a.regulador_id);
  update at_acoes set
    titulo      = case when etapa_id is null and at_txt(p->>'titulo', 160) is not null then at_txt(p->>'titulo', 160) else titulo end,
    responsavel = case when p ? 'responsavel' then at_txt(p->>'responsavel', 120) else responsavel end,
    prazo       = case when p ? 'prazo' then nullif(p->>'prazo', '')::date else prazo end,
    obs         = case when p ? 'obs' then at_txt(p->>'obs', 500) else obs end
   where id = v_id returning * into n;
  v_nome := coalesce((select nome from at_etapas where id = n.etapa_id), n.titulo);
  if n.responsavel is distinct from a.responsavel then perform at_log(a.regulador_id, v_nome || ': responsável ' || coalesce(n.responsavel, 'removido')); end if;
  if n.prazo is distinct from a.prazo then perform at_log(a.regulador_id, v_nome || ': prazo ' || coalesce(to_char(n.prazo, 'DD/MM/YYYY'), 'removido')); end if;
  return v_id;
end $$;

create or replace function at_acao_feito(p_id bigint, p_feito boolean) returns void
language plpgsql security definer set search_path = public as $$
declare a at_acoes; v_nome text;
begin
  select * into a from at_acoes where id = p_id;
  if not found then raise exception 'Ação não encontrada.'; end if;
  perform at_checar(a.regulador_id);
  update at_acoes set feito = p_feito, feito_em = case when p_feito then at_hoje() end, feito_por = case when p_feito then central_email() end
   where id = p_id and feito is distinct from p_feito;
  if not found then return; end if;
  v_nome := coalesce((select nome from at_etapas where id = a.etapa_id), a.titulo);
  perform at_log(a.regulador_id, v_nome || case when p_feito then ': concluída' else ': reaberta' end);
  if a.etapa_id is not null then perform at_recalcular(a.regulador_id); end if;
exception when unique_violation then
  raise exception 'Esse banco já tem outro registro em aberto na mesma frente.';
end $$;

create or replace function at_acao_apagar(p_id bigint) returns void
language plpgsql security definer set search_path = public as $$
declare a at_acoes;
begin
  select * into a from at_acoes where id = p_id;
  if not found then return; end if;
  perform at_checar(a.regulador_id);
  if a.etapa_id is not null then raise exception 'Etapa do fluxo não se apaga por aqui. Ajuste em "Etapas e responsáveis".'; end if;
  delete from at_acoes where id = p_id;
  perform at_log(a.regulador_id, 'Ação apagada: ' || a.titulo);
end $$;

-- ---------------------------------------------------------------
-- 6. planilha colada (mesmas colunas do controle de SI) e configuração
-- ---------------------------------------------------------------
-- banco que já está em aberto na frente é atualizado; o resto entra novo. Célula vazia não apaga nada.
create or replace function at_importar(p_frente text, p_linhas jsonb) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x jsonb; v_id bigint; novos int := 0; atual int := 0;
begin
  if jsonb_typeof(p_linhas) is distinct from 'array' then raise exception 'Nada para importar.'; end if;
  if jsonb_array_length(p_linhas) > 500 then raise exception 'Cole no máximo 500 linhas por vez.'; end if;
  for x in select jsonb_strip_nulls(v) from jsonb_array_elements(p_linhas) v loop
    select id into v_id from at_reguladores
     where frente = p_frente and plaqueta = upper(at_txt(x->>'plaqueta', 30)) and concluido_em is null and not arquivado;
    if v_id is null then perform at_salvar((x - 'id') || jsonb_build_object('frente', p_frente)); novos := novos + 1;
    else perform at_salvar((x - 'etapa_id') || jsonb_build_object('id', v_id)); atual := atual + 1; end if;
  end loop;
  return jsonb_build_object('novos', novos, 'atualizados', atual);
end $$;

-- p = etapas da frente na ordem da tela: [{id?, nome, responsavel, dias}]. A que não vier sai do fluxo.
create or replace function at_etapas_salvar(p_frente text, p jsonb) returns void
language plpgsql security definer set search_path = public as $$
declare x jsonb; i int := 0; v_id bigint; manter bigint[] := '{}'; novas bigint[] := '{}'; r record;
begin
  if central_nivel('reguladores') is distinct from 'admin' then raise exception 'Só o administrador ajusta as etapas.'; end if;
  if jsonb_typeof(p) is distinct from 'array' or jsonb_array_length(p) = 0 then raise exception 'Deixe pelo menos uma etapa.'; end if;
  for x in select * from jsonb_array_elements(p) loop
    i := i + 1; v_id := nullif(x->>'id', '')::bigint;
    if at_txt(x->>'nome', 60) is null then raise exception 'Toda etapa precisa de um nome.'; end if;
    if v_id is null then
      insert into at_etapas (frente, nome, ordem, responsavel, dias)
      values (p_frente, at_txt(x->>'nome', 60), i, at_txt(x->>'responsavel', 120), nullif(x->>'dias', '')::int) returning id into v_id;
      novas := novas || v_id;
    else
      update at_etapas set nome = at_txt(x->>'nome', 60), ordem = i, responsavel = at_txt(x->>'responsavel', 120), dias = nullif(x->>'dias', '')::int
       where id = v_id and frente = p_frente and ativa;
      if not found then raise exception 'Etapa não encontrada. Recarregue a tela.'; end if;
      -- responsável padrão novo entra só onde ainda não há ninguém
      update at_acoes a set responsavel = at_txt(x->>'responsavel', 120)
        from at_reguladores g where g.id = a.regulador_id and g.concluido_em is null and a.etapa_id = v_id and not a.feito and a.responsavel is null;
    end if;
    manter := manter || v_id;
  end loop;
  update at_etapas set ativa = false where frente = p_frente and ativa and not (id = any (manter));
  for r in select g.id, g.concluido_em, e.ordem from at_reguladores g left join at_etapas e on e.id = g.etapa_id where g.frente = p_frente and not g.arquivado loop
    perform at_criar_acoes(r.id);
    -- etapa nova antes da posição atual (ou em banco concluído) nasce feita, para o banco não voltar
    update at_acoes a set feito = true from at_etapas e
     where e.id = a.etapa_id and a.regulador_id = r.id and a.etapa_id = any (novas) and (r.concluido_em is not null or e.ordem < r.ordem);
    if r.concluido_em is null then perform at_recalcular(r.id); end if;
  end loop;
end $$;

-- ---------------------------------------------------------------
-- 7. permissões
-- ---------------------------------------------------------------
revoke execute on function at_log(bigint, text), at_checar(bigint), at_criar_acoes(bigint), at_recalcular(bigint), at_posicionar(bigint, bigint, date),
       at_base_da_cidade(text) from public, anon, authenticated;
revoke execute on function at_info(), at_dados(), at_resumo(), at_salvar(jsonb), at_mover(bigint, bigint), at_arquivar(bigint), at_acao_salvar(jsonb),
       at_acao_feito(bigint, boolean), at_acao_apagar(bigint), at_importar(text, jsonb), at_etapas_salvar(text, jsonb) from public, anon;
grant execute on function at_hoje(), at_txt(text, int), at_info(), at_dados(), at_resumo(), at_salvar(jsonb), at_mover(bigint, bigint), at_arquivar(bigint),
       at_acao_salvar(jsonb), at_acao_feito(bigint, boolean), at_acao_apagar(bigint), at_importar(text, jsonb), at_etapas_salvar(text, jsonb) to authenticated;
grant select on at_frentes, at_etapas, at_reguladores, at_acoes to authenticated;
grant all on at_frentes, at_etapas, at_reguladores, at_acoes to service_role;

select 'Manutenção AT: bancos reguladores ✅' as resultado, (select count(*) from at_etapas where ativa) as etapas;
