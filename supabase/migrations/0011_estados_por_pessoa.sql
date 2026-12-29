-- 0011: estados por pessoa.
--
-- - Cada pessoa pode ver só alguns estados da empresa (perfis.ufs). Vazio (null) = todos os estados da empresa.
-- - O admin da plataforma vê todos os estados que estão na base.
-- - O admin da plataforma escolhe quais estados da base cada empresa usa (conta_areas), mas só entre os que
--   já estão na base: incluir um estado novo na carga tem custo e continua sendo feito por migração.
-- - Encaminhar: só para quem pode ver o estado da obra.

alter table public.perfis add column if not exists ufs text[];
alter table public.perfis drop constraint if exists perfis_ufs_validos;
alter table public.perfis add constraint perfis_ufs_validos
  check (ufs is null or (cardinality(ufs) between 1 and 27 and array_to_string(ufs, ',') ~ '^[A-Z]{2}(,[A-Z]{2})*$'));

create index if not exists obras_uf_idx on public.obras (uf);

-- estados que estão na base (as obras carregadas)
create or replace function public.estados_da_base()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select distinct uf from public.obras where uf is not null;
$$;

-- área da minha empresa, limitada aos estados da pessoa; o admin da plataforma vê todos os estados da base
create or replace function public.minhas_ufs()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select a.uf from public.conta_areas a join public.perfis p on p.id = auth.uid()
   where a.conta_id = public.minha_conta() and a.cod_municipio is null and (p.ufs is null or a.uf = any (p.ufs))
  union
  select e from public.estados_da_base() e where public.eh_plataforma() and public.minha_conta() is not null;
$$;

create or replace function public.meus_municipios()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select a.cod_municipio from public.conta_areas a join public.perfis p on p.id = auth.uid()
   where a.conta_id = public.minha_conta() and a.cod_municipio is not null and (p.ufs is null or a.uf = any (p.ufs));
$$;

-- os estados que eu vejo (incluindo os das áreas por município): usado pelo site e pelo histórico das construtoras
create or replace function public.meus_estados()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select distinct a.uf from public.conta_areas a join public.perfis p on p.id = auth.uid()
   where a.conta_id = public.minha_conta() and (p.ufs is null or a.uf = any (p.ufs))
  union
  select e from public.estados_da_base() e where public.eh_plataforma() and public.minha_conta() is not null;
$$;

create or replace function public.ufs_da_conta()
returns setof text
language sql
stable
security definer
set search_path = public
as $$
  select * from public.meus_estados();
$$;

-- a pessoa pode ver obras deste estado? (para encaminhar)
create or replace function public.pessoa_ve_uf(p_perfil uuid, p_uf text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.perfis p join public.contas c on c.id = p.conta_id and c.situacao = 'ativa'
                  where p.id = p_perfil and p.ativo
                    and (p.plataforma
                         or (exists (select 1 from public.conta_areas a where a.conta_id = p.conta_id and a.uf = p_uf)
                             and (p.ufs is null or p_uf = any (p.ufs)))));
$$;

-- encaminhar: a pessoa precisa ver o estado da obra
drop policy if exists enc_admin_insere on public.encaminhamentos;
create policy enc_admin_insere on public.encaminhamentos for insert to authenticated
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta())
              and exists (select 1 from public.perfis p where p.id = vendedor_id and p.conta_id = encaminhamentos.conta_id and p.ativo)
              and exists (select 1 from public.obras o where o.cno = encaminhamentos.cno and public.pessoa_ve_uf(encaminhamentos.vendedor_id, o.uf)));

-- área das empresas: o admin da plataforma inclui ou tira estados que já estão na base
drop policy if exists conta_areas_plataforma_insere on public.conta_areas;
create policy conta_areas_plataforma_insere on public.conta_areas for insert to authenticated
  with check ((select public.eh_plataforma()) and cod_municipio is null and uf in (select public.estados_da_base()));
drop policy if exists conta_areas_plataforma_remove on public.conta_areas;
create policy conta_areas_plataforma_remove on public.conta_areas for delete to authenticated
  using ((select public.eh_plataforma()));

-- permissões
revoke all on function public.estados_da_base(), public.meus_estados(), public.pessoa_ve_uf(uuid, text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.estados_da_base(), public.meus_estados(), public.pessoa_ve_uf(uuid, text) from anon';
    execute 'grant execute on function public.estados_da_base(), public.meus_estados(), public.pessoa_ve_uf(uuid, text) to authenticated';
    execute 'grant update (ufs) on public.perfis to authenticated';
    execute 'grant insert (conta_id, uf), delete on public.conta_areas to authenticated';
  end if;
end $$;
