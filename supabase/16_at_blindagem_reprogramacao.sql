-- =====================================================================
--  Manutenção AT: planilha de blindagem e reprogramações
--  Rode depois do 15_manutencao_at.sql. Pode rodar de novo sem problema.
--
--  Reprogramação = data de SI ou prazo de ação que já existia e mudou de dia.
--  Quem registra é o banco (gatilho), venha a mudança da tela ou da planilha.
-- =====================================================================
alter table at_reguladores
  add column if not exists tensao text, add column if not exists clientes int, add column if not exists prioridade text,
  add column if not exists km_furto numeric, add column if not exists ocorrencia text, add column if not exists situacao text,
  add column if not exists nota text, add column if not exists data_ocorrencia date, add column if not exists data_bypass date,
  add column if not exists data_compra date, add column if not exists previsao_entrega date, add column if not exists data_reposicao date;

create table if not exists at_reprog (
  id           bigint generated always as identity primary key,
  regulador_id bigint not null references at_reguladores(id) on delete cascade,
  acao_id      bigint references at_acoes(id) on delete cascade,   -- null = data da SI
  responsavel  text,
  de           date not null,
  para         date,           -- null = ficou sem data
  motivo       text,
  por          text,
  em           timestamptz not null default now()
);
create index if not exists at_reprog_reg_ix on at_reprog (regulador_id);
alter table at_reprog enable row level security;
drop policy if exists ver on at_reprog;
create policy ver on at_reprog for select to authenticated
  using (exists (select 1 from at_reguladores r where r.id = at_reprog.regulador_id and central_pode_ver('reguladores', coalesce(r.base, '?'))));
grant select on at_reprog to authenticated;
grant all on at_reprog to service_role;

-- o motivo chega por at.motivo; '#correcao' = foi só acerto de digitação, não conta
create or replace function at_gat_reprog() returns trigger
language plpgsql security definer set search_path = public as $$
declare v_mot text := nullif(current_setting('at.motivo', true), ''); v_de date; v_para date;
begin
  if v_mot = '#correcao' then return null; end if;
  if tg_table_name = 'at_acoes' then
    if not new.feito and old.prazo is not null and new.prazo is distinct from old.prazo then
      insert into at_reprog (regulador_id, acao_id, responsavel, de, para, motivo, por)
      values (new.regulador_id, new.id, new.responsavel, old.prazo, new.prazo, v_mot, central_email());
    end if;
    return null;
  end if;
  if new.concluido_em is not null then return null; end if;
  if old.si_fim is not null and new.si_fim::date is distinct from old.si_fim::date then v_de := old.si_fim::date; v_para := new.si_fim::date;
  elsif old.si_inicio is not null and new.si_inicio::date is distinct from old.si_inicio::date then v_de := old.si_inicio::date; v_para := new.si_inicio::date;
  else return null; end if;
  insert into at_reprog (regulador_id, responsavel, de, para, motivo, por)
  values (new.id, coalesce(new.equipe, (select a.responsavel from at_acoes a where a.regulador_id = new.id and a.etapa_id = new.etapa_id)), v_de, v_para, v_mot, central_email());
  return null;
end $$;
drop trigger if exists at_reprog_si on at_reguladores;
create trigger at_reprog_si after update of si_inicio, si_fim on at_reguladores for each row execute function at_gat_reprog();
drop trigger if exists at_reprog_prazo on at_acoes;
create trigger at_reprog_prazo after update of prazo on at_acoes for each row execute function at_gat_reprog();

-- motivo informado depois; '#correcao' tira o registro da conta
create or replace function at_reprog_motivo(p_id bigint, p_motivo text) returns void
language plpgsql security definer set search_path = public as $$
declare v_reg bigint;
begin
  select regulador_id into v_reg from at_reprog where id = p_id;
  if not found then raise exception 'Reprogramação não encontrada.'; end if;
  perform at_checar(v_reg);
  if p_motivo = '#correcao' then
    delete from at_reprog where id = p_id;
    perform at_log(v_reg, 'Mudança de data marcada como correção');
  else update at_reprog set motivo = at_txt(p_motivo, 160) where id = p_id; end if;
end $$;

