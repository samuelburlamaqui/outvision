-- B4: conferência da importação de clientes (só leitura; só contagens, nunca nomes ou contatos).
\echo == Importações e clientes por empresa
select c.id as conta,
       (select count(*) from public.importacoes i where i.conta_id = c.id) as importacoes,
       (select count(*) from public.importacao_itens it join public.importacoes i on i.id = it.importacao_id where i.conta_id = c.id) as linhas_importadas,
       (select count(*) from public.clientes k where k.conta_id = c.id) as clientes,
       (select count(*) from public.clientes k where k.conta_id = c.id
          and exists (select 1 from public.importacao_itens it join public.importacoes i on i.id = it.importacao_id
                       where i.conta_id = c.id and it.cnpj = k.cnpj)) as clientes_que_estao_na_planilha
from public.contas c order by c.id;
\echo == Visitante (sem login) não executa; quem tem login executa (a função confere se é diretor)
select has_function_privilege('anon', 'public.importar_clientes(bigint,integer[],uuid)', 'execute') as anon_importa,
       has_function_privilege('authenticated', 'public.importar_clientes(bigint,integer[],uuid)', 'execute') as logado_importa;
\echo == Ajudantes (exemplos)
select public.uf_do_cep('66055000') as cep_belem, public.uf_do_cep('68906000') as cep_macapa,
       public.nome_de_cidade('SAO JOAO DE PIRABAS') as cidade, public.sem_acento('TAILÂNDIA') as sem_acento;
\echo == Migrações aplicadas
select nome from public._migracoes order by nome desc limit 3;
