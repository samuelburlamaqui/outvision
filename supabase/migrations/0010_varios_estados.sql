-- 0010: preparar o sistema para vários estados (A3).
--
-- - A carga passa a trazer as obras de todos os estados que alguma empresa ativa contratou
--   (ver .github/workflows/atualizar-obras.yml). O banco só guarda esses estados.
-- - O histórico de cada construtora (obras no total, ativas, primeira e última) fica separado por
--   estado (empresas_uf). Cada empresa assinante vê a soma só dos estados da área dela
--   (visão empresas_resumo, que o site usa no lugar de empresas).
-- - Insights (mercado) devolve também o estado de cada cidade e aceita filtrar por estado.
-- - Cria a "Conta de teste (Amapá)", com área = Amapá, para testar dois estados com dados reais.
--   Ela começa sem ninguém; o admin da plataforma pode cadastrar o diretor dela pelo site.

-- ------------------------------------------------------------------ estados da minha conta
-- (inclui os estados das áreas por município)
create or replace function public.ufs_da_conta()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select distinct uf from public.conta_areas where conta_id = public.minha_conta();
$$;

-- ------------------------------------------------------------------ histórico das empresas por estado
create table if not exists public.empresas_uf (
  cnpj_basico    text not null references public.empresas (cnpj_basico) on delete cascade,
  uf             text not null check (uf ~ '^[A-Z]{2}$'),
  obras_total    integer not null default 0,
  obras_ativas   integer not null default 0,
  primeira_obra  date,
  ultima_obra    date,
  primary key (cnpj_basico, uf)
);
create index if not exists empresas_uf_uf_idx on public.empresas_uf (uf);

-- até hoje só um estado foi carregado: o histórico que já existe é desse estado
insert into public.empresas_uf (cnpj_basico, uf, obras_total, obras_ativas, primeira_obra, ultima_obra)
select e.cnpj_basico, (select min(uf) from public.obras), coalesce(e.obras_total, 0), coalesce(e.obras_ativas, 0), e.primeira_obra, e.ultima_obra
  from public.empresas e
 where not exists (select 1 from public.empresas_uf)
   and (select count(distinct uf) from public.obras) = 1
on conflict do nothing;

alter table public.empresas_uf enable row level security;
drop policy if exists empresas_uf_ler on public.empresas_uf;
create policy empresas_uf_ler on public.empresas_uf for select to authenticated
  using (uf in (select public.ufs_da_conta()) and cnpj_basico in (select oe.cnpj_basico from public.obra_empresas oe));

create or replace view public.empresas_resumo with (security_invoker = true) as
select e.cnpj_basico, e.nome, e.cnpjs,
       coalesce(sum(u.obras_total), 0)::integer  as obras_total,
       coalesce(sum(u.obras_ativas), 0)::integer as obras_ativas,
       min(u.primeira_obra) as primeira_obra,
       max(u.ultima_obra)   as ultima_obra
  from public.empresas e
  left join public.empresas_uf u on u.cnpj_basico = e.cnpj_basico
 group by e.cnpj_basico, e.nome, e.cnpjs;

-- ------------------------------------------------------------------ mercado (Insights) com o estado
drop function if exists public.mercado_por_tipo(date, text);
drop function if exists public.mercado_por_tipo(date, text, text);
create function public.mercado_por_tipo(p_desde date, p_municipio text default null, p_uf text default null)
returns table (mes date, tipo text, infra boolean, obras integer, m2 numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select date_trunc('month', o.data_inicio)::date,
         coalesce(o.destinacao, 'Sem área informada'),
         (o.motivo_infra is not null or o.destinacao is null),
         count(*)::integer,
         round(sum(least(coalesce(o.area_principal, 0), 300000)))
  from public.obras o
  where public.eh_admin()
    and o.data_inicio >= p_desde and o.data_inicio <= current_date
    and coalesce(o.categoria, '') <> 'Existente'
    and (p_municipio is null or o.municipio = p_municipio)
    and (p_uf is null or o.uf = p_uf)
  group by 1, 2, 3
  order by 1, 2, 3;
$$;

drop function if exists public.mercado_por_cidade(date, text);
create function public.mercado_por_cidade(p_desde date, p_tipo text default null)
returns table (trimestre date, uf text, municipio text, infra boolean, obras integer, m2 numeric)
language sql
stable
security invoker
set search_path = public
as $$
  select date_trunc('quarter', o.data_inicio)::date,
         o.uf,
         o.municipio,
         (o.motivo_infra is not null or o.destinacao is null),
         count(*)::integer,
         round(sum(least(coalesce(o.area_principal, 0), 300000)))
  from public.obras o
  where public.eh_admin()
    and o.data_inicio >= p_desde and o.data_inicio <= current_date
    and coalesce(o.categoria, '') <> 'Existente'
    and (p_tipo is null or coalesce(o.destinacao, 'Sem área informada') = p_tipo)
  group by 1, 2, 3, 4
  order by 1, 2, 3, 4;
$$;

-- ------------------------------------------------------------------ conta de teste do Amapá
insert into public.contas (nome)
select 'Conta de teste (Amapá)' where not exists (select 1 from public.contas where nome = 'Conta de teste (Amapá)');
insert into public.conta_areas (conta_id, uf)
select c.id, 'AP' from public.contas c
 where c.nome = 'Conta de teste (Amapá)'
   and not exists (select 1 from public.conta_areas a where a.conta_id = c.id);

-- ------------------------------------------------------------------ permissões
revoke all on public.empresas_uf, public.empresas_resumo from public;
revoke all on function public.ufs_da_conta() from public;
revoke all on function public.mercado_por_tipo(date, text, text), public.mercado_por_cidade(date, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.empresas_uf, public.empresas_resumo from anon, authenticated';
    execute 'grant select on public.empresas_uf, public.empresas_resumo to authenticated';
    execute 'revoke all on function public.ufs_da_conta() from anon';
    execute 'grant execute on function public.ufs_da_conta() to authenticated';
    execute 'revoke all on function public.mercado_por_tipo(date, text, text), public.mercado_por_cidade(date, text) from anon';
    execute 'grant execute on function public.mercado_por_tipo(date, text, text), public.mercado_por_cidade(date, text) to authenticated';
  end if;
end $$;
