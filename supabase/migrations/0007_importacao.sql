-- Importação de construtoras (em teste, só o admin vê).
--
-- O admin envia uma planilha de construtoras (CNPJ e dados do cliente, como vêm da fábrica)
-- e o site cruza cada CNPJ com as obras ativas no CNO, para mostrar quais construtoras têm
-- obras novas e merecem contato primeiro. A planilha fica guardada para ser reaberta em
-- qualquer aparelho.

-- ------------------------------------------------------------------ importações
create table if not exists public.importacoes (
  id          bigint generated always as identity primary key,
  nome        text not null,                       -- nome do arquivo enviado
  criado_por  uuid not null default auth.uid() references public.perfis (id) on delete cascade,
  criado_em   timestamptz not null default now(),
  linhas      integer not null default 0           -- construtoras (CNPJs válidos) da planilha
);

create table if not exists public.importacao_itens (
  importacao_id  bigint not null references public.importacoes (id) on delete cascade,
  linha          integer not null,                 -- linha na planilha
  cnpj           text not null check (cnpj ~ '^[0-9]{14}$'),
  nome           text,
  cidade         text,
  situacao       text,                             -- situação do cliente na planilha (INATIVO, NORMAL...)
  ultimo_fat     date,                             -- último faturamento
  representante  text,
  telefone       text,
  contato        text,
  cep            text,
  codigo         text,                             -- código do cliente na fábrica
  extras         jsonb,                            -- demais colunas da planilha, como vieram
  primary key (importacao_id, linha)
);
create index if not exists importacao_itens_cnpj_idx on public.importacao_itens (cnpj);

alter table public.importacoes      enable row level security;
alter table public.importacao_itens enable row level security;

drop policy if exists importacoes_admin on public.importacoes;
create policy importacoes_admin on public.importacoes for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());
drop policy if exists importacao_itens_admin on public.importacao_itens;
create policy importacao_itens_admin on public.importacao_itens for all to authenticated
  using (public.eh_admin()) with check (public.eh_admin());

revoke all on public.importacoes, public.importacao_itens from anon, authenticated;
grant select, insert, delete on public.importacoes, public.importacao_itens to authenticated;

-- ------------------------------------------------------------------ obras ativas dos CNPJs
-- Uma linha por (CNPJ pedido, obra ativa). Vale o CNPJ exato; se o CNPJ não tem obra nenhuma,
-- vale a mesma empresa pela raiz (matriz e filiais), marcado em via_raiz.
-- Só vínculos em vigor. Só responde ao admin: a verificação é feita uma vez, no início, e a
-- consulta roda sem as regras linha a linha (que deixavam 1.300 CNPJs em mais de um minuto).
create index if not exists obra_empresas_cnpj_idx on public.obra_empresas (cnpj);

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

revoke all on function public.obras_ativas_dos_cnpjs(text[]) from public, anon;
grant execute on function public.obras_ativas_dos_cnpjs(text[]) to authenticated;
