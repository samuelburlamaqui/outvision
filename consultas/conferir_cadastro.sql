-- A2: conferência do cadastro de pessoas pelo diretor (só leitura; só contagens).

\echo == Migrações aplicadas (últimas)
select nome, aplicada_em::date from public._migracoes order by nome desc limit 3;

\echo == Funções novas e quem pode usá-las (vincular_pessoa: só a chave secreta)
select p.proname,
       has_function_privilege('anon', p.oid, 'execute') as visitante,
       has_function_privilege('authenticated', p.oid, 'execute') as logado,
       has_function_privilege('service_role', p.oid, 'execute') as chave_secreta
  from pg_proc p where p.pronamespace = 'public'::regnamespace and p.proname in ('meu_acesso', 'vincular_pessoa', 'criar_perfil')
 order by 1;

\echo == Regra de alteração da equipe protege o admin da plataforma
select policyname, position('plataforma' in qual) > 0 as protege from pg_policies where tablename = 'perfis' and policyname = 'perfis_admin_altera';

\echo == Pessoas por conta e papel (sem empresa = login criado por fora do site)
select coalesce(conta_id::text, 'sem empresa') as conta, papel, ativo, count(*) from public.perfis group by 1, 2, 3 order by 1, 2, 3;

\echo == Logins com pedido de troca de senha pendente
select count(*) filter (where raw_user_meta_data ->> 'trocar_senha' = 'true') as pendentes, count(*) as logins from auth.users;
