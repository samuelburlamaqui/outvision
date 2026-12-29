-- B4: a importação de planilha passa a criar clientes.
--
-- O diretor escolhe quais construtoras da planilha viram clientes (todas ou só as filtradas na tela)
-- e quem fica responsável por elas. Para cada CNPJ que ainda não é cliente da empresa:
--   razão social = nome da planilha (ou o da base do CNO), tipo Construtora,
--   telefone, CEP e cidade da planilha (UF pelo CEP ou pela cidade nas obras da área),
--   e o contato da planilha vira um contato do cliente.
-- Quem já é cliente fica como está. Pode rodar de novo sem duplicar nada.

-- sem acentos e em minúsculas, para comparar nomes de cidade
create or replace function public.sem_acento(p text)
returns text
language sql
immutable
as $$
  select lower(translate(coalesce(p, ''),
    'ÁÀÂÃÄáàâãäÉÈÊËéèêëÍÌÎÏíìîïÓÒÔÕÖóòôõöÚÙÛÜúùûüÇçÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuCcNn'));
$$;

-- estado pelo CEP (faixas dos Correios)
create or replace function public.uf_do_cep(p_cep text)
returns text
language sql
immutable
as $$
  with c as (select case when p_cep ~ '^[0-9]{8}$' then left(p_cep, 5)::int end as n)
  select case
    when n is null then null
    when n between  1000 and 19999 then 'SP' when n between 20000 and 28999 then 'RJ'
    when n between 29000 and 29999 then 'ES' when n between 30000 and 39999 then 'MG'
    when n between 40000 and 48999 then 'BA' when n between 49000 and 49999 then 'SE'
    when n between 50000 and 56999 then 'PE' when n between 57000 and 57999 then 'AL'
    when n between 58000 and 58999 then 'PB' when n between 59000 and 59999 then 'RN'
    when n between 60000 and 63999 then 'CE' when n between 64000 and 64999 then 'PI'
    when n between 65000 and 65999 then 'MA' when n between 66000 and 68899 then 'PA'
    when n between 68900 and 68999 then 'AP' when n between 69300 and 69399 then 'RR'
    when n between 69900 and 69999 then 'AC' when n between 69000 and 69899 then 'AM'
    when n between 70000 and 72799 or n between 73000 and 73699 then 'DF'
    when n between 72800 and 72999 or n between 73700 and 76799 then 'GO'
    when n between 76800 and 76999 then 'RO' when n between 77000 and 77999 then 'TO'
    when n between 78000 and 78899 then 'MT' when n between 79000 and 79999 then 'MS'
    when n between 80000 and 87999 then 'PR' when n between 88000 and 89999 then 'SC'
    when n between 90000 and 99999 then 'RS'
  end from c;
$$;

-- "SAO JOAO DE PIRABAS" -> "São João de Pirabas" (usa a grafia do CNO quando acha a cidade)
create or replace function public.nome_de_cidade(p text)
returns text
language sql
immutable
as $$
  select regexp_replace(regexp_replace(initcap(lower(btrim(p))), '(\s)D(e|a|o|as|os)\M', '\1d\2', 'g'), '(\s)E\M', '\1e', 'g');
$$;

create or replace function public.importar_clientes(p_importacao bigint, p_linhas integer[], p_dono uuid)
returns table (criados integer, ja_eram integer, sem_nome integer)
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conta bigint := public.minha_conta();
  v_dono  uuid := coalesce(p_dono, auth.uid());
  v_criados integer := 0; v_ja integer := 0; v_sem integer := 0;
begin
  if not public.eh_admin() then
    raise exception 'Só o diretor cadastra clientes pela importação.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.importacoes i where i.id = p_importacao and i.conta_id = v_conta) then
    raise exception 'Importação não encontrada.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.perfis p where p.id = v_dono and p.conta_id = v_conta and p.ativo) then
    raise exception 'O responsável precisa ser uma pessoa ativa da empresa.' using errcode = 'P0001';
  end if;

  create temporary table if not exists _imp_cli (linha integer, cnpj text, razao text, telefone text, cep text,
    municipio text, uf text, contato text, existe boolean) on commit drop;
  truncate _imp_cli;

  insert into _imp_cli
  select it.linha, it.cnpj,
         nullif(left(btrim(coalesce(nullif(btrim(it.nome), ''),
                case when e.nome is not null and e.nome !~* '^CNPJ ' then e.nome end, '')), 200), ''),
         case when length(btrim(it.telefone)) between 1 and 30 then btrim(it.telefone) end,
         case when regexp_replace(coalesce(it.cep, ''), '\D', '', 'g') ~ '^[0-9]{8}$' then regexp_replace(it.cep, '\D', '', 'g') end,
         null, null,
         nullif(left(btrim(coalesce(it.contato, '')), 120), ''),
         exists (select 1 from public.clientes c where c.conta_id = v_conta and c.cnpj = it.cnpj)
  from public.importacao_itens it
  left join public.empresas e on e.cnpj_basico = left(it.cnpj, 8)
  where it.importacao_id = p_importacao
    and (p_linhas is null or it.linha = any (p_linhas))
    and public.cnpj_valido(it.cnpj);

  -- cidade e UF: UF pelo CEP; a grafia da cidade vem das obras da área (com acento), senão da planilha.
  -- Cidade com o mesmo nome em dois estados da área não decide a UF.
  create temporary table if not exists _imp_mun (chave text, municipio text, uf text) on commit drop;
  truncate _imp_mun;
  insert into _imp_mun
  select public.sem_acento(m.municipio), m.municipio, m.uf
  from (select distinct o.municipio, o.uf from public.obras o
         where o.uf in (select a.uf from public.conta_areas a where a.conta_id = v_conta)) m;
  update _imp_cli t set uf = public.uf_do_cep(t.cep);
  update _imp_cli t
     set municipio = left(public.nome_de_cidade(coalesce(m.municipio, it.cidade)), 120),
         uf = coalesce(t.uf, case when m.n = 1 then m.uf end)
  from public.importacao_itens it
  left join (select chave, min(municipio) as municipio, min(uf) as uf, count(distinct uf) as n
               from _imp_mun group by chave) m on m.chave = public.sem_acento(btrim(it.cidade))
  where it.importacao_id = p_importacao and it.linha = t.linha and nullif(btrim(it.cidade), '') is not null;

  select count(*) filter (where existe), count(*) filter (where not existe and razao is null)
    into v_ja, v_sem from _imp_cli;

  with novos as (
    insert into public.clientes (conta_id, cnpj, razao_social, tipo, telefone, cep, municipio, uf, dono_id)
    select v_conta, t.cnpj, t.razao, 'construtora', t.telefone, t.cep, t.municipio, t.uf, v_dono
    from _imp_cli t
    where not t.existe and t.razao is not null and length(t.razao) >= 2
    order by t.linha
    on conflict do nothing
    returning id, cnpj
  ), contatos as (
    insert into public.cliente_contatos (cliente_id, nome)
    select n.id, t.contato from novos n join _imp_cli t on t.cnpj = n.cnpj where t.contato is not null
    returning 1
  )
  select count(*) into v_criados from novos;

  return query select v_criados, v_ja, v_sem;
end;
$$;

revoke all on function public.importar_clientes(bigint, integer[], uuid) from public;
do $$ begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.importar_clientes(bigint, integer[], uuid) from anon';
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    execute 'grant execute on function public.importar_clientes(bigint, integer[], uuid) to authenticated';
  end if;
end $$;
