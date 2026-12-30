-- Desfaz a 0016 (negócios). Apaga as etapas, os negócios e o histórico: guarde antes o que precisar.
-- As funções de obra de rua voltam a ser as da 0014.
begin;
drop trigger if exists conta_nova_etapas on public.contas;
drop trigger if exists atendimento_leva_negocios on public.encaminhamentos;
drop trigger if exists devolver_com_negocio on public.encaminhamentos;
drop trigger if exists cliente_transferido on public.clientes;
drop table if exists public.negocio_historico cascade;
drop table if exists public.negocios cascade;
drop table if exists public.negocio_etapas cascade;
drop function if exists public.criar_negocio(text, bigint, bigint, numeric, date, text);
drop function if exists public.ordenar_etapas(bigint[]);
drop function if exists public.excluir_etapa(bigint, bigint);
drop function if exists public.criar_etapas_padrao(bigint);
drop function if exists public.conta_nova_etapas();
drop function if exists public.negocio_etapas_regras();
drop function if exists public.negocios_regras();
drop function if exists public.negocios_historico();
drop function if exists public.atendimento_leva_negocios();
drop function if exists public.devolver_com_negocio();
drop function if exists public.cliente_transferido();

create or replace function public.obras_rua_apagada()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.encaminhamentos where conta_id = old.conta_id and cno = old.cno;
  delete from public.acompanhamento  where conta_id = old.conta_id and cno = old.cno;
  delete from public.anotacoes       where conta_id = old.conta_id and cno = old.cno;
  delete from public.obra_clientes   where conta_id = old.conta_id and cno = old.cno;
  return old;
end $$;

create or replace function public.juntar_obra_rua(p_rua text, p_cno text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conta bigint := public.minha_conta();
  v_rua   public.obras_rua;
  v_quem  uuid;
begin
  if auth.uid() is null or v_conta is null then raise exception 'sem acesso' using errcode = '42501'; end if;
  select * into v_rua from public.obras_rua where cno = p_rua and conta_id = v_conta and cno_vinculado is null;
  if not found then raise exception 'obra de rua não encontrada' using errcode = '23503'; end if;
  if not public.eh_admin() and not public.encaminhada_para_mim(p_rua) then
    raise exception 'Só quem está atendendo a obra (ou o diretor) pode juntar.' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.obras where cno = p_cno) or not public.obra_na_area(p_cno) then
    raise exception 'Obra do CNO fora da sua área.' using errcode = 'P0001';
  end if;
  select vendedor_id into v_quem from public.encaminhamentos where conta_id = v_conta and cno = p_cno limit 1;
  if v_quem is not null then
    raise exception 'A obra do CNO já está em atendimento por %.', public.nome_de(v_quem) using errcode = 'P0001';
  end if;
  update public.encaminhamentos set cno = p_cno where conta_id = v_conta and cno = p_rua;
  delete from public.acompanhamento a where a.conta_id = v_conta and a.cno = p_cno
     and exists (select 1 from public.acompanhamento b where b.conta_id = v_conta and b.cno = p_rua and b.vendedor_id = a.vendedor_id);
  update public.acompanhamento set cno = p_cno where conta_id = v_conta and cno = p_rua;
  update public.anotacoes set cno = p_cno where conta_id = v_conta and cno = p_rua;
  insert into public.obra_clientes (conta_id, cno, cliente_id, definido_por)
    select v_conta, p_cno, oc.cliente_id, auth.uid() from public.obra_clientes oc where oc.conta_id = v_conta and oc.cno = p_rua
    on conflict (conta_id, cno) do update set cliente_id = excluded.cliente_id, definido_por = excluded.definido_por, definido_em = now();
  delete from public.obra_clientes where conta_id = v_conta and cno = p_rua;
  update public.obras_rua set cno_vinculado = p_cno, vinculado_em = now() where id = v_rua.id;
end $$;

delete from public._migracoes where nome = '0016_negocios.sql';
commit;
