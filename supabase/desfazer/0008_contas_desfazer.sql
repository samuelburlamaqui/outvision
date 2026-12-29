-- Desfaz a migração 0008 (contas) e volta o banco ao formato da v1.0.
-- Não fica na pasta de migrações: só roda se alguém mandar, numa transação só:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f supabase/desfazer/0008_contas_desfazer.sql
-- O que foi feito depois da migração (encaminhamentos, etapas, anotações) é mantido.
-- Os encaminhamentos duplos que a migração tirou voltam a partir de copia_v1.
-- A cópia copia_v1 não é apagada.

-- regras e funções novas
drop policy if exists contas_ler on public.contas;
drop policy if exists conta_areas_ler on public.conta_areas;

-- regras da v1.0 (0001, 0002, 0003 e 0007)
drop policy if exists obras_ler on public.obras;
create policy obras_ler on public.obras for select to authenticated
  using (public.eh_admin() or public.encaminhada_para_mim(cno));
drop policy if exists perfis_ler on public.perfis;
create policy perfis_ler on public.perfis for select to authenticated using (true);
drop policy if exists perfis_admin_altera on public.perfis;
create policy perfis_admin_altera on public.perfis for update to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
drop policy if exists enc_ler on public.encaminhamentos;
create policy enc_ler on public.encaminhamentos for select to authenticated
  using (vendedor_id = auth.uid() or public.eh_admin());
drop policy if exists enc_admin_insere on public.encaminhamentos;
create policy enc_admin_insere on public.encaminhamentos for insert to authenticated
  with check (public.eh_admin());
drop policy if exists enc_admin_remove on public.encaminhamentos;
create policy enc_admin_remove on public.encaminhamentos for delete to authenticated
  using (public.eh_admin());
drop policy if exists acomp_ler on public.acompanhamento;
create policy acomp_ler on public.acompanhamento for select to authenticated
  using (vendedor_id = auth.uid() or public.eh_admin());
drop policy if exists acomp_insere on public.acompanhamento;
create policy acomp_insere on public.acompanhamento for insert to authenticated
  with check (public.eh_admin() or (vendedor_id = auth.uid() and public.encaminhada_para_mim(cno)));
drop policy if exists acomp_altera on public.acompanhamento;
create policy acomp_altera on public.acompanhamento for update to authenticated
  using (public.eh_admin() or (vendedor_id = auth.uid() and public.encaminhada_para_mim(cno)))
  with check (public.eh_admin() or (vendedor_id = auth.uid() and public.encaminhada_para_mim(cno)));
drop policy if exists anot_ler on public.anotacoes;
create policy anot_ler on public.anotacoes for select to authenticated
  using (public.eh_admin() or public.encaminhada_para_mim(cno));
drop policy if exists anot_insere on public.anotacoes;
create policy anot_insere on public.anotacoes for insert to authenticated
  with check (autor_id = auth.uid() and (public.eh_admin() or public.encaminhada_para_mim(cno)));
drop policy if exists anot_apaga on public.anotacoes;
create policy anot_apaga on public.anotacoes for delete to authenticated
  using (autor_id = auth.uid() or public.eh_admin());
drop policy if exists importacoes_admin on public.importacoes;
create policy importacoes_admin on public.importacoes for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
drop policy if exists importacao_itens_admin on public.importacao_itens;
create policy importacao_itens_admin on public.importacao_itens for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

