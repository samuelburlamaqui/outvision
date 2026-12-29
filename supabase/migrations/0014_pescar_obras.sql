-- B3: pescar obra, obra de rua e cliente de cada obra.
--
-- * O representante passa a ver o radar da sua área (antes via só as obras encaminhadas a ele)
--   e "pesca" uma obra livre, escolhendo o cliente dela. Dentro da empresa a obra fica só com ele.
-- * Obra de um cliente que já tem responsável fica com esse responsável: outro representante não
--   pesca; o diretor pode encaminhar para quem quiser.
-- * Todos da empresa veem quem está atendendo cada obra ("em atendimento por …"), sem ver etapas,
--   anotações ou valores dos colegas.
-- * Obra de rua: obra que ainda não está no CNO, cadastrada pela empresa. Usa o mesmo código das
--   obras do CNO com um "R" na frente (R1, R2…), para servir às mesmas etapas, anotações e quadro.
--   Quando a obra aparecer no CNO, dá para juntar as duas: o atendimento passa para a obra do CNO.
-- Pode rodar de novo sem estragar nada.

-- ------------------------------------------------------------------ prazo típico (igual a pipeline/regras.py)
create or replace function public.duracao_meses(p_destinacao text, p_area numeric, p_categoria text)
returns numeric
language sql
immutable
set search_path = public
as $$
  select round((case
      when p_destinacao = 'Galpão industrial' then case when coalesce(p_area, 0) < 2000 then 6 when p_area < 10000 then 9 else 12 end
      when p_destinacao = 'Comercial salas e lojas' then case when coalesce(p_area, 0) < 2000 then 10 when p_area < 5000 then 14 when p_area < 15000 then 20 else 26 end
      when p_destinacao = 'Residencial multifamiliar' then case when coalesce(p_area, 0) < 2000 then 14 when p_area < 5000 then 20 when p_area < 15000 then 28 else 36 end
      when p_destinacao = 'Residencial unifamiliar' then case when coalesce(p_area, 0) < 2000 then 12 else 18 end
      when p_destinacao in ('Conjunto habitacional popular', 'Casa popular') then case when coalesce(p_area, 0) < 5000 then 14 when p_area < 20000 then 20 else 26 end
      when p_destinacao = 'Edifício de Garagens' then case when coalesce(p_area, 0) < 5000 then 12 else 18 end
      else 12 end)
    * (case p_categoria when 'Reforma' then 0.6 when 'Acréscimo' then 0.8 else 1 end), 1);
$$;

-- ------------------------------------------------------------------ obras de rua
create table if not exists public.obras_rua (
  id              bigint generated always as identity primary key,
  cno             text not null unique,                       -- 'R' || id, preenchido ao gravar
  conta_id        bigint not null references public.contas (id) on delete cascade,
  nome            text not null,
  destinacao      text,
  categoria       text not null default 'Obra Nova',
  area_principal  numeric(12, 2),
  data_inicio     date,
  inicio_estimado boolean not null default false,             -- data calculada pela fase vista na rua
  prazo_meses     numeric(5, 1),
  cep             text,
  logradouro      text,
  numero          text,
  complemento     text,
  bairro          text,
  municipio       text not null,
  uf              text not null,
  observacao      text,
  cno_vinculado   text references public.obras (cno) on delete set null,  -- juntada a esta obra do CNO
  vinculado_em    timestamptz,
  criado_por      uuid references public.perfis (id) on delete set null,
  criado_em       timestamptz not null default now(),
  atualizado_em   timestamptz not null default now(),
  constraint obras_rua_nome_ok check (length(nome) between 2 and 200),
  constraint obras_rua_dest_ok check (destinacao is null or destinacao in ('Residencial unifamiliar', 'Residencial multifamiliar',
    'Comercial salas e lojas', 'Galpão industrial', 'Casa popular', 'Conjunto habitacional popular', 'Edifício de Garagens')),
  constraint obras_rua_cat_ok check (categoria in ('Obra Nova', 'Acréscimo', 'Reforma')),
  constraint obras_rua_area_ok check (area_principal is null or (area_principal > 0 and area_principal < 10000000)),
  constraint obras_rua_inicio_ok check (data_inicio is null or data_inicio between date '2000-01-01' and date '2100-01-01'),
  constraint obras_rua_cep_ok check (cep is null or cep ~ '^[0-9]{8}$'),
  constraint obras_rua_textos_ok check (coalesce(length(logradouro), 0) <= 200 and coalesce(length(numero), 0) <= 20
    and coalesce(length(complemento), 0) <= 120 and coalesce(length(bairro), 0) <= 120 and length(municipio) between 2 and 120
    and coalesce(length(observacao), 0) <= 2000),
  constraint obras_rua_uf_ok check (uf ~ '^[A-Z]{2}$')
);
create index if not exists obras_rua_conta_idx on public.obras_rua (conta_id);