-- grava o banco com o motivo da mudança de data e os campos da planilha de blindagem
create or replace function at_banco_salvar(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform set_config('at.motivo', coalesce(p->>'motivo', ''), true);
  v_id := at_salvar(p);
  if p ? 'prioridade' then
    if nullif(p->>'prioridade', '') is not null and p->>'prioridade' not in ('Furtado', 'Alta', 'Média', 'Baixa') then raise exception 'Prioridade inválida.'; end if;
    update at_reguladores set prioridade = nullif(p->>'prioridade', ''), ocorrencia = at_txt(p->>'ocorrencia', 60), situacao = at_txt(p->>'situacao', 60), nota = at_txt(p->>'nota', 60),
      data_ocorrencia = nullif(p->>'data_ocorrencia', '')::date, data_bypass = nullif(p->>'data_bypass', '')::date, data_compra = nullif(p->>'data_compra', '')::date,
      previsao_entrega = nullif(p->>'previsao_entrega', '')::date, data_reposicao = nullif(p->>'data_reposicao', '')::date
     where id = v_id;
  end if;
  perform set_config('at.motivo', '', true);
  return v_id;
end $$;

create or replace function at_prazo_salvar(p jsonb) returns bigint
language plpgsql security definer set search_path = public as $$
declare v_id bigint;
begin
  perform set_config('at.motivo', coalesce(p->>'motivo', ''), true);
  v_id := at_acao_salvar(p);
  perform set_config('at.motivo', '', true);
  return v_id;
end $$;

-- "Valença" acha "Valença do Piauí", e "Barra D'Alcântara" acha "BARRA D ALCANTARA"
create or replace function at_base_da_cidade(p_cidade text) returns text
language sql stable security definer set search_path = public as $$
  select base from municipio_base
   where chave in (central_norm(p_cidade), central_norm(p_cidade) || ' DO PIAUI', central_norm(translate(p_cidade, '''’', '  ')))
   order by length(chave) limit 1
$$;
create or replace function at_regional(p_base text) returns text
language sql immutable as $$ select case when p_base in ('Picos', 'Oeiras') then 'Picos' when p_base in ('Floriano', 'Bom Jesus', 'São Raimundo Nonato') then 'Floriano' end $$;

-- ---------------------------------------------------------------
-- planilha de blindagem: furtado vai para Repor, o resto para Blindar.
--  Programado: vai para a última etapa, com a SI de "Blindado em" até "Data prevista".
--  Blindado: concluído. Célula vazia não apaga nada e banco concluído não volta.
--  Base: pela cidade; se ela for de outra regional (ou não tiver base), vale a dos bancos do mesmo alimentador.
-- ---------------------------------------------------------------
create or replace function at_blindagem_gravar(p_linhas jsonb, p_checar boolean) returns jsonb
language plpgsql security definer set search_path = public as $$
declare x jsonb; r at_reguladores; v_id bigint; v_fr text; v_pl text; v_base text; v_reg text; v_st text; v_ult bigint; v_seg bigint; v_si text; v_nota text;
        novos int := 0; atual int := 0; prontos int := 0;
begin
  if jsonb_typeof(p_linhas) is distinct from 'array' then raise exception 'Nada para importar.'; end if;
  if jsonb_array_length(p_linhas) > 500 then raise exception 'Suba no máximo 500 linhas por vez.'; end if;
  for x in select jsonb_strip_nulls(v) from jsonb_array_elements(p_linhas) v loop
    v_pl := upper(at_txt(x->>'plaqueta', 30)); continue when v_pl is null;
    v_fr := case when central_norm(x->>'prioridade') = 'FURTADO' or central_norm(x->>'ocorrencia') = 'FURTO' then 'repor' else 'blindar' end;
    v_st := central_norm(x->>'blindagem'); v_reg := at_txt(x->>'regional', 30);
    v_base := at_base_da_cidade(x->>'cidade');
    if v_reg is not null and at_regional(v_base) is distinct from v_reg then
      select b into v_base from (select at_base_da_cidade(y->>'cidade') b from jsonb_array_elements(p_linhas) y where y->>'alimentador' = x->>'alimentador') z
       where at_regional(b) = v_reg group by b order by count(*) desc, b limit 1;
    end if;
    if p_checar and not central_pode_editar('reguladores', coalesce(v_base, '?')) then
      raise exception 'Banco %: %', v_pl, case when v_base is null then 'não achei a base da cidade.' else 'você não pode alterar a base ' || v_base || '.' end;
    end if;
    -- "SI 99892", "si 100035" e "99896" são SI; o resto é nota
    v_si := substring(trim(x->>'os') from '^(?:[Ss][Ii])?\s*(\d+)$'); v_nota := case when v_si is null then at_txt(x->>'os', 60) end;

    select * into r from at_reguladores where frente = v_fr and plaqueta = v_pl and not arquivado order by concluido_em is not null, id desc limit 1;
    v_id := r.id;
    if r.concluido_em is not null then prontos := prontos + 1; continue; end if;
    if v_id is null then
      insert into at_reguladores (frente, plaqueta, base, servico, criado_por) values (v_fr, v_pl, v_base, case v_fr when 'blindar' then 'Blindagem antifurto' end, coalesce(nullif(central_email(), ''), 'carga inicial')) returning id into v_id;
      perform at_criar_acoes(v_id); perform at_recalcular(v_id); perform at_log(v_id, 'Entrou pela planilha de blindagem');
      select id into v_seg from at_etapas where frente = v_fr and ativa order by ordem offset 1 limit 1;
      if v_fr = 'repor' and v_seg is not null then perform at_posicionar(v_id, v_seg, (x->>'data_ocorrencia')::date); end if;
      novos := novos + 1;
    else perform at_log(v_id, 'Atualizado pela planilha de blindagem'); atual := atual + 1; end if;

    update at_reguladores t set
      alimentador = coalesce(upper(at_txt(x->>'alimentador', 30)), t.alimentador), cidade = coalesce(at_txt(x->>'cidade', 80), t.cidade), base = coalesce(t.base, v_base),
      tensao = coalesce(at_txt(x->>'tensao', 20), t.tensao), clientes = coalesce((x->>'clientes')::int, t.clientes), prioridade = coalesce(at_txt(x->>'prioridade', 20), t.prioridade),
      km_furto = coalesce((x->>'km_furto')::numeric, t.km_furto), ocorrencia = coalesce(at_txt(x->>'ocorrencia', 60), t.ocorrencia), situacao = coalesce(at_txt(x->>'situacao', 60), t.situacao),
      data_ocorrencia = coalesce((x->>'data_ocorrencia')::date, t.data_ocorrencia), data_bypass = coalesce((x->>'data_bypass')::date, t.data_bypass), data_compra = coalesce((x->>'data_compra')::date, t.data_compra),
      previsao_entrega = coalesce((x->>'previsao_entrega')::date, t.previsao_entrega), data_reposicao = coalesce((x->>'data_reposicao')::date, t.data_reposicao),
      si = coalesce(v_si, t.si), nota = coalesce(v_nota, t.nota), equipe = coalesce(at_txt(initcap(x->>'equipe'), 120), t.equipe), obs = coalesce(nullif(left(trim(x->>'obs'), 1000), ''), t.obs),
      si_inicio = case when v_st = 'PROGRAMADO' and (x->>'blindado_em')::date is distinct from t.si_inicio::date then coalesce((x->>'blindado_em')::timestamp, t.si_inicio) else t.si_inicio end,
      si_fim = case when v_st = 'PROGRAMADO' and (x->>'data_prevista')::date is distinct from t.si_fim::date then coalesce((x->>'data_prevista')::timestamp, t.si_fim) else t.si_fim end
     where t.id = v_id;

    select id into v_ult from at_etapas where frente = v_fr and ativa order by ordem desc limit 1;
    if v_fr = 'blindar' and v_st in ('PROGRAMADO', 'BLINDADO') and (select etapa_id from at_reguladores where id = v_id) is distinct from v_ult then perform at_posicionar(v_id, v_ult, null); end if;
    if (v_fr = 'blindar' and v_st = 'BLINDADO') or (v_fr = 'repor' and x->>'data_reposicao' is not null) then
      perform at_posicionar(v_id, null, coalesce((x->>'blindado_em')::date, (x->>'data_reposicao')::date));
      update at_reguladores set concluido_em = least(at_hoje(), coalesce((x->>'blindado_em')::date, (x->>'data_reposicao')::date, at_hoje())) where id = v_id;
    end if;
  end loop;
  return jsonb_build_object('novos', novos, 'atualizados', atual, 'concluidos', prontos);
end $$;
create or replace function at_importar_blindagem(p_linhas jsonb) returns jsonb
language sql security definer set search_path = public as $$ select at_blindagem_gravar(p_linhas, true) $$;

create or replace function at_dados() returns setof jsonb
language sql stable security invoker set search_path = public as $$
  select (to_jsonb(r) - 'arquivado') || jsonb_build_object('acoes',
           (select coalesce(jsonb_agg((to_jsonb(a) - 'regulador_id') || jsonb_build_object('titulo', coalesce(e.nome, a.titulo))
                                      order by e.ordem nulls last, a.id), '[]')
              from at_acoes a left join at_etapas e on e.id = a.etapa_id
             where a.regulador_id = r.id and (a.etapa_id is null or e.ativa)),
         'reprog', (select coalesce(jsonb_agg((to_jsonb(g) - 'regulador_id') || jsonb_build_object('titulo', coalesce(e.nome, a.titulo, 'SI')) order by g.id), '[]')
              from at_reprog g left join at_acoes a on a.id = g.acao_id left join at_etapas e on e.id = a.etapa_id where g.regulador_id = r.id))
    from at_reguladores r where not r.arquivado order by r.id
$$;

revoke execute on function at_gat_reprog(), at_blindagem_gravar(jsonb, boolean), at_base_da_cidade(text) from public, anon, authenticated;
revoke execute on function at_reprog_motivo(bigint, text), at_banco_salvar(jsonb), at_prazo_salvar(jsonb), at_importar_blindagem(jsonb), at_dados() from public, anon;
grant execute on function at_regional(text), at_reprog_motivo(bigint, text), at_banco_salvar(jsonb), at_prazo_salvar(jsonb), at_importar_blindagem(jsonb), at_dados() to authenticated;

select 'Manutenção AT: blindagem e reprogramações ✅' as resultado;
