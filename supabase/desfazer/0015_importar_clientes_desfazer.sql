-- Desfaz a 0015 (importar clientes da planilha). Os clientes já criados ficam: são dados da empresa.
drop function if exists public.importar_clientes(bigint, integer[], uuid);
drop function if exists public.nome_de_cidade(text);
drop function if exists public.uf_do_cep(text);
drop function if exists public.sem_acento(text);
delete from public._migracoes where nome = '0015_importar_clientes.sql';