-- ------------------------------------------------------------------ cliente de cada obra (CNO ou de rua), por empresa
create table if not exists public.obra_clientes (
  conta_id      bigint not null references public.contas (id) on delete cascade,
  cno           text not null,
  cliente_id    bigint not null references public.clientes (id) on delete restrict,
  definido_por  uuid references public.perfis (id) on delete set null,
  definido_em   timestamptz not null default now(),
  primary key (conta_id, cno)
);
create index if not exists obra_clientes_cliente_idx on public.obra_clientes (cliente_id);

-- ------------------------------------------------------------------ a obra existe? (CNO ou de rua da mesma empresa)
-- etapas, anotações e encaminhamentos deixam de exigir obra do CNO; esta checagem faz o papel da ligação antiga
create or replace function public.conferir_obra()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from public.obras where cno = new.cno)
     and not exists (select 1 from public.obras_rua r where r.cno = new.cno and r.conta_id = new.conta_id) then
    raise exception 'obra não encontrada' using errcode = '23503';
  end if;
  return new;
end $$;
revoke execute on function public.conferir_obra() from public;

alter table public.encaminhamentos drop constraint if exists encaminhamentos_cno_fkey;
alter table public.acompanhamento  drop constraint if exists acompanhamento_cno_fkey;
alter table public.anotacoes       drop constraint if exists anotacoes_cno_fkey;
do $$
declare t text;
begin
  foreach t in array array['encaminhamentos', 'acompanhamento', 'anotacoes', 'obra_clientes'] loop
    execute format('drop trigger if exists %I on public.%I', t || '_obra', t);
    execute format('create trigger %I before insert or update of cno on public.%I for each row execute function public.conferir_obra()', t || '_obra', t);
  end loop;
end $$;

-- obra de rua apagada leva junto o atendimento, as etapas, as anotações e o cliente dela
create or replace function public.obras_rua_apagada()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.encaminhamentos where conta_id = old.conta_id and cno = old.cno;
  delete from public.acompanhamento  where conta_id = old.conta_id and cno = old.cno;
  delete from public.anotacoes       where conta_id = old.conta_id and cno = old.cno;
  delete from public.obra_clientes   where conta_id = old.conta_id and cno = old.cno;
  return old;
end $$;
revoke execute on function public.obras_rua_apagada() from public;
drop trigger if exists obras_rua_apagada on public.obras_rua;
create trigger obras_rua_apagada after delete on public.obras_rua for each row execute function public.obras_rua_apagada();

-- ------------------------------------------------------------------ funções de apoio
-- a obra está na minha área? (CNO: estados ou municípios da minha empresa e meus; de rua: da minha empresa, num estado que vejo)
create or replace function public.obra_na_area(p_cno text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.obras o
                  where o.cno = p_cno and (o.uf in (select public.minhas_ufs()) or o.cod_municipio in (select public.meus_municipios())))
      or exists (select 1 from public.obras_rua r
                  where r.cno = p_cno and r.conta_id = public.minha_conta() and public.pessoa_ve_uf(auth.uid(), r.uf));
$$;

