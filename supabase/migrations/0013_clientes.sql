-- B2: clientes de cada empresa (sempre CNPJ, nunca CPF), com vários contatos.
-- Dono = quem cadastrou; o diretor pode transferir. Representante vê e edita só os clientes dele;
-- o diretor vê, edita, transfere e exclui todos os da empresa. Um cliente por CNPJ em cada empresa.

-- CNPJ válido: 14 caracteres, os 12 primeiros podem ter letras (CNPJ alfanumérico, a partir de jul/2026)
create or replace function public.cnpj_valido(c text)
returns boolean
language plpgsql
immutable
as $$
declare
  v int[]; s int; r int; i int;
  p1 int[] := '{5,4,3,2,9,8,7,6,5,4,3,2}';
  p2 int[] := '{6,5,4,3,2,9,8,7,6,5,4,3,2}';
begin
  if c is null or c !~ '^[0-9A-Z]{12}[0-9]{2}$' or c ~ '^(.)\1{13}$' then return false; end if;
  v := array(select ascii(substr(c, g, 1)) - 48 from generate_series(1, 14) g);
  s := 0; for i in 1..12 loop s := s + v[i] * p1[i]; end loop;
  r := s % 11; if (case when r < 2 then 0 else 11 - r end) <> v[13] then return false; end if;
  s := 0; for i in 1..13 loop s := s + v[i] * p2[i]; end loop;
  r := s % 11; if (case when r < 2 then 0 else 11 - r end) <> v[14] then return false; end if;
  return true;
end;
$$;

