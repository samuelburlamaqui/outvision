-- A3: conferência depois de preparar o sistema para vários estados (só leitura; só contagens).
\echo '== Migrações aplicadas (últimas)'
select nome, aplicada_em::date from public._migracoes order by nome desc limit 3;
\echo '== Empresas e área contratada'
select c.id, c.nome, c.situacao, string_agg(a.uf || coalesce('/' || a.cod_municipio, ''), ',' order by a.uf) as area,
       (select count(*) from public.perfis p where p.conta_id = c.id) as pessoas
  from public.contas c left join public.conta_areas a on a.conta_id = c.id group by 1, 2, 3 order by 1;
\echo '== Obras por estado (total, ativas iniciadas desde 2023 e no radar)'
select uf, count(*) as obras,
       count(*) filter (where situacao = '02' and data_inicio >= '2023-01-01') as ativas_desde_2023,
       (select count(*) from public.obras_radar r where r.uf = o.uf) as radar
  from public.obras o group by 1 order by 1;
\echo '== Histórico das construtoras por estado'
select uf, count(*) as construtoras, sum(obras_total) as obras from public.empresas_uf group by 1 order by 1;
\echo '== Construtoras sem histórico em nenhum estado (deve ser 0)'
select count(*) from public.empresas e where not exists (select 1 from public.empresas_uf u where u.cnpj_basico = e.cnpj_basico);
\echo '== Permissões das partes novas (visitante deve ser f)'
select 'empresas_uf' as objeto, has_table_privilege('anon', 'public.empresas_uf', 'select') as visitante,
       has_table_privilege('authenticated', 'public.empresas_uf', 'select') as logado,
       (select relrowsecurity from pg_class where oid = 'public.empresas_uf'::regclass) as rls
union all select 'empresas_resumo', has_table_privilege('anon', 'public.empresas_resumo', 'select'),
       has_table_privilege('authenticated', 'public.empresas_resumo', 'select'), null
union all select 'mercado_por_cidade', has_function_privilege('anon', 'public.mercado_por_cidade(date, text)', 'execute'),
       has_function_privilege('authenticated', 'public.mercado_por_cidade(date, text)', 'execute'), null
union all select 'mercado_por_tipo', has_function_privilege('anon', 'public.mercado_por_tipo(date, text, text)', 'execute'),
       has_function_privilege('authenticated', 'public.mercado_por_tipo(date, text, text)', 'execute'), null;
\echo '== Últimas cargas'
select id, iniciada_em::date, obras_lidas, obras_novas, obras_atualizadas from public.cargas order by id desc limit 3;
\echo '== Tamanho do banco'
select pg_size_pretty(pg_database_size(current_database()));
