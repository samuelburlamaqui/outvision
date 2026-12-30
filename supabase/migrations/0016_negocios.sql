-- C1: Negócios (Kanban). Um negócio por obra e por marca, com valor, previsão de compra e etapa.
-- As etapas são de cada empresa: o diretor cria, renomeia, reordena e exclui as do meio; Ganho e Perdido são fixas.
-- O responsável pelo negócio é quem atende a obra: muda junto quando a obra passa para outra pessoa
-- ou quando o cliente é transferido (os negócios já ganhos ou perdidos ficam com quem fechou).
-- Cada criação e mudança (etapa, valor, previsão, responsável) fica gravada no histórico.

-- ------------------------------------------------------------------ etapas
create table if not exists public.negocio_etapas (
  id        bigint generated always as identity primary key,
  conta_id  bigint not null default public.minha_conta() references public.contas(id) on delete cascade,
  nome      text not null,
  ordem     integer not null default 0,
  tipo      text not null default 'aberta',
  constraint negocio_etapas_nome_ok check (length(btrim(nome)) between 1 and 40),
  constraint negocio_etapas_tipo_ok check (tipo in ('aberta', 'ganho', 'perdido')),
  constraint negocio_etapas_ordem_ok check (tipo <> 'aberta' or ordem between 0 and 999)
);
create unique index if not exists negocio_etapas_nome on public.negocio_etapas (conta_id, lower(btrim(nome)));
create unique index if not exists negocio_etapas_fixas on public.negocio_etapas (conta_id, tipo) where tipo <> 'aberta';

create or replace function public.criar_etapas_padrao(p_conta bigint)
returns void
language sql
security definer
set search_path = public
as $$
  insert into public.negocio_etapas (conta_id, nome, ordem, tipo)
  select p_conta, e.nome, e.ordem, e.tipo
    from (values ('Prospecção', 1, 'aberta'), ('Qualificação', 2, 'aberta'), ('Proposta', 3, 'aberta'),
                 ('Negociação', 4, 'aberta'), ('Ganho', 1000, 'ganho'), ('Perdido', 1001, 'perdido')) as e(nome, ordem, tipo)
   where not exists (select 1 from public.negocio_etapas x where x.conta_id = p_conta);
$$;
select public.criar_etapas_padrao(id) from public.contas;

-- empresa nova já nasce com as etapas padrão
create or replace function public.conta_nova_etapas()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.criar_etapas_padrao(new.id);
  return new;
end $$;
drop trigger if exists conta_nova_etapas on public.contas;
create trigger conta_nova_etapas after insert on public.contas for each row execute function public.conta_nova_etapas();

-- etapa nova vai para o fim das abertas; no máximo 10; sempre fica pelo menos uma
create or replace function public.negocio_etapas_regras()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' then
    if new.tipo = 'aberta' then
      if (select count(*) from public.negocio_etapas where conta_id = new.conta_id and tipo = 'aberta') >= 10 then
        raise exception 'São no máximo 10 etapas, além de Ganho e Perdido.' using errcode = 'P0001';
      end if;
      if coalesce(new.ordem, 0) <= 0 then
        new.ordem := coalesce((select max(ordem) from public.negocio_etapas where conta_id = new.conta_id and tipo = 'aberta'), 0) + 1;
      end if;
    end if;
    new.nome := btrim(regexp_replace(new.nome, '\s+', ' ', 'g'));
    return new;
  elsif tg_op = 'UPDATE' then
    if new.conta_id <> old.conta_id or new.tipo <> old.tipo then
      raise exception 'etapa não pode mudar de empresa nem de tipo' using errcode = '42501';
    end if;
    new.nome := btrim(regexp_replace(new.nome, '\s+', ' ', 'g'));
    return new;
  else
    if old.tipo = 'aberta' and not exists (select 1 from public.negocio_etapas
                                            where conta_id = old.conta_id and tipo = 'aberta' and id <> old.id)
       and exists (select 1 from public.contas where id = old.conta_id) then
      raise exception 'É preciso ter pelo menos uma etapa antes de Ganho.' using errcode = 'P0001';
    end if;
    return old;
  end if;
