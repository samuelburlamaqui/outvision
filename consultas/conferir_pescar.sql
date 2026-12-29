-- B3: conferência do "pescar obra", obra de rua e cliente da obra (só leitura; só contagens, nunca nomes).
\echo == Obras em atendimento por empresa (pescadas pela própria pessoa x encaminhadas pelo diretor)
select c.id as conta,
       (select count(*) from public.encaminhamentos e where e.conta_id = c.id) as em_atendimento,
       (select count(*) from public.encaminhamentos e where e.conta_id = c.id and e.encaminhado_por = e.vendedor_id) as pescadas,
       (select count(*) from public.obra_clientes x where x.conta_id = c.id) as com_cliente,
       (select count(*) from public.obras_rua r where r.conta_id = c.id and r.cno_vinculado is null) as obras_de_rua,
       (select count(*) from public.obras_rua r where r.conta_id = c.id and r.cno_vinculado is not null) as juntadas_ao_cno
from public.contas c order by c.id;
\echo == Atendimento apontando para obra que não existe (deve ser 0)
select count(*) as sem_obra from public.encaminhamentos e
where not exists (select 1 from public.obras o where o.cno = e.cno) and not exists (select 1 from public.obras_rua r where r.cno = e.cno);
\echo == Regras de acesso ligadas
select tablename, rowsecurity as protegida, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename) as regras
from pg_tables t where schemaname = 'public' and tablename in ('obras_rua', 'obra_clientes', 'encaminhamentos', 'obras') order by 1;
\echo == Gatilhos que conferem a obra
select event_object_table as tabela, count(distinct trigger_name) as gatilhos from information_schema.triggers
where trigger_schema = 'public' and trigger_name like '%\_obra' group by 1 order by 1;
\echo == Visitante (sem login) não lê nem pesca
select has_table_privilege('anon', 'public.obras_rua', 'select') as anon_le_obras_rua,
       has_table_privilege('anon', 'public.obra_clientes', 'select') as anon_le_cliente_obra,
       has_function_privilege('anon', 'public.pescar_obra(text,bigint)', 'execute') as anon_pesca,
       has_function_privilege('authenticated', 'public.pescar_obra(text,bigint)', 'execute') as logado_pesca,
       has_function_privilege('anon', 'public.salvar_obra_rua(bigint,jsonb)', 'execute') as anon_cadastra_rua,
       has_table_privilege('authenticated', 'public.obras_rua', 'insert') as grava_rua_direto;
\echo == Prazo típico igual ao da carga do CNO (exemplos)
select public.duracao_meses('Galpão industrial', 1500, 'Obra Nova') as galpao_pequeno_6,
       public.duracao_meses('Residencial multifamiliar', 3200, 'Obra Nova') as predio_20,
       public.duracao_meses('Comercial salas e lojas', 1000, 'Reforma') as reforma_6;
\echo == Migrações aplicadas
select nome from public._migracoes order by nome desc limit 3;