create or replace function public.empresa_visivel(p_basico text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.eh_admin() or exists (
    select 1 from public.obra_empresas oe
    join public.encaminhamentos e on e.cno = oe.cno
    where oe.cnpj_basico = p_basico and e.vendedor_id = auth.uid());
$$;
drop policy if exists oe_ler on public.obra_empresas;
create policy oe_ler on public.obra_empresas for select to authenticated
  using (public.eh_admin() or public.encaminhada_para_mim(cno));
drop policy if exists empresas_ler on public.empresas;
create policy empresas_ler on public.empresas for select to authenticated
  using (public.empresa_visivel(cnpj_basico));

-- papéis antigos (antes de mudar eh_admin)
alter table public.perfis drop constraint if exists perfis_papel_check;
update public.perfis set papel = case papel when 'diretor' then 'admin' when 'representante' then 'vendedor' else papel end;
alter table public.perfis add constraint perfis_papel_check check (papel in ('admin', 'vendedor'));
alter table public.perfis alter column papel set default 'vendedor';

create or replace function public.eh_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.perfis where id = auth.uid() and papel = 'admin' and ativo);
$$;

create or replace function public.encaminhada_para_mim(p_cno text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.encaminhamentos where cno = p_cno and vendedor_id = auth.uid());
$$;

create or replace function public.criar_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.perfis (id, email, nome, papel)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'nome', split_part(new.email, '@', 1)),
    case when exists (select 1 from public.perfis where papel = 'admin') then 'vendedor' else 'admin' end
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create or replace function public.obras_ativas_dos_cnpjs(p_cnpjs text[])
returns table (cnpj text, cno text, via_raiz boolean, no_radar boolean, papeis text,
               nome text, municipio text, destinacao text, categoria text, area_principal numeric,
               data_inicio date, data_registro date, prazo_meses numeric)
language sql
stable
security definer
set search_path = public
as $$
  with pedidos as (
    select distinct p as cnpj from unnest(p_cnpjs) p where p ~ '^[0-9]{14}$' and public.eh_admin()
  ), ligacoes as (
    select p.cnpj, oe.cno, false as via_raiz, oe.papel, oe.qualificacao
      from pedidos p join public.obra_empresas oe on oe.cnpj = p.cnpj and oe.ativo
    union all
    select p.cnpj, oe.cno, true, oe.papel, oe.qualificacao
      from pedidos p join public.obra_empresas oe on oe.cnpj_basico = substr(p.cnpj, 1, 8) and oe.ativo
     where not exists (select 1 from public.obra_empresas x where x.cnpj = p.cnpj)
  )
  select l.cnpj, o.cno, bool_and(l.via_raiz), bool_or(r.cno is not null),
         string_agg(distinct case when l.papel = 'responsavel' then 'responsavel' else l.qualificacao end, ','),
         o.nome, o.municipio, o.destinacao, o.categoria, o.area_principal, o.data_inicio, o.data_registro, o.prazo_meses
    from ligacoes l
    join public.obras o on o.cno = l.cno and o.situacao = '02'
    left join public.obras_radar r on r.cno = o.cno
   group by l.cnpj, o.cno
   order by l.cnpj, o.cno
$$;

-- encaminhamentos duplos que a migração tirou
drop index if exists public.encaminhamentos_conta_obra;
insert into public.encaminhamentos (cno, vendedor_id, encaminhado_por, encaminhado_em, conta_id)
  select c.cno, c.vendedor_id, c.encaminhado_por, c.encaminhado_em, 1 from copia_v1.encaminhamentos c
   where exists (select 1 from public.obras o where o.cno = c.cno)
     and exists (select 1 from public.perfis p where p.id = c.vendedor_id)
  on conflict (cno, vendedor_id) do nothing;

-- colunas e estruturas novas
alter table public.encaminhamentos drop column if exists conta_id;
alter table public.acompanhamento  drop column if exists conta_id;
alter table public.anotacoes       drop column if exists conta_id;
alter table public.importacoes     drop column if exists conta_id;
alter table public.perfis          drop column if exists conta_id;
alter table public.perfis          drop column if exists plataforma;
drop function if exists public.minhas_encaminhadas();
drop function if exists public.minhas_ufs();
drop function if exists public.meus_municipios();
drop function if exists public.eh_plataforma();
drop function if exists public.minha_conta();
drop table if exists public.conta_areas;
drop table if exists public.contas;

delete from public._migracoes where nome = '0008_contas.sql';
