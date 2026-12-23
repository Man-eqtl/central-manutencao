-- =====================================================================
--  CENTRAL DE MANUTENÇÃO — Vistorias do Grupo A (Manutenção)
--  Rode depois do 6_central.sql e do 7_reclamacoes.sql (usa a tabela município → base,
--  rc_hoje e rc_dia_util_anterior). Pode rodar de novo sem problema.
--
--  A extração do SAP sobe pelo site (Vistorias → Atualizar base). O site fica só com a
--  Manutenção (GrpCódigos diferente de INTEREDE e VISLNEXP) das regionais Picos e Floriano,
--  com a base tirada do município. Nota sem município fica numa fila para você definir a base.
--  A extração traz só as vistorias abertas: a que some dela foi baixada (data = último dia útil).
-- =====================================================================

-- ---------------------------------------------------------------
-- 1. tabelas
-- ---------------------------------------------------------------
create table if not exists vis_notas (
  chave          text primary key,            -- nota + GrpCódigos (como o INDEX da base antiga)
  nota           text not null,
  grp            text not null,
  dados          jsonb not null default '{}', -- campos da extração que o painel mostra
  cidade         text,
  base           text,                        -- pela tabela município → base (ou definida à mão)
  base_manual    text,                        -- base escolhida para nota sem município
  fora           boolean not null default false, -- marcada como "não é nossa"
  prazo          date,                        -- Fim planejado (ou Conclusão desejada)
  aberta         boolean not null default true,
  baixada_em     date,
  baixa_auto     boolean not null default false,
  primeira_carga timestamptz not null default now(),
  carga          bigint,
  atualizada_em  timestamptz not null default now()
);
create index if not exists vis_notas_base_ix on vis_notas (base);

-- o que o líder e o técnico da base preenchem
create table if not exists vis_acomp (
  chave        text primary key,
  programacao  date,
  situacao     text check (situacao in ('APROVADO', 'REPROVADO')),
  observacao   text,
  hist         jsonb not null default '[]',
  por          text,
  em           timestamptz not null default now()
);

create table if not exists vis_pessoas (
  base     text primary key,
  lider    text,
  tecnico  text,
  whats    text
);
insert into vis_pessoas (base, lider, tecnico) values
 ('Bom Jesus', 'Euderson', 'Faustino'),
 ('São Raimundo Nonato', 'Cleuber', 'Magayver'),
 ('Floriano', 'Ermani', 'Luzimário'),
 ('Picos', 'Valdik', 'João Mateus'),
 ('Oeiras', 'Juniel', 'Ector')
on conflict (base) do nothing;

create table if not exists vis_consultores (codigo text primary key, nome text not null);
insert into vis_consultores (codigo, nome) values
 ('BOM JESUS', 'Wanderson'), ('GA_FLORIAN', 'Wagner'), ('GDIS', 'Suzy (migrando)'), ('HIB_PICOS', 'Layza'),
 ('PPEF', 'Patrícia'), ('PPM_FLORIA', 'José Pedro'), ('S R NONATO', 'Eduardo Allan'), ('REDE', 'Identificar'),
 ('MASTER', 'Tatyane'), ('GA_METR200', 'Márcia')
on conflict (codigo) do nothing;

create table if not exists vis_cargas (
  id        bigint generated always as identity primary key,
  arquivo   text,
  linhas    int, novas int, baixadas int,
  aberta    boolean not null default true,
  feita_por text,
  feita_em  timestamptz not null default now()
);

create table if not exists vis_historico (
  data date not null, base text not null,
  abertas int not null default 0, atrasadas int not null default 0, sem_prog int not null default 0,
  primary key (data, base)
);

alter table vis_notas       enable row level security;
alter table vis_acomp       enable row level security;
alter table vis_pessoas     enable row level security;
alter table vis_consultores enable row level security;
alter table vis_cargas      enable row level security;
alter table vis_historico   enable row level security;
drop policy if exists ver on vis_notas;
create policy ver on vis_notas for select to authenticated
  using (case when base is null then central_nivel('vistorias') = 'admin' else central_pode_ver('vistorias', base) end);
drop policy if exists ver on vis_acomp;
create policy ver on vis_acomp for select to authenticated
  using (exists (select 1 from vis_notas n where n.chave = vis_acomp.chave and central_pode_ver('vistorias', coalesce(n.base, '?'))));
