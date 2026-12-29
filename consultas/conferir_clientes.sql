-- B2: conferência do cadastro de clientes (só leitura; mostra só contagens, nunca nomes ou contatos).
\echo == Clientes e contatos por empresa
select c.id as conta, (select count(*) from public.clientes k where k.conta_id = c.id) as clientes,
       (select count(*) from public.cliente_contatos x join public.clientes k on k.id = x.cliente_id where k.conta_id = c.id) as contatos
from public.contas c order by c.id;
\echo == Regras de acesso ligadas
select tablename, rowsecurity as protegida, (select count(*) from pg_policies p where p.schemaname = 'public' and p.tablename = t.tablename) as regras
from pg_tables t where schemaname = 'public' and tablename in ('clientes', 'cliente_contatos') order by 1;
\echo == Visitante (sem login) não lê nem consulta
select has_table_privilege('anon', 'public.clientes', 'select') as anon_le_clientes,
       has_table_privilege('anon', 'public.cliente_contatos', 'select') as anon_le_contatos,
       has_function_privilege('anon', 'public.cliente_do_cnpj(text)', 'execute') as anon_consulta_cnpj,
       has_function_privilege('authenticated', 'public.cliente_do_cnpj(text)', 'execute') as logado_consulta_cnpj;
\echo == Conta da empresa não pode ser escolhida por quem grava
select has_column_privilege('authenticated', 'public.clientes', 'conta_id', 'insert') as escolhe_conta,
       has_column_privilege('authenticated', 'public.clientes', 'dono_id', 'insert') as escolhe_responsavel;
\echo == Validação do CNPJ (exemplos públicos da Receita)
select public.cnpj_valido('11222333000181') as numerico_ok, public.cnpj_valido('12ABC34501DE35') as alfanumerico_ok,
       public.cnpj_valido('11222333000182') as digito_errado, public.cnpj_valido('52998224725') as cpf;
\echo == Migrações aplicadas
select nome from public._migracoes order by nome desc limit 3;
