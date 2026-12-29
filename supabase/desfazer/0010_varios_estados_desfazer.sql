-- Desfaz a 0010 (vários estados): volta às funções de mercado da 0004/0008, tira o histórico por
-- estado e a conta de teste do Amapá (com as obras do Amapá, se já tiverem sido carregadas).
-- Rodar ANTES do desfazer da 0009 e da 0008.
-- Atenção: o site da v1.0 lê a tabela empresas; o site da A3 lê a visão empresas_resumo.
begin;

-- obras de estados que nenhuma outra empresa contratou (ex.: o Amapá da conta de teste)
delete from public.obra_empresas oe using public.obras o
 where o.cno = oe.cno and o.uf not in (select a.uf from public.conta_areas a join public.contas c on c.id = a.conta_id
                                          where c.nome <> 'Conta de teste (Amapá)');
delete from public.obras o
 where o.uf not in (select a.uf from public.conta_areas a join public.contas c on c.id = a.conta_id where c.nome <> 'Conta de teste (Amapá)');
delete from public.empresas e where not exists (select 1 from public.obra_empresas oe where oe.cnpj_basico = e.cnpj_basico);

-- conta de teste (só se não tiver ninguém nem trabalho dentro)
delete from public.contas c
 where c.nome = 'Conta de teste (Amapá)'
   and not exists (select 1 from public.perfis p where p.conta_id = c.id)
   and not exists (select 1 from public.encaminhamentos x where x.conta_id = c.id)
   and not exists (select 1 from public.importacoes x where x.conta_id = c.id);

drop view if exists public.empresas_resumo;
drop table if exists public.empresas_uf;
drop function if exists public.ufs_da_conta();

drop function if exists public.mercado_por_tipo(date, text, text);
create function public.mercado_por_tipo(p_desde date, p_municipio text default null)
returns table (mes date, tipo text, infra boolean, obras integer, m2 numeric)
language sql stable security invoker set search_path = public as $$
  select date_trunc('month', o.data_inicio)::date, coalesce(o.destinacao, 'Sem área informada'),
         (o.motivo_infra is not null or o.destinacao is null), count(*)::integer,
         round(sum(least(coalesce(o.area_principal, 0), 300000)))
  from public.obras o
  where public.eh_admin() and o.data_inicio >= p_desde and o.data_inicio <= current_date
    and coalesce(o.categoria, '') <> 'Existente' and (p_municipio is null or o.municipio = p_municipio)
  group by 1, 2, 3 order by 1, 2, 3;
$$;
drop function if exists public.mercado_por_cidade(date, text);
create function public.mercado_por_cidade(p_desde date, p_tipo text default null)
returns table (trimestre date, municipio text, infra boolean, obras integer, m2 numeric)
language sql stable security invoker set search_path = public as $$
  select date_trunc('quarter', o.data_inicio)::date, o.municipio,
         (o.motivo_infra is not null or o.destinacao is null), count(*)::integer,
         round(sum(least(coalesce(o.area_principal, 0), 300000)))
  from public.obras o
  where public.eh_admin() and o.data_inicio >= p_desde and o.data_inicio <= current_date
    and coalesce(o.categoria, '') <> 'Existente'
    and (p_tipo is null or coalesce(o.destinacao, 'Sem área informada') = p_tipo)
  group by 1, 2, 3 order by 1, 2, 3;
$$;
revoke execute on function public.mercado_por_tipo(date, text), public.mercado_por_cidade(date, text) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke execute on function public.mercado_por_tipo(date, text), public.mercado_por_cidade(date, text) from anon';
    execute 'grant execute on function public.mercado_por_tipo(date, text), public.mercado_por_cidade(date, text) to authenticated';
  end if;
end $$;

delete from public._migracoes where nome = '0010_varios_estados.sql';
commit;