drop policy if exists ver on vis_pessoas;
create policy ver on vis_pessoas for select to authenticated using (central_nivel('vistorias') is not null);
drop policy if exists ver on vis_consultores;
create policy ver on vis_consultores for select to authenticated using (central_nivel('vistorias') is not null);
drop policy if exists ver on vis_cargas;
create policy ver on vis_cargas for select to authenticated using (central_nivel('vistorias') is not null);
drop policy if exists ver on vis_historico;
create policy ver on vis_historico for select to authenticated using (central_pode_ver('vistorias', base));

-- card na seção Relacionamento com Cliente
insert into central_sistemas (id, nome, descricao, secao, icone, url, tipo, acesso, cor, ordem, ativo)
values ('vistorias', 'Vistorias do Grupo A', 'Vistorias de ligação nova da Manutenção: prazo, programação e cobrança por líder',
        'Relacionamento com Cliente', 'clipboard-check', '#/vis', 'interno', 'restrito', '#0F766E', 25, true)
on conflict (id) do nothing;

-- ---------------------------------------------------------------
-- 2. leitura
-- ---------------------------------------------------------------
create or replace function vis_info() returns jsonb
language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'nivel', central_nivel('vistorias'), 'bases', central_bases('vistorias'),
    'hoje', rc_hoje(), 'agora', now(),
    'pessoas', (select coalesce(jsonb_object_agg(base, to_jsonb(p) - 'base'), '{}') from vis_pessoas p),
    'consultores', (select coalesce(jsonb_object_agg(codigo, nome), '{}') from vis_consultores),
    'municipios', (select coalesce(jsonb_object_agg(chave, base), '{}') from municipio_base),
    'ultima_carga', (select to_jsonb(c) from (select arquivo, linhas, novas, baixadas, feita_por, feita_em from vis_cargas where not aberta order by id desc limit 1) c))
$$;

-- tudo o que a pessoa pode ver (são poucas centenas de notas: vem tudo de uma vez)
create or replace function vis_dados()
returns table (chave text, nota text, grp text, dados jsonb, cidade text, base text, fora boolean, prazo date, aberta boolean,
               baixada_em date, baixa_auto boolean, primeira_carga timestamptz, acomp jsonb)
language sql stable security invoker set search_path = public as $$
  select n.chave, n.nota, n.grp, n.dados, n.cidade, n.base, n.fora, n.prazo, n.aberta, n.baixada_em, n.baixa_auto, n.primeira_carga,
         case when a.chave is null then null else jsonb_build_object('programacao', a.programacao, 'situacao', a.situacao,
              'observacao', a.observacao, 'hist', a.hist, 'por', a.por, 'em', a.em) end
    from vis_notas n left join vis_acomp a on a.chave = n.chave
   order by n.chave
$$;

create or replace function vis_historico_ler() returns setof vis_historico
language sql stable security invoker set search_path = public as $$ select * from vis_historico order by data, base $$;

-- ---------------------------------------------------------------
-- 3. carga (administrador das vistorias), em lotes
-- ---------------------------------------------------------------
create or replace function vis_carga_inicio(p_arquivo text) returns bigint
language plpgsql security definer set search_path = public as $$
declare v bigint;
begin
  if central_nivel('vistorias') is distinct from 'admin' then raise exception 'Só o administrador das vistorias pode subir a base.'; end if;
  insert into vis_cargas (arquivo, feita_por) values (left(p_arquivo, 200), central_email()) returning id into v;
  return v;
end $$;