create or replace function public.uf_da_obra(p_cno text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce((select uf from public.obras where cno = p_cno),
                  (select uf from public.obras_rua where cno = p_cno and conta_id = public.minha_conta()));
$$;

-- quem (fora eu) é responsável por algum cliente ligado a esta obra: pelo cliente escolhido para ela
-- ou por uma das empresas dela no CNO. Usado na regra "obra de cliente com dono fica com o dono".
create or replace function public.dono_de_cliente_da_obra(p_cno text)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.dono_id from public.clientes c
   where c.conta_id = public.minha_conta() and c.dono_id <> auth.uid()
     and (c.id in (select oc.cliente_id from public.obra_clientes oc where oc.conta_id = c.conta_id and oc.cno = p_cno)
          or c.cnpj_basico in (select oe.cnpj_basico from public.obra_empresas oe where oe.cno = p_cno))
   order by c.id limit 1;
$$;

-- cliente de cada obra da minha empresa, com o nome e o responsável (todos da empresa veem o nome do cliente
-- das obras; contatos e dados do cliente continuam só com quem pode ver o cliente)
create or replace function public.clientes_das_obras()
returns table (cno text, cliente_id bigint, cliente_nome text, dono_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select oc.cno, c.id, coalesce(c.nome_fantasia, c.razao_social), c.dono_id
    from public.obra_clientes oc join public.clientes c on c.id = oc.cliente_id
   where oc.conta_id = public.minha_conta();
$$;

-- clientes da empresa que têm responsável, por raiz de CNPJ (para o radar avisar "cliente de …" antes de pescar)
create or replace function public.clientes_com_dono()
returns table (cnpj_basico text, dono_id uuid)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (c.cnpj_basico) c.cnpj_basico, c.dono_id from public.clientes c
   where c.conta_id = public.minha_conta() order by c.cnpj_basico, c.id;
$$;

-- o cliente pode ser escolhido por mim para uma obra? (diretor: qualquer um da empresa; representante: os dele)
create or replace function public.posso_usar_cliente(p_cliente_id bigint)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.clientes c
                  where c.id = p_cliente_id and c.conta_id = public.minha_conta()
                    and (public.eh_admin() or c.dono_id = auth.uid()));
$$;

create or replace function public.nome_de(p_perfil uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(btrim(nome), ''), 'outra pessoa') from public.perfis where id = p_perfil;
$$;

-- ------------------------------------------------------------------ pescar obra
create or replace function public.pescar_obra(p_cno text, p_cliente_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conta bigint := public.minha_conta();
  v_quem  uuid;
  v_dono  uuid;
begin
  if auth.uid() is null or v_conta is null then
    raise exception 'sem acesso' using errcode = '42501';
  end if;
  if not public.obra_na_area(p_cno) then
    raise exception 'Esta obra não está na sua área.' using errcode = 'P0001';
  end if;
  select vendedor_id into v_quem from public.encaminhamentos where conta_id = v_conta and cno = p_cno limit 1;
  if v_quem is not null then
    raise exception 'Esta obra já está em atendimento por %.', public.nome_de(v_quem) using errcode = 'P0001';
  end if;
  if p_cliente_id is null or not public.posso_usar_cliente(p_cliente_id) then
    raise exception 'Escolha um dos seus clientes para esta obra.' using errcode = 'P0001';
  end if;
  if not public.eh_admin() then
    v_dono := public.dono_de_cliente_da_obra(p_cno);
    if v_dono is not null then
      raise exception 'Esta obra é de um cliente de %. Fale com o diretor.', public.nome_de(v_dono) using errcode = 'P0001';
    end if;
  end if;
  insert into public.encaminhamentos (cno, vendedor_id, encaminhado_por, conta_id) values (p_cno, auth.uid(), auth.uid(), v_conta);
  insert into public.obra_clientes (conta_id, cno, cliente_id, definido_por) values (v_conta, p_cno, p_cliente_id, auth.uid())
    on conflict (conta_id, cno) do update set cliente_id = excluded.cliente_id, definido_por = excluded.definido_por, definido_em = now();
end $$;

-- ------------------------------------------------------------------ cliente da obra (definir ou trocar)
-- diretor: qualquer obra da área; representante: as obras que ele está atendendo, com um cliente dele
create or replace function public.definir_cliente_obra(p_cno text, p_cliente_id bigint)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare v_conta bigint := public.minha_conta();
begin
  if auth.uid() is null or v_conta is null or not public.obra_na_area(p_cno) then
    raise exception 'sem acesso' using errcode = '42501';
  end if;
  if not public.eh_admin() and not public.encaminhada_para_mim(p_cno) then
    raise exception 'Só quem está atendendo a obra (ou o diretor) muda o cliente dela.' using errcode = 'P0001';
  end if;
  if p_cliente_id is null then
    if exists (select 1 from public.obras_rua where cno = p_cno and conta_id = v_conta) then
      raise exception 'Obra de rua precisa ter cliente.' using errcode = 'P0001';
    end if;
    delete from public.obra_clientes where conta_id = v_conta and cno = p_cno;
    return;
  end if;
  if not public.posso_usar_cliente(p_cliente_id) then
    raise exception 'Escolha um dos seus clientes para esta obra.' using errcode = 'P0001';
  end if;
  insert into public.obra_clientes (conta_id, cno, cliente_id, definido_por) values (v_conta, p_cno, p_cliente_id, auth.uid())
    on conflict (conta_id, cno) do update set cliente_id = excluded.cliente_id, definido_por = excluded.definido_por, definido_em = now();
end $$;

-- quando o diretor encaminha uma obra sem cliente, liga sozinho o cliente da empresa que for
-- a responsável pela obra no CNO (ou, na falta dela, outra empresa da obra que já seja cliente)
create or replace function public.encaminhada_liga_cliente()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare v_cli bigint;
begin
  if exists (select 1 from public.obra_clientes where conta_id = new.conta_id and cno = new.cno) then return new; end if;
  select c.id into v_cli
    from public.obra_empresas oe join public.clientes c on c.conta_id = new.conta_id and c.cnpj_basico = oe.cnpj_basico
   where oe.cno = new.cno
   order by (oe.papel = 'responsavel') desc, (oe.qualificacao = '0053') desc, c.id
   limit 1;
  if v_cli is not null then
    insert into public.obra_clientes (conta_id, cno, cliente_id, definido_por) values (new.conta_id, new.cno, v_cli, new.encaminhado_por)
      on conflict do nothing;
  end if;
  return new;
end $$;
revoke execute on function public.encaminhada_liga_cliente() from public;
drop trigger if exists encaminhada_liga_cliente on public.encaminhamentos;
create trigger encaminhada_liga_cliente after insert on public.encaminhamentos for each row execute function public.encaminhada_liga_cliente();

-- ------------------------------------------------------------------ cadastrar ou editar obra de rua
-- p_id nulo: cadastra (e quem cadastra já fica atendendo a obra); com p_id: edita (diretor ou quem atende)
create or replace function public.salvar_obra_rua(p_id bigint, p jsonb)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conta bigint := public.minha_conta();
  v_cli   bigint := nullif(p ->> 'cliente_id', '')::bigint;
  v_uf    text := upper(btrim(coalesce(p ->> 'uf', '')));
  v_dest  text := nullif(btrim(coalesce(p ->> 'destinacao', '')), '');
  v_cat   text := coalesce(nullif(btrim(coalesce(p ->> 'categoria', '')), ''), 'Obra Nova');
  v_area  numeric := nullif(p ->> 'area_principal', '')::numeric;
  v_nome  text;
  v_mun   text;
  v_id    bigint;
  v_ant   public.obras_rua;
  v_cno   text;
begin
  if auth.uid() is null or v_conta is null then
    raise exception 'sem acesso' using errcode = '42501';
  end if;
  if not public.pessoa_ve_uf(auth.uid(), v_uf) then
    raise exception 'Escolha um estado da sua área.' using errcode = 'P0001';
  end if;
  if v_cli is null or not public.posso_usar_cliente(v_cli) then
    raise exception 'Escolha um dos seus clientes para esta obra.' using errcode = 'P0001';
  end if;
  if p_id is not null then
    select * into v_ant from public.obras_rua where id = p_id and conta_id = v_conta;
    if not found then raise exception 'obra não encontrada' using errcode = '23503'; end if;
    if not public.eh_admin() and not public.encaminhada_para_mim(v_ant.cno) then
      raise exception 'Só quem está atendendo a obra (ou o diretor) pode mudar o cadastro dela.' using errcode = 'P0001';
    end if;
  end if;
  v_nome := btrim(regexp_replace(coalesce(p ->> 'nome', ''), '\s+', ' ', 'g'));
  v_mun  := btrim(regexp_replace(coalesce(p ->> 'municipio', ''), '\s+', ' ', 'g'));
  if p_id is null then
    v_id := nextval(pg_get_serial_sequence('public.obras_rua', 'id'));
    v_cno := 'R' || v_id::text;
    insert into public.obras_rua
      (id, cno, conta_id, nome, destinacao, categoria, area_principal, data_inicio, inicio_estimado, prazo_meses,
       cep, logradouro, numero, complemento, bairro, municipio, uf, observacao, criado_por)
    overriding system value values (v_id, v_cno, v_conta, v_nome, v_dest, v_cat, v_area, nullif(p ->> 'data_inicio', '')::date,
            coalesce((p ->> 'inicio_estimado')::boolean, false), public.duracao_meses(v_dest, v_area, v_cat),
            nullif(regexp_replace(coalesce(p ->> 'cep', ''), '\D', '', 'g'), ''), nullif(btrim(coalesce(p ->> 'logradouro', '')), ''),
            nullif(btrim(coalesce(p ->> 'numero', '')), ''), nullif(btrim(coalesce(p ->> 'complemento', '')), ''),
            nullif(btrim(coalesce(p ->> 'bairro', '')), ''), v_mun, v_uf, nullif(btrim(coalesce(p ->> 'observacao', '')), ''), auth.uid());
  else
    update public.obras_rua set
        nome            = v_nome,
        destinacao      = v_dest,
        categoria       = v_cat,
        area_principal  = v_area,
        data_inicio     = nullif(p ->> 'data_inicio', '')::date,
        inicio_estimado = coalesce((p ->> 'inicio_estimado')::boolean, false),
        prazo_meses     = public.duracao_meses(v_dest, v_area, v_cat),
        cep             = nullif(regexp_replace(coalesce(p ->> 'cep', ''), '\D', '', 'g'), ''),
        logradouro      = nullif(btrim(coalesce(p ->> 'logradouro', '')), ''),
        numero          = nullif(btrim(coalesce(p ->> 'numero', '')), ''),
        complemento     = nullif(btrim(coalesce(p ->> 'complemento', '')), ''),
        bairro          = nullif(btrim(coalesce(p ->> 'bairro', '')), ''),
        municipio       = v_mun,
        uf              = v_uf,
        observacao      = nullif(btrim(coalesce(p ->> 'observacao', '')), ''),
        atualizado_em   = now()
     where id = p_id
    returning cno into v_cno;
  end if;
  if v_ant.id is null then
    insert into public.encaminhamentos (cno, vendedor_id, encaminhado_por, conta_id) values (v_cno, auth.uid(), auth.uid(), v_conta);
  end if;
  insert into public.obra_clientes (conta_id, cno, cliente_id, definido_por) values (v_conta, v_cno, v_cli, auth.uid())
    on conflict (conta_id, cno) do update set cliente_id = excluded.cliente_id, definido_por = excluded.definido_por, definido_em = now()
    where public.obra_clientes.cliente_id is distinct from excluded.cliente_id;
  return v_cno;
end $$;

-- ------------------------------------------------------------------ juntar obra de rua com a obra do CNO
-- o atendimento, as etapas, as anotações e o cliente passam para a obra do CNO; a obra de rua fica guardada como "juntada"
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
  insert into public.obra_clientes (conta_id, cno, cliente_id, definido_por)
    select v_conta, p_cno, oc.cliente_id, auth.uid() from public.obra_clientes oc where oc.conta_id = v_conta and oc.cno = p_rua
    on conflict (conta_id, cno) do update set cliente_id = excluded.cliente_id, definido_por = excluded.definido_por, definido_em = now();
  delete from public.obra_clientes where conta_id = v_conta and cno = p_rua;
  update public.obras_rua set cno_vinculado = p_cno, vinculado_em = now() where id = v_rua.id;
end $$;

-- ------------------------------------------------------------------ regras de acesso
alter table public.obras_rua     enable row level security;
alter table public.obra_clientes enable row level security;

-- obras do CNO: todos veem as da área (o representante passa a ver o radar para poder pescar)
drop policy if exists obras_ler on public.obras;
create policy obras_ler on public.obras for select to authenticated
  using (uf in (select public.minhas_ufs()) or cod_municipio in (select public.meus_municipios()));

-- obras de rua: da empresa, nos estados que a pessoa vê; apaga o diretor ou quem cadastrou e ainda atende
drop policy if exists obras_rua_ler on public.obras_rua;
create policy obras_rua_ler on public.obras_rua for select to authenticated
  using (conta_id = (select public.minha_conta()) and public.pessoa_ve_uf(auth.uid(), uf));
drop policy if exists obras_rua_remove on public.obras_rua;
create policy obras_rua_remove on public.obras_rua for delete to authenticated
  using (conta_id = (select public.minha_conta())
         and ((select public.eh_admin()) or (criado_por = auth.uid() and public.encaminhada_para_mim(cno))));

-- cliente das obras: todos da empresa leem a ligação; gravar só pelas funções acima
drop policy if exists obra_clientes_ler on public.obra_clientes;
create policy obra_clientes_ler on public.obra_clientes for select to authenticated
  using (conta_id = (select public.minha_conta()));

-- quem atende cada obra: todos da empresa veem (para o aviso "em atendimento por …")
drop policy if exists enc_ler on public.encaminhamentos;
create policy enc_ler on public.encaminhamentos for select to authenticated
  using (conta_id = (select public.minha_conta()));
-- encaminhar: obra da área do diretor, para alguém que veja o estado dela
drop policy if exists enc_admin_insere on public.encaminhamentos;
create policy enc_admin_insere on public.encaminhamentos for insert to authenticated
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta())
              and exists (select 1 from public.perfis p where p.id = vendedor_id and p.conta_id = encaminhamentos.conta_id and p.ativo)
              and public.obra_na_area(cno) and public.pessoa_ve_uf(vendedor_id, public.uf_da_obra(cno)));
