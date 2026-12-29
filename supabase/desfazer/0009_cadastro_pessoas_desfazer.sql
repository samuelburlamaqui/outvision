-- Desfaz a migração 0009 (cadastro de pessoas pelo diretor) e volta ao formato da 0008.
-- Não fica na pasta de migrações: só roda se alguém mandar, numa transação só:
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -1 -f supabase/desfazer/0009_cadastro_pessoas_desfazer.sql
-- Para voltar até a v1.0, rode depois o 0008_contas_desfazer.sql.
-- As pessoas cadastradas pelo site continuam com login e na empresa em que foram cadastradas.

-- novos logins voltam a entrar sozinhos na empresa, quando há uma só (como na 0008)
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
  if v_conta is null or not exists (select 1 from public.contas where id = v_conta) then
    v_conta := (select min(id) from public.contas having count(*) = 1);
  end if;
  v_papel := case when v_primeiro then 'diretor'
                  when new.raw_app_meta_data ->> 'papel' in ('diretor', 'representante') then new.raw_app_meta_data ->> 'papel'
                  else 'representante' end;
  insert into public.perfis (id, email, nome, papel, conta_id, plataforma)
  values (new.id, new.email,
          coalesce(nullif(trim(new.raw_user_meta_data ->> 'nome'), ''), split_part(new.email, '@', 1)),
          v_papel, v_conta, v_primeiro)
  on conflict (id) do nothing;
  return new;
end;
$$;

-- o diretor volta a poder alterar qualquer pessoa da conta (como na 0008)
drop policy if exists perfis_admin_altera on public.perfis;
create policy perfis_admin_altera on public.perfis for update to authenticated
  using ((select public.eh_admin()) and conta_id = (select public.minha_conta()))
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta()));

drop function if exists public.vincular_pessoa(uuid, bigint, text, text);
drop function if exists public.meu_acesso();

delete from public._migracoes where nome = '0009_cadastro_pessoas.sql';
