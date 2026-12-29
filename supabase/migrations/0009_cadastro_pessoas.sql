-- 0009: o diretor cadastra pessoas da própria empresa pelo site (A2).
--
-- O cadastro passa pelo Worker do Cloudflare (worker/index.js), que guarda a chave secreta do
-- Supabase: ele confere quem pede (meu_acesso), cria o login com senha provisória e põe a pessoa
-- na conta do diretor (vincular_pessoa, que só a chave secreta pode chamar).
-- Quem cria login por fora do site (cadastro aberto ou painel do Supabase) fica sem empresa e não vê nada.
-- O admin da plataforma só pode ser alterado por ele mesmo.

-- quem está logado: conta, papel e se é admin da plataforma (vazio se desativado ou com a conta suspensa)
create or replace function public.meu_acesso()
returns table (id uuid, conta_id bigint, papel text, plataforma boolean)
language sql
stable
security definer
set search_path = public
as $$
  select p.id, p.conta_id, p.papel, p.plataforma
    from public.perfis p join public.contas c on c.id = p.conta_id
   where p.id = auth.uid() and p.ativo and c.situacao = 'ativa';
$$;

-- põe um login recém-criado (ou sem empresa) numa conta, com o papel escolhido pelo diretor
create or replace function public.vincular_pessoa(p_id uuid, p_conta bigint, p_papel text, p_nome text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if p_papel is null or p_papel not in ('diretor', 'representante') then
    raise exception 'papel inválido';
  end if;
  if not exists (select 1 from public.contas where id = p_conta and situacao = 'ativa') then
    raise exception 'conta inválida';
  end if;
  update public.perfis
     set conta_id = p_conta, papel = p_papel, ativo = true,
         nome = coalesce(nullif(left(trim(p_nome), 120), ''), nome)
   where id = p_id and (conta_id is null or conta_id = p_conta) and not plataforma;
  get diagnostics n = row_count;
  return n = 1;
end;
$$;

-- novos logins: a empresa vem só de app_metadata (definido pelo servidor). Sem isso, a pessoa
-- fica sem empresa até o diretor cadastrá-la. O primeiro usuário do sistema continua sendo
-- diretor da primeira conta e admin da plataforma.
create or replace function public.criar_perfil()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_primeiro boolean := not exists (select 1 from public.perfis);
  v_conta bigint;
  v_papel text;
begin
  v_conta := case when coalesce(new.raw_app_meta_data ->> 'conta_id', '') ~ '^[0-9]+$'
                  then (new.raw_app_meta_data ->> 'conta_id')::bigint end;
  if v_conta is not null and not exists (select 1 from public.contas where id = v_conta) then
    v_conta := null;
  end if;
  if v_primeiro then
    v_conta := coalesce(v_conta, (select min(id) from public.contas));
  end if;
  v_papel := case when v_primeiro then 'diretor'
                  when v_conta is not null and new.raw_app_meta_data ->> 'papel' in ('diretor', 'representante')
                    then new.raw_app_meta_data ->> 'papel'
                  else 'representante' end;
  insert into public.perfis (id, email, nome, papel, conta_id, plataforma)
  values (new.id, new.email,
          coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''), split_part(new.email, '@', 1)),
          v_papel, v_conta, v_primeiro)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- o diretor altera papel e acesso de quem é da conta, menos do admin da plataforma
drop policy if exists perfis_admin_altera on public.perfis;
create policy perfis_admin_altera on public.perfis for update to authenticated
  using ((select public.eh_admin()) and conta_id = (select public.minha_conta())
         and (not plataforma or (select public.eh_plataforma())))
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta())
              and (not plataforma or (select public.eh_plataforma())));

-- permissões
revoke all on function public.meu_acesso() from public;
revoke all on function public.vincular_pessoa(uuid, bigint, text, text) from public;
revoke execute on function public.criar_perfil() from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on function public.meu_acesso() from anon';
    execute 'grant execute on function public.meu_acesso() to authenticated';
    execute 'revoke all on function public.vincular_pessoa(uuid, bigint, text, text) from anon, authenticated';
    execute 'revoke execute on function public.criar_perfil() from anon, authenticated';
  end if;
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    execute 'grant execute on function public.vincular_pessoa(uuid, bigint, text, text) to service_role';
  end if;
end $$;