end $$;
drop trigger if exists negocio_etapas_regras on public.negocio_etapas;
create trigger negocio_etapas_regras before insert or update or delete on public.negocio_etapas
  for each row execute function public.negocio_etapas_regras();

-- ------------------------------------------------------------------ negócios
create table if not exists public.negocios (
  id              bigint generated always as identity primary key,
  conta_id        bigint not null default public.minha_conta() references public.contas(id) on delete cascade,
  cno             text not null,
  marca_id        bigint not null references public.marcas(id),
  etapa_id        bigint not null references public.negocio_etapas(id),
  responsavel_id  uuid not null references public.perfis(id),
  valor           numeric(14,2),
  previsao        date,
  observacao      text,
  criado_por      uuid default auth.uid(),
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  etapa_desde     timestamptz not null default now(),
  fechado_em      timestamptz,
  constraint negocios_valor_ok check (valor is null or valor >= 0),
  constraint negocios_previsao_ok check (previsao is null or previsao between date '2000-01-01' and date '2100-12-31'),
  constraint negocios_obs_ok check (observacao is null or length(observacao) <= 1000)
);
create unique index if not exists negocios_obra_marca on public.negocios (conta_id, cno, marca_id);
create index if not exists negocios_conta_resp on public.negocios (conta_id, responsavel_id);
create index if not exists negocios_etapa on public.negocios (etapa_id);

-- a obra precisa existir (CNO ou de rua da empresa), como nas outras tabelas de trabalho
drop trigger if exists negocios_obra on public.negocios;
create trigger negocios_obra before insert or update of cno on public.negocios for each row execute function public.conferir_obra();

-- marca e etapa da mesma empresa; datas de etapa e de fechamento; ganho precisa de valor
create or replace function public.negocios_regras()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_tipo     text;
  v_tipo_ant text;
begin
  select tipo into v_tipo from public.negocio_etapas where id = new.etapa_id and conta_id = new.conta_id;
  if v_tipo is null then raise exception 'Etapa inválida.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.marcas where id = new.marca_id and conta_id = new.conta_id) then
    raise exception 'Marca inválida.' using errcode = 'P0001';
  end if;
  if v_tipo = 'ganho' and coalesce(new.valor, 0) <= 0 then
    raise exception 'Informe o valor do negócio para marcar como ganho.' using errcode = 'P0001';
  end if;
  new.observacao := nullif(btrim(coalesce(new.observacao, '')), '');
  if tg_op = 'INSERT' then
    new.criado_em := now(); new.atualizado_em := now(); new.etapa_desde := now();
    new.fechado_em := case when v_tipo = 'aberta' then null else now() end;
    return new;
  end if;
  if new.conta_id <> old.conta_id or new.marca_id <> old.marca_id then
    raise exception 'negócio não pode mudar de empresa nem de marca' using errcode = '42501';
  end if;
  new.criado_em := old.criado_em; new.criado_por := old.criado_por;
  if new.etapa_id <> old.etapa_id then
    select tipo into v_tipo_ant from public.negocio_etapas where id = old.etapa_id;
    new.etapa_desde := now();
    new.fechado_em := case when v_tipo = 'aberta' then null
                           when v_tipo_ant = v_tipo then old.fechado_em else now() end;
  else
    new.etapa_desde := old.etapa_desde; new.fechado_em := old.fechado_em;
  end if;
  if (new.etapa_id, new.valor, new.previsao, new.observacao, new.responsavel_id, new.cno)
     is distinct from (old.etapa_id, old.valor, old.previsao, old.observacao, old.responsavel_id, old.cno) then
    new.atualizado_em := now();
  else
    new.atualizado_em := old.atualizado_em;
  end if;
  return new;
end $$;
drop trigger if exists negocios_regras on public.negocios;
create trigger negocios_regras before insert or update on public.negocios for each row execute function public.negocios_regras();