-- devolver: o representante solta uma obra que ele mesmo pescou (as encaminhadas pelo diretor, só o diretor tira)
drop policy if exists enc_devolve on public.encaminhamentos;
create policy enc_devolve on public.encaminhamentos for delete to authenticated
  using (conta_id = (select public.minha_conta()) and vendedor_id = auth.uid() and encaminhado_por = auth.uid());

-- anotações: o diretor escreve em qualquer obra da área
drop policy if exists anot_insere on public.anotacoes;
create policy anot_insere on public.anotacoes for insert to authenticated
  with check (autor_id = auth.uid() and conta_id = (select public.minha_conta())
              and (((select public.eh_admin()) and public.obra_na_area(cno)) or public.encaminhada_para_mim(cno)));

-- ------------------------------------------------------------------ permissões
revoke all on public.obras_rua, public.obra_clientes from anon;
grant select, delete on public.obras_rua to authenticated;
grant select on public.obra_clientes to authenticated;
do $$
declare f text;
begin
  foreach f in array array['obra_na_area(text)', 'uf_da_obra(text)', 'dono_de_cliente_da_obra(text)', 'clientes_das_obras()',
                           'clientes_com_dono()', 'posso_usar_cliente(bigint)', 'nome_de(uuid)', 'pescar_obra(text, bigint)',
                           'definir_cliente_obra(text, bigint)', 'salvar_obra_rua(bigint, jsonb)', 'juntar_obra_rua(text, text)'] loop
    execute format('revoke execute on function public.%s from public', f);
    if exists (select 1 from pg_roles where rolname = 'anon') then execute format('revoke execute on function public.%s from anon', f); end if;
    if exists (select 1 from pg_roles where rolname = 'authenticated') then execute format('grant execute on function public.%s to authenticated', f); end if;
  end loop;
end $$;
