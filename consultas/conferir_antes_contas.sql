-- A0: conferência do banco antes da separação por empresas (só leitura).
-- O repositório é público: aqui só saem contagens e números de obra (CNO, dado público),
-- nunca nomes, e-mails ou textos.
\pset footer off
\echo '== Tamanho do banco'
select pg_size_pretty(pg_database_size(current_database())) as banco;

\echo '== Já existe a estrutura de contas?'
select to_regclass('public.contas') is not null as tem_contas;

\echo '== Usuários por papel'
select papel, ativo, count(*) as pessoas from public.perfis group by 1, 2 order by 1, 2;
select (select count(*) from auth.users) as logins, (select count(*) from public.perfis) as perfis;

\echo '== Encaminhamentos'
select count(*) as encaminhamentos, count(distinct cno) as obras, count(distinct vendedor_id) as representantes from public.encaminhamentos;

\echo '== Obras com mais de uma representante (fica a 1ª; as outras saem)'
with d as (
  select e.cno, e.encaminhado_em, row_number() over (partition by e.cno order by e.encaminhado_em, e.vendedor_id) as ordem,
         coalesce(a.status, 'nova') as etapa, a.proxima_acao is not null as tem_proxima_acao
    from public.encaminhamentos e
    left join public.acompanhamento a on a.cno = e.cno and a.vendedor_id = e.vendedor_id
   where e.cno in (select cno from public.encaminhamentos group by cno having count(*) > 1)
)
select cno, ordem, to_char(encaminhado_em at time zone 'America/Belem', 'DD/MM/YYYY HH24:MI') as encaminhada_em, etapa, tem_proxima_acao
  from d order by cno, ordem;
select count(*) as obras_com_duas_ou_mais from (select cno from public.encaminhamentos group by cno having count(*) > 1) x;

\echo '== Etapas registradas'
select status as etapa, count(*) from public.acompanhamento group by 1 order by 2 desc;
select count(*) as etapas_sem_encaminhamento
  from public.acompanhamento a where not exists (select 1 from public.encaminhamentos e where e.cno = a.cno and e.vendedor_id = a.vendedor_id);

\echo '== Anotações, construtoras com estrela e importações'
select (select count(*) from public.anotacoes) as anotacoes,
       (select count(distinct cno) from public.anotacoes) as obras_com_anotacao,
       (select count(*) from public.empresas_salvas) as estrelas,
       (select count(*) from public.importacoes) as importacoes,
       (select count(*) from public.importacao_itens) as linhas_importadas;

\echo '== Obras por estado e última carga'
select uf, count(*) as obras from public.obras group by 1 order by 2 desc;
select to_char(iniciada_em at time zone 'America/Belem', 'DD/MM/YYYY HH24:MI') as ultima_carga, obras_lidas, obras_novas
  from public.cargas order by iniciada_em desc limit 1;

\echo '== Obras encaminhadas que não estão mais no radar'
select count(*) as fora_do_radar from (select distinct cno from public.encaminhamentos) e
 where not exists (select 1 from public.obras_radar r where r.cno = e.cno);
