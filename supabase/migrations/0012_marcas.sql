-- B1: marcas de cada empresa (o que ela representa), com a janela de compra na obra e a comissão.
-- A janela vai em % do prazo da obra (0 = início, 100 = fim previsto), igual às janelas que estavam fixas no site.
-- Todos da empresa leem as marcas (aparecem nas obras); só o diretor cadastra, muda ou exclui.

create table if not exists public.marcas (
  id           bigint generated always as identity primary key,
  conta_id     bigint not null default public.minha_conta() references public.contas(id) on delete cascade,
  nome         text not null,
  descricao    text,
  cor          text not null default '#3e4b7a',
  fase_ini     numeric(5,1) not null,
  fase_fim     numeric(5,1) not null,
  comissao_pct numeric(5,2),
  ativa        boolean not null default true,
  criado_em    timestamptz not null default now(),
  constraint marcas_nome_ok check (length(btrim(nome)) between 1 and 60),
  constraint marcas_descricao_ok check (descricao is null or length(descricao) <= 120),
  constraint marcas_cor_ok check (cor ~ '^#[0-9a-fA-F]{6}$'),
  constraint marcas_fase_ok check (fase_ini >= 0 and fase_fim <= 120 and fase_ini < fase_fim),
  constraint marcas_comissao_ok check (comissao_pct is null or (comissao_pct >= 0 and comissao_pct <= 100))
);
create unique index if not exists marcas_conta_nome on public.marcas (conta_id, lower(btrim(nome)));

-- as 4 marcas que estavam fixas no site passam a ser da empresa nº 1 (comissão em branco, o diretor preenche)
insert into public.marcas (conta_id, nome, descricao, cor, fase_ini, fase_fim)
select 1, m.nome, m.descricao, m.cor, m.ini, m.fim
  from (values ('Vibra', 'fios e cabos elétricos', '#c2621c', 30, 65),
               ('Mohawk', 'pisos e revestimentos (Eliane)', '#6250d6', 50, 85),
               ('Lorenzetti', 'louças, metais e chuveiros', '#0e9384', 60, 95),
               ('Assa Abloy', 'fechaduras, ferragens e portas', '#2d5c9c', 70, 100)) as m(nome, descricao, cor, ini, fim)
 where exists (select 1 from public.contas where id = 1)
   and not exists (select 1 from public.marcas where conta_id = 1);

-- ------------------------------------------------------------------ regras de acesso
alter table public.marcas enable row level security;
drop policy if exists marcas_ler on public.marcas;
create policy marcas_ler on public.marcas for select to authenticated
  using (conta_id = (select public.minha_conta()));
drop policy if exists marcas_diretor_insere on public.marcas;
create policy marcas_diretor_insere on public.marcas for insert to authenticated
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta()));
drop policy if exists marcas_diretor_altera on public.marcas;
create policy marcas_diretor_altera on public.marcas for update to authenticated
  using ((select public.eh_admin()) and conta_id = (select public.minha_conta()))
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta()));
drop policy if exists marcas_diretor_remove on public.marcas;
create policy marcas_diretor_remove on public.marcas for delete to authenticated
  using ((select public.eh_admin()) and conta_id = (select public.minha_conta()));

-- ------------------------------------------------------------------ permissões
-- conta_id não entra na lista: a marca nova sempre vai para a empresa de quem cadastra
revoke all on public.marcas from public;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    execute 'revoke all on public.marcas from anon, authenticated';
    execute 'grant select, delete on public.marcas to authenticated';
    execute 'grant insert (nome, descricao, cor, fase_ini, fase_fim, comissao_pct, ativa) on public.marcas to authenticated';
    execute 'grant update (nome, descricao, cor, fase_ini, fase_fim, comissao_pct, ativa) on public.marcas to authenticated';
  end if;
end $$;
