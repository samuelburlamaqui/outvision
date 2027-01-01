-- Construtoras por estado, vistas pelo admin da plataforma (só leitura, só contagens e tempos).
\pset footer off
\timing on
begin;
select set_config('request.jwt.claim.sub', (select id::text from public.perfis where plataforma limit 1), true) is not null as simulando_plataforma;
select set_config('request.jwt.claims', json_build_object('sub', (select id::text from public.perfis where plataforma limit 1), 'role', 'authenticated')::text, true) is not null as claims;
set local role authenticated;
\echo == estados que o admin da plataforma vê
select string_agg(u, ',' order by u) as meus_estados from public.meus_estados() u;
\echo == obras do radar por estado
select uf, count(*) as obras from public.obras_radar group by 1 order by 1;
\echo == ligações obra-empresa do radar por estado
select o.uf, count(*) as ligacoes from public.obra_empresas_radar l join public.obras o on o.cno = l.cno group by 1 order by 1;
\echo == empresas com obra no radar do Amapá e resumo visível
select count(distinct l.cnpj_basico) as empresas_ap,
       count(distinct r.cnpj_basico) as com_resumo
  from public.obra_empresas_radar l join public.obras o on o.cno = l.cno and o.uf = 'AP'
  left join public.empresas_resumo r on r.cnpj_basico = l.cnpj_basico;
\echo == primeira página das ligações, como o site pede (1.000 linhas)
select count(*) from (select cno from public.obra_empresas_radar order by cno, cnpj, papel, qualificacao limit 1000) x;
\echo == total de ligações do radar
select count(*) from public.obra_empresas_radar;
rollback;
