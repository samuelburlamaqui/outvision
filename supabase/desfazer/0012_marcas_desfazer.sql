-- Desfaz a 0012 (marcas por empresa). O site volta a usar as 4 marcas fixas no código.
-- Apaga as marcas cadastradas: guarde antes o que precisar.
begin;
drop table if exists public.marcas cascade;
delete from public._migracoes where nome = '0012_marcas.sql';
commit;
