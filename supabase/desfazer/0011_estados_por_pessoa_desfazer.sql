-- Desfaz a 0011 (estados por pessoa). Rodar ANTES do desfazer da 0010.
-- Estados que o admin da plataforma incluiu nas empresas (conta_areas) continuam lá.
begin;

drop policy if exists conta_areas_plataforma_insere on public.conta_areas;
drop policy if exists conta_areas_plataforma_remove on public.conta_areas;

drop policy if exists enc_admin_insere on public.encaminhamentos;
create policy enc_admin_insere on public.encaminhamentos for insert to authenticated
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta())
              and exists (select 1 from public.perfis p where p.id = vendedor_id and p.conta_id = encaminhamentos.conta_id and p.ativo)
              and exists (select 1 from public.obras o where o.cno = encaminhamentos.cno));

create or replace function public.minhas_ufs()
returns setof text language sql stable security definer set search_path = public as $$
  select uf from public.conta_areas where conta_id = public.minha_conta() and cod_municipio is null;
$$;
create or replace function public.meus_municipios()
returns setof text language sql stable security definer set search_path = public as $$
  select cod_municipio from public.conta_areas where conta_id = public.minha_conta() and cod_municipio is not null;
$$;
create or replace function public.ufs_da_conta()
returns setof text language sql stable security definer set search_path = public as $$
  select distinct uf from public.conta_areas where conta_id = public.minha_conta();
$$;
drop function if exists public.meus_estados();
drop function if exists public.pessoa_ve_uf(uuid, text);
drop function if exists public.estados_da_base();

do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke insert, delete on public.conta_areas from authenticated';
    execute 'revoke update (ufs) on public.perfis from authenticated';
  end if;
end $$;
alter table public.perfis drop constraint if exists perfis_ufs_validos;
alter table public.perfis drop column if exists ufs;
drop index if exists public.obras_uf_idx;

delete from public._migracoes where nome = '0011_estados_por_pessoa.sql';
commit;