-- p_linhas: [{chave, nota, grp, cidade, prazo, dados, aberta?, baixada_em?, acomp?}]
-- aberta/baixada_em/acomp só vêm na carga do histórico (base antiga)
create or replace function vis_carga_lote(p_carga bigint, p_linhas jsonb) returns int
language plpgsql security definer set search_path = public as $$
declare v int;
begin
  if central_nivel('vistorias') is distinct from 'admin' then raise exception 'Só o administrador das vistorias.'; end if;
  if not exists (select 1 from vis_cargas where id = p_carga and aberta) then raise exception 'Carga não encontrada ou já encerrada.'; end if;
  insert into vis_notas as n (chave, nota, grp, dados, cidade, base, prazo, aberta, baixada_em, baixa_auto, carga, atualizada_em)
  select x->>'chave', x->>'nota', x->>'grp', coalesce(x->'dados', '{}'), nullif(upper(trim(x->>'cidade')), ''),
         coalesce((select mb.base from municipio_base mb where mb.chave = central_norm(x->>'cidade')), central_base_exibicao(x->>'base')),
         nullif(x->>'prazo', '')::date, coalesce((x->>'aberta')::boolean, true), nullif(x->>'baixada_em', '')::date, false,
         p_carga, now()
    from jsonb_array_elements(p_linhas) x
   where coalesce(x->>'chave', '') <> ''
  on conflict (chave) do update set
    dados = n.dados || excluded.dados, cidade = coalesce(excluded.cidade, n.cidade),
    base = coalesce(excluded.base, n.base_manual, n.base),
    prazo = coalesce(excluded.prazo, n.prazo),
    -- a extração do dia traz só abertas: se voltou, reabre
    aberta = excluded.aberta, baixada_em = case when excluded.aberta then null else coalesce(excluded.baixada_em, n.baixada_em) end,
    baixa_auto = case when excluded.aberta then false else n.baixa_auto end,
    carga = excluded.carga,
    atualizada_em = case when n.dados is distinct from (n.dados || excluded.dados) or n.aberta is distinct from excluded.aberta
                              or n.prazo is distinct from coalesce(excluded.prazo, n.prazo) then now() else n.atualizada_em end;
  -- campos preenchidos na base antiga (só entram se ainda não houver nada no site)
  insert into vis_acomp (chave, programacao, situacao, observacao, por)
  select x->>'chave', nullif(x->'acomp'->>'programacao', '')::date,
         case when upper(x->'acomp'->>'situacao') in ('APROVADO', 'REPROVADO') then upper(x->'acomp'->>'situacao') end,
         nullif(trim(x->'acomp'->>'observacao'), ''), 'base antiga'
    from jsonb_array_elements(p_linhas) x
   where x ? 'acomp' and (coalesce(x->'acomp'->>'programacao', '') <> '' or coalesce(x->'acomp'->>'situacao', '') <> '' or coalesce(x->'acomp'->>'observacao', '') <> '')
  on conflict (chave) do nothing;
  get diagnostics v = row_count;
  return v;
end $$;

