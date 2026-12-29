-- A1: conferência do banco depois da separação por empresas (só leitura).
-- Mostra só contagens e números de obra (CNO): o registro desta rotina é público.

\echo == Migrações aplicadas
select nome, aplicada_em::date from public._migracoes order by nome;

\echo == Contas e área contratada
select c.id, c.situacao, (select count(*) from public.conta_areas a where a.conta_id = c.id) as areas,
       (select string_agg(a.uf || coalesce('/' || a.cod_municipio, ''), ', ') from public.conta_areas a where a.conta_id = c.id) as area
  from public.contas c order by c.id;

\echo == Pessoas por conta e papel
select conta_id, papel, ativo, plataforma, count(*) from public.perfis group by 1, 2, 3, 4 order by 1, 2, 3, 4;
select count(*) as logins, (select count(*) from public.perfis) as perfis,
       (select count(*) from public.perfis where conta_id is null) as sem_conta from auth.users;

\echo == Dados de trabalho por conta
select 'encaminhamentos' as tabela, conta_id, count(*) from public.encaminhamentos group by 2
union all select 'etapas', conta_id, count(*) from public.acompanhamento group by 2
union all select 'anotações', conta_id, count(*) from public.anotacoes group by 2
union all select 'importações', conta_id, count(*) from public.importacoes group by 2
order by 1, 2;

\echo == Obras com mais de uma pessoa (deve ser 0)
select count(*) from (select conta_id, cno from public.encaminhamentos group by 1, 2 having count(*) > 1) x;

\echo == As 3 obras que tinham duas pessoas: com quem ficou (1ª ou 2ª a receber)
with antes as (
  select cno, vendedor_id, row_number() over (partition by cno order by encaminhado_em) as ordem
    from copia_v1.encaminhamentos
   where cno in (select cno from copia_v1.encaminhamentos group by cno having count(*) > 1)
)
select a.cno, a.ordem || 'ª' as ficou_com, coalesce(e.status, 'nova') as etapa
  from antes a
  join public.encaminhamentos n on n.cno = a.cno and n.vendedor_id = a.vendedor_id
  left join public.acompanhamento e on e.cno = a.cno and e.vendedor_id = a.vendedor_id
 order by a.cno;

\echo == Cópia de segurança (copia_v1)
select 'perfis' as tabela, count(*) from copia_v1.perfis
union all select 'encaminhamentos', count(*) from copia_v1.encaminhamentos
union all select 'etapas', count(*) from copia_v1.acompanhamento
union all select 'anotações', count(*) from copia_v1.anotacoes
union all select 'estrelas', count(*) from copia_v1.empresas_salvas
union all select 'importações', count(*) from copia_v1.importacoes
union all select 'linhas de importação', count(*) from copia_v1.importacao_itens;

\echo == Quem do site enxerga a cópia (deve ser vazio)
select grantee, privilege_type from information_schema.role_table_grants
 where table_schema = 'copia_v1' and grantee in ('anon', 'authenticated');
select has_schema_privilege('anon', 'copia_v1', 'usage') as anon_usa, has_schema_privilege('authenticated', 'copia_v1', 'usage') as logado_usa;

\echo == Regras de acesso por tabela
select tablename, count(*) as regras, bool_and(c.relrowsecurity) as rls_ligado
  from pg_policies p join pg_class c on c.relname = p.tablename and c.relnamespace = 'public'::regnamespace
 where schemaname = 'public' group by 1 order by 1;

\echo == Obras por estado e última carga
select uf, count(*) from public.obras group by 1 order by 1;
select id, iniciada_em, obras_lidas, obras_novas from public.cargas order by id desc limit 1;
