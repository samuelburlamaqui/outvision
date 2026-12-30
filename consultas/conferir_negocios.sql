-- C1: conferência dos negócios (só leitura; só contagens e nomes de etapa, nunca clientes ou valores).
\echo == Etapas por empresa (padrão: Prospecção, Qualificação, Proposta, Negociação, Ganho, Perdido)
select e.conta_id as conta, string_agg(e.nome || case when e.tipo <> 'aberta' then ' (' || e.tipo || ')' else '' end, ' → ' order by e.ordem, e.id) as etapas
from public.negocio_etapas e group by e.conta_id order by e.conta_id;
\echo == Empresas sem etapas (deve ser vazio)
select c.id as conta from public.contas c where not exists (select 1 from public.negocio_etapas e where e.conta_id = c.id);
\echo == Negócios por empresa
select c.id as conta,
       (select count(*) from public.negocios n where n.conta_id = c.id) as negocios,
       (select count(*) from public.negocios n where n.conta_id = c.id and n.fechado_em is null) as em_aberto,
       (select count(*) from public.negocio_historico h where h.conta_id = c.id) as historico
from public.contas c order by c.id;
\echo == Regras ligadas (RLS) nas tabelas novas
select relname as tabela, relrowsecurity as regras_ligadas from pg_class
where relnamespace = 'public'::regnamespace and relname in ('negocio_etapas', 'negocios', 'negocio_historico') order by relname;
\echo == Visitante (sem login) não lê nem executa; quem tem login executa (as funções conferem o papel)
select has_table_privilege('anon', 'public.negocios', 'select') as anon_le_negocios,
       has_table_privilege('anon', 'public.negocio_etapas', 'select') as anon_le_etapas,
       has_function_privilege('anon', 'public.criar_negocio(text,bigint,bigint,numeric,date,text)', 'execute') as anon_cria,
       has_function_privilege('authenticated', 'public.criar_negocio(text,bigint,bigint,numeric,date,text)', 'execute') as logado_cria,
       has_function_privilege('authenticated', 'public.excluir_etapa(bigint,bigint)', 'execute') as logado_exclui_etapa;
\echo == Gatilhos dos negócios
select tgname as gatilho, tgrelid::regclass as tabela from pg_trigger
where not tgisinternal and tgname in ('negocios_regras', 'negocios_historico', 'negocios_obra', 'negocio_etapas_regras', 'conta_nova_etapas',
  'atendimento_leva_negocios', 'devolver_com_negocio', 'cliente_transferido') order by tgname;
\echo == Atendimentos sem obra (deve ser 0)
select count(*) as atendimentos_sem_obra from public.encaminhamentos e
where not exists (select 1 from public.obras o where o.cno = e.cno) and not exists (select 1 from public.obras_rua r where r.cno = e.cno);
\echo == Migrações aplicadas
select nome from public._migracoes order by nome desc limit 3;
