-- Desfaz a 0013 (clientes e contatos). Apaga os clientes cadastrados: guarde antes o que precisar.
begin;
drop table if exists public.cliente_contatos cascade;
drop table if exists public.clientes cascade;
drop function if exists public.cliente_do_cnpj(text);
drop function if exists public.clientes_antes();
drop function if exists public.cnpj_valido(text);
delete from public._migracoes where nome = '0013_clientes.sql';
commit;