-- ------------------------------------------------------------------ histórico (as telas entram na C2)
create table if not exists public.negocio_historico (
  id          bigint generated always as identity primary key,
  conta_id    bigint not null references public.contas(id) on delete cascade,
  negocio_id  bigint not null references public.negocios(id) on delete cascade,
  quando      timestamptz not null default now(),
  quem        uuid,
  evento      text not null,
  etapa_de    bigint,
  etapa_para  bigint,
  de          text,
  para        text,
  constraint negocio_historico_evento_ok check (evento in ('criado', 'etapa', 'valor', 'previsao', 'responsavel'))
);
create index if not exists negocio_historico_negocio on public.negocio_historico (negocio_id, quando);

create or replace function public.negocios_historico()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  en text := (select nome from public.negocio_etapas where id = new.etapa_id);
begin
  if tg_op = 'INSERT' then
    insert into public.negocio_historico (conta_id, negocio_id, quem, evento, etapa_para, para)
    values (new.conta_id, new.id, auth.uid(), 'criado', new.etapa_id, en);
    return new;
  end if;
  if new.etapa_id <> old.etapa_id then
    insert into public.negocio_historico (conta_id, negocio_id, quem, evento, etapa_de, etapa_para, de, para)
    values (new.conta_id, new.id, auth.uid(), 'etapa', old.etapa_id, new.etapa_id,
            (select nome from public.negocio_etapas where id = old.etapa_id), en);
  end if;
  if new.valor is distinct from old.valor then
    insert into public.negocio_historico (conta_id, negocio_id, quem, evento, de, para)
    values (new.conta_id, new.id, auth.uid(), 'valor', old.valor::text, new.valor::text);
  end if;
  if new.previsao is distinct from old.previsao then
    insert into public.negocio_historico (conta_id, negocio_id, quem, evento, de, para)
    values (new.conta_id, new.id, auth.uid(), 'previsao', old.previsao::text, new.previsao::text);
  end if;
  if new.responsavel_id <> old.responsavel_id then
    insert into public.negocio_historico (conta_id, negocio_id, quem, evento, de, para)
    values (new.conta_id, new.id, auth.uid(), 'responsavel', old.responsavel_id::text, new.responsavel_id::text);
  end if;
  return new;
end $$;
drop trigger if exists negocios_historico on public.negocios;
create trigger negocios_historico after insert or update on public.negocios for each row execute function public.negocios_historico();

-- ------------------------------------------------------------------ o responsável segue o atendimento da obra
-- obra encaminhada, pescada ou passada para outra pessoa: os negócios em aberto vão junto
create or replace function public.atendimento_leva_negocios()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.negocios set responsavel_id = new.vendedor_id
   where conta_id = new.conta_id and cno = new.cno and fechado_em is null and responsavel_id <> new.vendedor_id;
  return new;
end $$;
drop trigger if exists atendimento_leva_negocios on public.encaminhamentos;
create trigger atendimento_leva_negocios after insert or update of vendedor_id on public.encaminhamentos
  for each row execute function public.atendimento_leva_negocios();

-- o representante não devolve ao radar uma obra com negócio em aberto (o diretor pode tirar e encaminhar de novo)
create or replace function public.devolver_com_negocio()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null and not public.eh_admin()
     and exists (select 1 from public.negocios where conta_id = old.conta_id and cno = old.cno and fechado_em is null) then
    raise exception 'Esta obra tem negócio em aberto. Marque como ganho ou perdido, ou exclua o negócio, antes de devolver.'
      using errcode = 'P0001';
  end if;
  return old;
end $$;
drop trigger if exists devolver_com_negocio on public.encaminhamentos;
create trigger devolver_com_negocio before delete on public.encaminhamentos
  for each row execute function public.devolver_com_negocio();

