-- Estados por pessoa (0011): conferência só de leitura, só contagens.
\echo '== Migrações aplicadas (últimas)'
select nome, aplicada_em::date from public._migracoes order by nome desc limit 2;
\echo '== Estados da base e das empresas'
select string_agg(uf, ',' order by uf) as estados_da_base from (select distinct uf from public.obras) x;
select c.id, c.nome, string_agg(a.uf, ',' order by a.uf) as area from public.contas c left join public.conta_areas a on a.conta_id = c.id group by 1, 2 order by 1;
\echo '== Pessoas por empresa: todos os estados da empresa ou só alguns'
select conta_id, plataforma, (ufs is null) as todos_os_estados, count(*) from public.perfis group by 1, 2, 3 order by 1, 2, 3;
\echo '== Funções novas e quem pode usá-las (visitante deve ser f)'
select p.proname, has_function_privilege('anon', p.oid, 'execute') as visitante, has_function_privilege('authenticated', p.oid, 'execute') as logado
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('estados_da_base', 'meus_estados', 'pessoa_ve_uf', 'minhas_ufs') order by 1;
\echo '== Regras: área só pela plataforma; encaminhar confere o estado da pessoa'
select tablename, policyname, (coalesce(qual, '') || coalesce(with_check, '')) like '%eh_plataforma%' as so_plataforma,
       (coalesce(qual, '') || coalesce(with_check, '')) like '%pessoa_ve_uf%' as confere_estado
  from pg_policies where schemaname = 'public' and policyname in ('conta_areas_plataforma_insere', 'conta_areas_plataforma_remove', 'enc_admin_insere') order by 1, 2;
\echo '== Quem pode mudar os estados de uma pessoa e a área (logado deve ser t; visitante f)'
select 'perfis.ufs (alterar)' as o_que, has_column_privilege('anon', 'public.perfis', 'ufs', 'update') as visitante, has_column_privilege('authenticated', 'public.perfis', 'ufs', 'update') as logado
union all select 'conta_areas (incluir)', has_column_privilege('anon', 'public.conta_areas', 'uf', 'insert'), has_column_privilege('authenticated', 'public.conta_areas', 'uf', 'insert')
union all select 'conta_areas (tirar)', has_table_privilege('anon', 'public.conta_areas', 'delete'), has_table_privilege('authenticated', 'public.conta_areas', 'delete');
