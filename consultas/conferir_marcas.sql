-- B1 Marcas (0012): conferência só de leitura, só contagens.
\echo '== Migrações aplicadas (últimas)'
select nome, aplicada_em::date from public._migracoes order by nome desc limit 2;
\echo '== Marcas por empresa'
select c.id as empresa, count(m.id) as marcas, count(m.id) filter (where m.ativa) as ativas,
       count(m.id) filter (where m.comissao_pct is not null) as com_comissao,
       min(m.fase_ini) as menor_inicio, max(m.fase_fim) as maior_fim
  from public.contas c left join public.marcas m on m.conta_id = c.id group by 1 order by 1;
\echo '== Regras de acesso (ler: todos da empresa; mudar: só diretor)'
select policyname, cmd, (coalesce(qual, '') || coalesce(with_check, '')) like '%eh_admin%' as so_diretor,
       (coalesce(qual, '') || coalesce(with_check, '')) like '%minha_conta%' as so_da_empresa
  from pg_policies where schemaname = 'public' and tablename = 'marcas' order by 1;
\echo '== Permissões (visitante deve ser f em tudo; logado não escolhe a empresa da marca)'
select 'ler' as o_que, has_table_privilege('anon', 'public.marcas', 'select') as visitante, has_table_privilege('authenticated', 'public.marcas', 'select') as logado
union all select 'incluir nome', has_column_privilege('anon', 'public.marcas', 'nome', 'insert'), has_column_privilege('authenticated', 'public.marcas', 'nome', 'insert')
union all select 'escolher empresa ao incluir', has_column_privilege('anon', 'public.marcas', 'conta_id', 'insert'), has_column_privilege('authenticated', 'public.marcas', 'conta_id', 'insert')
union all select 'mudar empresa', has_column_privilege('anon', 'public.marcas', 'conta_id', 'update'), has_column_privilege('authenticated', 'public.marcas', 'conta_id', 'update')
union all select 'excluir', has_table_privilege('anon', 'public.marcas', 'delete'), has_table_privilege('authenticated', 'public.marcas', 'delete');