-- cliente transferido: as obras dele que o dono antigo atendia, a próxima ação e os negócios em aberto vão para o novo dono
create or replace function public.cliente_transferido()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.acompanhamento a set vendedor_id = new.dono_id
    from public.obra_clientes oc
   where oc.conta_id = new.conta_id and oc.cliente_id = new.id and a.conta_id = oc.conta_id and a.cno = oc.cno
     and a.vendedor_id = old.dono_id
     and not exists (select 1 from public.acompanhamento b where b.cno = a.cno and b.vendedor_id = new.dono_id);
  update public.encaminhamentos e set vendedor_id = new.dono_id
    from public.obra_clientes oc
   where oc.conta_id = new.conta_id and oc.cliente_id = new.id and e.conta_id = oc.conta_id and e.cno = oc.cno
     and e.vendedor_id = old.dono_id;
  update public.negocios n set responsavel_id = new.dono_id
    from public.obra_clientes oc
   where oc.conta_id = new.conta_id and oc.cliente_id = new.id and n.conta_id = oc.conta_id and n.cno = oc.cno
     and n.responsavel_id = old.dono_id and n.fechado_em is null;
  return new;
end $$;
drop trigger if exists cliente_transferido on public.clientes;
create trigger cliente_transferido after update of dono_id on public.clientes
  for each row when (old.dono_id is distinct from new.dono_id) execute function public.cliente_transferido();

-- ------------------------------------------------------------------ obra de rua: apagar e juntar levam os negócios
create or replace function public.obras_rua_apagada()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.negocios        where conta_id = old.conta_id and cno = old.cno;
  delete from public.encaminhamentos where conta_id = old.conta_id and cno = old.cno;
  delete from public.acompanhamento  where conta_id = old.conta_id and cno = old.cno;
  delete from public.anotacoes       where conta_id = old.conta_id and cno = old.cno;
  delete from public.obra_clientes   where conta_id = old.conta_id and cno = old.cno;
  return old;
end $$;

