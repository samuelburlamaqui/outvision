-- Desfaz a 0014 (pescar obra, obra de rua e cliente de cada obra).
-- Apaga as obras de rua (com o atendimento, as etapas e as anotações delas) e as ligações obra ↔ cliente.
-- As obras pescadas continuam com quem pescou (viram encaminhamentos comuns). Guarde antes o que precisar.
begin;
drop trigger if exists obras_rua_apagada on public.obras_rua;
delete from public.encaminhamentos where cno like 'R%';
delete from public.acompanhamento  where cno like 'R%';
delete from public.anotacoes       where cno like 'R%';
drop trigger if exists encaminhada_liga_cliente on public.encaminhamentos;
drop trigger if exists encaminhamentos_obra on public.encaminhamentos;
drop trigger if exists acompanhamento_obra on public.acompanhamento;
drop trigger if exists anotacoes_obra on public.anotacoes;
drop table if exists public.obra_clientes cascade;
drop table if exists public.obras_rua cascade;
alter table public.encaminhamentos add constraint encaminhamentos_cno_fkey foreign key (cno) references public.obras (cno) on delete cascade;
alter table public.acompanhamento  add constraint acompanhamento_cno_fkey  foreign key (cno) references public.obras (cno) on delete cascade;
alter table public.anotacoes       add constraint anotacoes_cno_fkey       foreign key (cno) references public.obras (cno) on delete cascade;
-- regras de acesso como na 0011
drop policy if exists obras_ler on public.obras;
create policy obras_ler on public.obras for select to authenticated
  using ((uf in (select public.minhas_ufs()) or cod_municipio in (select public.meus_municipios()))
         and ((select public.eh_admin()) or cno in (select public.minhas_encaminhadas())));
drop policy if exists enc_ler on public.encaminhamentos;
create policy enc_ler on public.encaminhamentos for select to authenticated
  using (conta_id = (select public.minha_conta()) and (vendedor_id = auth.uid() or (select public.eh_admin())));
drop policy if exists enc_devolve on public.encaminhamentos;
drop policy if exists enc_admin_insere on public.encaminhamentos;
create policy enc_admin_insere on public.encaminhamentos for insert to authenticated
  with check ((select public.eh_admin()) and conta_id = (select public.minha_conta())
              and exists (select 1 from public.perfis p where p.id = vendedor_id and p.conta_id = encaminhamentos.conta_id and p.ativo)
              and exists (select 1 from public.obras o where o.cno = encaminhamentos.cno and public.pessoa_ve_uf(encaminhamentos.vendedor_id, o.uf)));
drop policy if exists anot_insere on public.anotacoes;
create policy anot_insere on public.anotacoes for insert to authenticated
  with check (autor_id = auth.uid() and conta_id = (select public.minha_conta())
              and (((select public.eh_admin()) and exists (select 1 from public.obras o where o.cno = anotacoes.cno))
                   or public.encaminhada_para_mim(cno)));
drop function if exists public.juntar_obra_rua(text, text);
drop function if exists public.salvar_obra_rua(bigint, jsonb);
drop function if exists public.encaminhada_liga_cliente();
drop function if exists public.definir_cliente_obra(text, bigint);
drop function if exists public.pescar_obra(text, bigint);
drop function if exists public.nome_de(uuid);
drop function if exists public.posso_usar_cliente(bigint);
drop function if exists public.clientes_com_dono();
drop function if exists public.clientes_das_obras();
drop function if exists public.dono_de_cliente_da_obra(text);
drop function if exists public.uf_da_obra(text);
drop function if exists public.obra_na_area(text);
drop function if exists public.obras_rua_apagada();
drop function if exists public.conferir_obra();
drop function if exists public.duracao_meses(text, numeric, text);
delete from public._migracoes where nome = '0014_pescar_obras.sql';
commit;