-- p_extracao: true = extração do dia (só abertas). As abertas que não vieram são baixadas
-- (se p_baixar), com a data do último dia útil.
create or replace function vis_carga_fim(p_carga bigint, p_linhas int, p_extracao boolean, p_baixar boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_novas int; v_baix int := 0; d date := rc_hoje();
begin
  if central_nivel('vistorias') is distinct from 'admin' then raise exception 'Só o administrador das vistorias.'; end if;
  if not exists (select 1 from vis_cargas where id = p_carga and aberta) then raise exception 'Carga não encontrada ou já encerrada.'; end if;
  select count(*) into v_novas from vis_notas where carga = p_carga and primeira_carga >= (select feita_em from vis_cargas where id = p_carga);
  if p_extracao and p_baixar then
    update vis_notas set aberta = false, baixada_em = rc_dia_util_anterior(d), baixa_auto = true, atualizada_em = now()
     where aberta and carga is distinct from p_carga;
    get diagnostics v_baix = row_count;
  end if;
  update vis_cargas set aberta = false, linhas = p_linhas, novas = v_novas, baixadas = v_baix where id = p_carga;
  -- foto do dia por base, para o gráfico de evolução
  if p_extracao then
    insert into vis_historico (data, base, abertas, atrasadas, sem_prog)
    select d, n.base, count(*) filter (where n.aberta), count(*) filter (where n.aberta and n.prazo < d),
           count(*) filter (where n.aberta and a.programacao is null)
      from vis_notas n left join vis_acomp a on a.chave = n.chave
     where n.base is not null and not n.fora group by n.base
    on conflict (data, base) do update set abertas = excluded.abertas, atrasadas = excluded.atrasadas, sem_prog = excluded.sem_prog;
  end if;
  return jsonb_build_object('novas', v_novas, 'baixadas', v_baix);
end $$;

-- ---------------------------------------------------------------
-- 4. o que o líder e o técnico preenchem (editar ou admin, nas bases liberadas)
-- ---------------------------------------------------------------
create or replace function vis_salvar_acomp(p_chave text, p_programacao date, p_situacao text, p_obs text) returns jsonb
language plpgsql security definer set search_path = public as $$
declare v_base text; a vis_acomp; v_obs text := nullif(left(trim(coalesce(p_obs, '')), 1000), ''); v_sit text := nullif(upper(trim(coalesce(p_situacao, ''))), '');
begin
  select base into v_base from vis_notas where chave = p_chave;
  if not found then raise exception 'Vistoria não encontrada.'; end if;
  if not central_pode_editar('vistorias', coalesce(v_base, '?')) then raise exception 'Você só pode preencher vistorias das suas bases.'; end if;
  if v_sit is not null and v_sit not in ('APROVADO', 'REPROVADO') then raise exception 'Situação inválida.'; end if;
  insert into vis_acomp as x (chave, programacao, situacao, observacao, hist, por, em)
  values (p_chave, p_programacao, v_sit, v_obs,
          jsonb_build_array(jsonb_build_object('em', now(), 'por', central_email(), 'programacao', p_programacao, 'situacao', v_sit, 'obs', v_obs)), central_email(), now())
  on conflict (chave) do update set programacao = excluded.programacao, situacao = excluded.situacao, observacao = excluded.observacao,
     hist = x.hist || excluded.hist, por = excluded.por, em = now();
  update vis_notas set atualizada_em = now() where chave = p_chave;
  select * into a from vis_acomp where chave = p_chave;
  return jsonb_build_object('programacao', a.programacao, 'situacao', a.situacao, 'observacao', a.observacao, 'hist', a.hist, 'por', a.por, 'em', a.em);
end $$;

-- ---------------------------------------------------------------
-- 5. configuração (administrador das vistorias)
-- ---------------------------------------------------------------
-- nota sem município: define a base (ou marca que não é nossa)
create or replace function vis_definir_base(p_chave text, p_base text, p_fora boolean) returns void
language plpgsql security definer set search_path = public as $$
begin
  if central_nivel('vistorias') is distinct from 'admin' then raise exception 'Só o administrador das vistorias.'; end if;
  if not coalesce(p_fora, false) and central_base_exibicao(p_base) is null then raise exception 'Base inválida.'; end if;
  update vis_notas set fora = coalesce(p_fora, false),
         base = case when coalesce(p_fora, false) then base else central_base_exibicao(p_base) end,
         base_manual = case when coalesce(p_fora, false) then base_manual else central_base_exibicao(p_base) end,
         atualizada_em = now()
   where chave = p_chave;
end $$;

create or replace function vis_salvar_pessoa(p_base text, p_lider text, p_tecnico text, p_whats text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if central_nivel('vistorias') is distinct from 'admin' then raise exception 'Só o administrador das vistorias.'; end if;
  insert into vis_pessoas (base, lider, tecnico, whats) values (p_base, nullif(trim(p_lider), ''), nullif(trim(p_tecnico), ''), nullif(trim(p_whats), ''))
  on conflict (base) do update set lider = excluded.lider, tecnico = excluded.tecnico, whats = excluded.whats;
end $$;

create or replace function vis_salvar_consultor(p_codigo text, p_nome text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if central_nivel('vistorias') is distinct from 'admin' then raise exception 'Só o administrador das vistorias.'; end if;
  if coalesce(trim(p_codigo), '') = '' then raise exception 'Informe o código da carteira.'; end if;
  if coalesce(trim(p_nome), '') = '' then delete from vis_consultores where codigo = upper(trim(p_codigo)); return; end if;
  insert into vis_consultores (codigo, nome) values (upper(trim(p_codigo)), trim(p_nome))
  on conflict (codigo) do update set nome = excluded.nome;
end $$;

-- número do card na tela inicial
create or replace function vis_resumo() returns jsonb
language sql stable security invoker set search_path = public as $$
  select jsonb_build_object('abertas', count(*) filter (where aberta), 'atrasadas', count(*) filter (where aberta and prazo < rc_hoje()))
    from vis_notas where not fora and base is not null
$$;

-- ---------------------------------------------------------------
-- 6. permissões
-- ---------------------------------------------------------------
revoke execute on function vis_carga_inicio(text), vis_carga_lote(bigint, jsonb), vis_carga_fim(bigint, int, boolean, boolean),
       vis_salvar_acomp(text, date, text, text), vis_definir_base(text, text, boolean), vis_salvar_pessoa(text, text, text, text),
       vis_salvar_consultor(text, text) from public, anon;
grant execute on function vis_info(), vis_dados(), vis_historico_ler(), vis_resumo(), vis_carga_inicio(text), vis_carga_lote(bigint, jsonb),
       vis_carga_fim(bigint, int, boolean, boolean), vis_salvar_acomp(text, date, text, text), vis_definir_base(text, text, boolean),
       vis_salvar_pessoa(text, text, text, text), vis_salvar_consultor(text, text) to authenticated;
grant select on vis_notas, vis_acomp, vis_pessoas, vis_consultores, vis_cargas, vis_historico to authenticated;
grant all on vis_notas, vis_acomp, vis_pessoas, vis_consultores, vis_cargas, vis_historico to service_role;

select 'Vistorias do Grupo A ✅' as resultado;