create or replace function public.juntar_obra_rua(p_rua text, p_cno text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conta bigint := public.minha_conta();
  v_rua   public.obras_rua;
  v_quem  uuid;
begin
  if auth.uid() is null or v_conta is null then raise exception 'sem acesso' using errcode = '42501'; end if;
  select * into v_rua from public.obras_rua where cno = p_rua and conta_id = v_conta and cno_vinculado is null;
  if not found then raise exception 'obra de rua não encontrada' using errcode = '23503'; end if;
  if not public.eh_admin() and not public.encaminhada_para_mim(p_rua) then
    raise exception 'Só quem está atendendo a obra (ou o diretor) pode juntar.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.obras where cno = p_cno) or not public.obra_na_area(p_cno) then
    raise exception 'Obra do CNO fora da sua área.' using errcode = 'P0001';
  end if;
  select vendedor_id into v_quem from public.encaminhamentos where conta_id = v_conta and cno = p_cno limit 1;
  if v_quem is not null then
    raise exception 'A obra do CNO já está em atendimento por %.', public.nome_de(v_quem) using errcode = 'P0001';
  end if;
  update public.encaminhamentos set cno = p_cno where conta_id = v_conta and cno = p_rua;
  delete from public.acompanhamento a where a.conta_id = v_conta and a.cno = p_cno
     and exists (select 1 from public.acompanhamento b where b.conta_id = v_conta and b.cno = p_rua and b.vendedor_id = a.vendedor_id);
  update public.acompanhamento set cno = p_cno where conta_id = v_conta and cno = p_rua;
  update public.anotacoes set cno = p_cno where conta_id = v_conta and cno = p_rua;
  -- negócios: os da obra de rua passam para a do CNO (se a do CNO já tinha um da mesma marca, fica o da obra de rua)
  delete from public.negocios a where a.conta_id = v_conta and a.cno = p_cno
     and exists (select 1 from public.negocios b where b.conta_id = v_conta and b.cno = p_rua and b.marca_id = a.marca_id);
  update public.negocios set cno = p_cno where conta_id = v_conta and cno = p_rua;
  insert into public.obra_clientes (conta_id, cno, cliente_id, definido_por)
    select v_conta, p_cno, oc.cliente_id, auth.uid() from public.obra_clientes oc where oc.conta_id = v_conta and oc.cno = p_rua
    on conflict (conta_id, cno) do update set cliente_id = excluded.cliente_id, definido_por = excluded.definido_por, definido_em = now();
  delete from public.obra_clientes where conta_id = v_conta and cno = p_rua;
  update public.obras_rua set cno_vinculado = p_cno, vinculado_em = now() where id = v_rua.id;
end $$;

-- ------------------------------------------------------------------ funções do site
-- criar negócio: em obra que está em atendimento; quem cria é quem atende (ou o diretor); começa numa etapa aberta
create or replace function public.criar_negocio(p_cno text, p_marca bigint, p_etapa bigint, p_valor numeric, p_previsao date, p_obs text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conta bigint := public.minha_conta();
  v_resp  uuid;
  v_etapa bigint;
  v_id    bigint;
begin
  if auth.uid() is null or v_conta is null then raise exception 'sem acesso' using errcode = '42501'; end if;
  select vendedor_id into v_resp from public.encaminhamentos where conta_id = v_conta and cno = p_cno limit 1;
  if v_resp is null then
    raise exception 'Pesque ou encaminhe a obra antes de criar um negócio.' using errcode = 'P0001';
  end if;
  if not public.eh_admin() and v_resp <> auth.uid() then
    raise exception 'Só quem atende a obra (ou o diretor) cria negócios nela.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.marcas where id = p_marca and conta_id = v_conta and ativa) then
    raise exception 'Escolha uma marca ativa da empresa.' using errcode = 'P0001';
  end if;
  if p_etapa is null then
    select id into v_etapa from public.negocio_etapas where conta_id = v_conta and tipo = 'aberta' order by ordem, id limit 1;
  else
    select id into v_etapa from public.negocio_etapas where id = p_etapa and conta_id = v_conta and tipo = 'aberta';
  end if;
  if v_etapa is null then raise exception 'Escolha uma etapa em aberto.' using errcode = 'P0001'; end if;
  if exists (select 1 from public.negocios where conta_id = v_conta and cno = p_cno and marca_id = p_marca) then
    raise exception 'Já existe um negócio de % nesta obra.', (select nome from public.marcas where id = p_marca) using errcode = 'P0001';
  end if;
  insert into public.negocios (conta_id, cno, marca_id, etapa_id, responsavel_id, valor, previsao, observacao, criado_por)
  values (v_conta, p_cno, p_marca, v_etapa, v_resp, p_valor, p_previsao, p_obs, auth.uid())
  returning id into v_id;
  return v_id;
end $$;

-- ordem das etapas abertas (só o diretor): a lista vem na ordem nova
create or replace function public.ordenar_etapas(p_ids bigint[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_conta bigint := public.minha_conta();
begin
  if not public.eh_admin() then raise exception 'Só o diretor muda as etapas.' using errcode = 'P0001'; end if;
  update public.negocio_etapas e set ordem = x.pos
    from unnest(p_ids) with ordinality as x(id, pos)
   where e.id = x.id and e.conta_id = v_conta and e.tipo = 'aberta';
end $$;

-- excluir etapa aberta (só o diretor); os negócios dela vão para outra etapa aberta
create or replace function public.excluir_etapa(p_id bigint, p_destino bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conta bigint := public.minha_conta();
  v_n     integer;
begin
  if not public.eh_admin() then raise exception 'Só o diretor muda as etapas.' using errcode = 'P0001'; end if;
  if not exists (select 1 from public.negocio_etapas where id = p_id and conta_id = v_conta and tipo = 'aberta') then
    raise exception 'Etapa não encontrada.' using errcode = 'P0001';
  end if;
  select count(*) into v_n from public.negocios where etapa_id = p_id;
  if v_n > 0 then
    if p_destino is null or p_destino = p_id
       or not exists (select 1 from public.negocio_etapas where id = p_destino and conta_id = v_conta and tipo = 'aberta') then
      raise exception 'Esta etapa tem negócios: escolha para qual etapa eles vão.' using errcode = 'P0001';
    end if;
    update public.negocios set etapa_id = p_destino where etapa_id = p_id;
  end if;
  delete from public.negocio_etapas where id = p_id;
end $$;

-- ------------------------------------------------------------------ regras de acesso
alter table public.negocio_etapas    enable row level security;
alter table public.negocios          enable row level security;
alter table public.negocio_historico enable row level security;

drop policy if exists etapas_ler on public.negocio_etapas;
create policy etapas_ler on public.negocio_etapas for select to authenticated
  using (conta_id = (select public.minha_conta()));
drop policy if exists etapas_diretor_insere on public.negocio_etapas;
create policy etapas_diretor_insere on public.negocio_etapas for insert to authenticated
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta()) and tipo = 'aberta');
drop policy if exists etapas_diretor_altera on public.negocio_etapas;
create policy etapas_diretor_altera on public.negocio_etapas for update to authenticated
  using ((select public.eh_admin()) and conta_id = (select public.minha_conta()) and tipo = 'aberta')
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta()) and tipo = 'aberta');

-- negócios: o diretor vê e mexe em todos da empresa; o representante, nos que são dele
drop policy if exists negocios_ler on public.negocios;
create policy negocios_ler on public.negocios for select to authenticated
  using (conta_id = (select public.minha_conta()) and ((select public.eh_admin()) or responsavel_id = auth.uid()));
drop policy if exists negocios_altera on public.negocios;
create policy negocios_altera on public.negocios for update to authenticated
  using (conta_id = (select public.minha_conta()) and ((select public.eh_admin()) or responsavel_id = auth.uid()))
  with check (conta_id = (select public.minha_conta()) and ((select public.eh_admin()) or responsavel_id = auth.uid()));
-- excluir: o diretor qualquer um; o representante só os dele ainda em aberto
drop policy if exists negocios_remove on public.negocios;
create policy negocios_remove on public.negocios for delete to authenticated
  using (conta_id = (select public.minha_conta())
         and ((select public.eh_admin()) or (responsavel_id = auth.uid() and fechado_em is null)));

-- histórico: quem vê o negócio vê o histórico dele
drop policy if exists negocio_historico_ler on public.negocio_historico;
create policy negocio_historico_ler on public.negocio_historico for select to authenticated
  using (conta_id = (select public.minha_conta()) and exists (select 1 from public.negocios n where n.id = negocio_historico.negocio_id));

-- ------------------------------------------------------------------ permissões
-- criar negócio só pela função; empresa, obra, marca, responsável e datas não se mudam direto
revoke all on public.negocio_etapas, public.negocios, public.negocio_historico from public;
do $$
declare f text;
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.negocio_etapas, public.negocios, public.negocio_historico from anon, authenticated';
    execute 'grant select on public.negocio_etapas, public.negocios, public.negocio_historico to authenticated';
    execute 'grant insert (nome, ordem) on public.negocio_etapas to authenticated';
    execute 'grant update (nome) on public.negocio_etapas to authenticated';
    execute 'grant update (etapa_id, valor, previsao, observacao) on public.negocios to authenticated';
    execute 'grant delete on public.negocios to authenticated';
  end if;
  foreach f in array array['criar_etapas_padrao(bigint)', 'conta_nova_etapas()', 'negocio_etapas_regras()', 'negocios_regras()',
                           'negocios_historico()', 'atendimento_leva_negocios()', 'devolver_com_negocio()', 'cliente_transferido()'] loop
    execute format('revoke execute on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke execute on function public.%s from anon, authenticated', f); end if;
  end loop;
  foreach f in array array['criar_negocio(text, bigint, bigint, numeric, date, text)', 'ordenar_etapas(bigint[])',
                           'excluir_etapa(bigint, bigint)'] loop
    execute format('revoke execute on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke execute on function public.%s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('grant execute on function public.%s to authenticated', f); end if;
  end loop;
end $$;