create table if not exists public.clientes (
  id             bigint generated always as identity primary key,
  conta_id       bigint not null default public.minha_conta() references public.contas(id) on delete cascade,
  cnpj           text not null,
  cnpj_basico    text generated always as (left(cnpj, 8)) stored,
  razao_social   text not null,
  nome_fantasia  text,
  tipo           text not null default 'construtora',
  email          text,
  telefone       text,
  cep            text,
  logradouro     text,
  numero         text,
  complemento    text,
  bairro         text,
  municipio      text,
  uf             text,
  dono_id        uuid not null default auth.uid() references public.perfis(id),
  criado_por     uuid default auth.uid(),
  criado_em      timestamptz not null default now(),
  atualizado_em  timestamptz not null default now(),
  constraint clientes_cnpj_ok check (public.cnpj_valido(cnpj)),
  constraint clientes_razao_ok check (length(btrim(razao_social)) between 2 and 200),
  constraint clientes_fantasia_ok check (nome_fantasia is null or length(nome_fantasia) <= 200),
  constraint clientes_tipo_ok check (tipo in ('construtora', 'clinica', 'cliente_final', 'outro')),
  constraint clientes_email_ok check (email is null or (length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$')),
  constraint clientes_telefone_ok check (telefone is null or length(telefone) <= 30),
  constraint clientes_cep_ok check (cep is null or cep ~ '^[0-9]{8}$'),
  constraint clientes_endereco_ok check (coalesce(length(logradouro), 0) <= 200 and coalesce(length(numero), 0) <= 20
                                         and coalesce(length(complemento), 0) <= 120 and coalesce(length(bairro), 0) <= 120
                                         and coalesce(length(municipio), 0) <= 120),
  constraint clientes_uf_ok check (uf is null or uf ~ '^[A-Z]{2}$')
);
create unique index if not exists clientes_conta_cnpj on public.clientes (conta_id, cnpj);
create index if not exists clientes_conta_dono on public.clientes (conta_id, dono_id);
create index if not exists clientes_basico on public.clientes (conta_id, cnpj_basico);

create table if not exists public.cliente_contatos (
  id          bigint generated always as identity primary key,
  cliente_id  bigint not null references public.clientes(id) on delete cascade,
  nome        text not null,
  cargo       text,
  telefone    text,
  email       text,
  criado_em   timestamptz not null default now(),
  constraint contatos_nome_ok check (length(btrim(nome)) between 1 and 120),
  constraint contatos_cargo_ok check (cargo is null or length(cargo) <= 80),
  constraint contatos_telefone_ok check (telefone is null or length(telefone) <= 30),
  constraint contatos_email_ok check (email is null or (length(email) <= 254 and email ~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$'))
);
create index if not exists cliente_contatos_cliente on public.cliente_contatos (cliente_id);

-- limpa o CNPJ, confere o responsável (pessoa ativa da mesma empresa) e marca a hora da mudança
create or replace function public.clientes_antes()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  new.cnpj := upper(regexp_replace(new.cnpj, '[^0-9A-Za-z]', '', 'g'));
  new.razao_social := btrim(new.razao_social);
  new.nome_fantasia := nullif(btrim(new.nome_fantasia), '');
  new.email := nullif(lower(btrim(new.email)), '');
  if tg_op = 'UPDATE' then
    if new.conta_id <> old.conta_id then raise exception 'cliente não muda de empresa' using errcode = '42501'; end if;
    new.atualizado_em := now();
  end if;
  if not exists (select 1 from public.perfis p
                  where p.id = new.dono_id and p.conta_id = new.conta_id
                    and (p.ativo or (tg_op = 'UPDATE' and new.dono_id = old.dono_id))) then
    raise exception 'o responsável precisa ser uma pessoa ativa da empresa' using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists clientes_antes on public.clientes;
create trigger clientes_antes before insert or update on public.clientes
  for each row execute function public.clientes_antes();

-- este CNPJ já é cliente da minha empresa? (responde mesmo para quem não vê o cliente, para avisar de quem é)
create or replace function public.cliente_do_cnpj(p_cnpj text)
returns table (id bigint, dono_id uuid, dono_nome text)
language sql
stable
security definer
set search_path = public
as $$
  select c.id, c.dono_id, p.nome
    from public.clientes c left join public.perfis p on p.id = c.dono_id
   where c.conta_id = public.minha_conta()
     and c.cnpj = upper(regexp_replace(coalesce(p_cnpj, ''), '[^0-9A-Za-z]', '', 'g'));
$$;

-- ------------------------------------------------------------------ regras de acesso
alter table public.clientes enable row level security;
alter table public.cliente_contatos enable row level security;
drop policy if exists clientes_ler on public.clientes;
create policy clientes_ler on public.clientes for select to authenticated
  using (conta_id = (select public.minha_conta()) and ((select public.eh_admin()) or dono_id = auth.uid()));
drop policy if exists clientes_insere on public.clientes;
create policy clientes_insere on public.clientes for insert to authenticated
  with check (conta_id = (select public.minha_conta()) and ((select public.eh_admin()) or dono_id = auth.uid()));
drop policy if exists clientes_altera on public.clientes;
create policy clientes_altera on public.clientes for update to authenticated
  using (conta_id = (select public.minha_conta()) and ((select public.eh_admin()) or dono_id = auth.uid()))
  with check (conta_id = (select public.minha_conta()) and ((select public.eh_admin()) or dono_id = auth.uid()));
drop policy if exists clientes_remove on public.clientes;
create policy clientes_remove on public.clientes for delete to authenticated
  using (conta_id = (select public.minha_conta()) and (select public.eh_admin()));
-- contatos: seguem o cliente (quem vê o cliente vê e cuida dos contatos dele)
drop policy if exists contatos_todos on public.cliente_contatos;
create policy contatos_todos on public.cliente_contatos for all to authenticated
  using (cliente_id in (select c.id from public.clientes c))
  with check (cliente_id in (select c.id from public.clientes c));

-- ------------------------------------------------------------------ permissões
revoke all on public.clientes, public.cliente_contatos from public;
revoke all on function public.cliente_do_cnpj(text) from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.clientes, public.cliente_contatos from anon, authenticated';
    execute 'grant select, delete on public.clientes, public.cliente_contatos to authenticated';
    execute 'grant insert (cnpj, razao_social, nome_fantasia, tipo, email, telefone, cep, logradouro, numero, complemento, bairro, municipio, uf, dono_id) on public.clientes to authenticated';
    execute 'grant update (cnpj, razao_social, nome_fantasia, tipo, email, telefone, cep, logradouro, numero, complemento, bairro, municipio, uf, dono_id) on public.clientes to authenticated';
    execute 'grant insert (cliente_id, nome, cargo, telefone, email) on public.cliente_contatos to authenticated';
    execute 'grant update (nome, cargo, telefone, email) on public.cliente_contatos to authenticated';
    execute 'revoke all on function public.cliente_do_cnpj(text) from anon';
    execute 'grant execute on function public.cliente_do_cnpj(text) to authenticated';
  end if;
end $$;
