"use strict";
/* radar de obras — app (diretores e representantes)
   Dados no Supabase; as regras de quem vê o quê estão no banco (Row Level Security).
   Telas: #todas (admin), #minhas (todos), #equipe (admin). */
(function () {
  // ------------------------------------------------------------ regras (espelho de pipeline/regras.py)
  // Apresentação / especificação é igual para todas as empresas; as marcas vêm do cadastro de cada empresa (tabela marcas)
  const APRESENTACAO = { nome: "Apresentação / especificação", curto: "Apresentação", desc: "apresentar a representação e entrar na especificação", ini: 0, fim: 30, cor: "var(--apresentacao)", fixa: true };
  // usadas só se o cadastro de marcas ainda não existir no banco (logo depois de publicar)
  const MARCAS_PADRAO = [
    { id: null, nome: "Vibra", descricao: "fios e cabos elétricos", cor: "#c2621c", fase_ini: 30, fase_fim: 65, comissao_pct: null, ativa: true },
    { id: null, nome: "Mohawk", descricao: "pisos e revestimentos (Eliane)", cor: "#6250d6", fase_ini: 50, fase_fim: 85, comissao_pct: null, ativa: true },
    { id: null, nome: "Lorenzetti", descricao: "louças, metais e chuveiros", cor: "#0e9384", fase_ini: 60, fase_fim: 95, comissao_pct: null, ativa: true },
    { id: null, nome: "Assa Abloy", descricao: "fechaduras, ferragens e portas", cor: "#2d5c9c", fase_ini: 70, fase_fim: 100, comissao_pct: null, ativa: true },
  ];
  let JANELAS = [APRESENTACAO], PRODUTOS = [];
  const ordemMarca = (a, b) => (a.fase_ini - b.fase_ini) || (a.fase_fim - b.fase_fim) || a.nome.localeCompare(b.nome, "pt-BR");
  function definirMarcas(lista) {
    E.marcas = (lista || []).map((m) => ({ ...m, fase_ini: Number(m.fase_ini), fase_fim: Number(m.fase_fim),
      comissao_pct: m.comissao_pct == null ? null : Number(m.comissao_pct) })).sort(ordemMarca);
    PRODUTOS = E.marcas.filter((m) => m.ativa).map((m) => ({ id: m.id, nome: m.nome, curto: m.nome, desc: m.descricao || "",
      ini: m.fase_ini, fim: m.fase_fim, cor: m.cor, marca: true }));
    JANELAS = [APRESENTACAO, ...PRODUTOS];
  }
  const FASES = [[15, "Início / fundação"], [45, "Estrutura"], [70, "Alvenaria e instalações"], [95, "Acabamento"],
    [115, "Finalização"], [Infinity, "Provavelmente concluída"]];
  // "Todas as obras" (admin) = view obras_radar no banco: ativas, iniciadas desde 2023, qualquer área, sem infraestrutura
  const QUALIF = { "0053": "Construtora", "0057": "Dono da obra", "0064": "Incorporador", "0070": "Proprietário do imóvel",
    "0109": "Consórcio", "0110": "Construção em nome coletivo", "0111": "Líder de consórcio" };
  const ICONE = { "Residencial multifamiliar": "predio", "Comercial salas e lojas": "loja", "Galpão industrial": "galpao",
    "Residencial unifamiliar": "casa", "Conjunto habitacional popular": "conjunto", "Casa popular": "casa", "Edifício de Garagens": "garagem" };
  const COLS = "cno,nome,responsavel,cnpj,qualificacao,situacao,data_inicio,data_registro,municipio,bairro,tipo_logradouro," +
    "logradouro,numero,complemento,cep,area_principal,destinacao,destinacoes,categoria,vinculadas,prazo_meses,primeira_vez_em,uf";
  const ESCALA_MAX = 130, LOTE = 40, LOTE_LISTA = 100, AREA_SUSPEITA = 300000, PAGINA = 1000;
  // nomes curtos dos tipos, para a lista
  const TIPO_CURTO = { "Residencial multifamiliar": "Prédio residencial", "Comercial salas e lojas": "Comercial",
    "Galpão industrial": "Galpão", "Residencial unifamiliar": "Casa", "Conjunto habitacional popular": "Conjunto habitacional",
    "Casa popular": "Casa popular", "Edifício de Garagens": "Garagem" };
  // forma de ver (lista ou fichas) fica lembrada neste aparelho
  const lerModo = () => { try { return localStorage.getItem("radar-modo") || "lista"; } catch (e) { return "lista"; } };
  const gravarModo = (m) => { try { localStorage.setItem("radar-modo", m); } catch (e) { /* sem armazenamento: só nesta sessão */ } };

  // ------------------------------------------------------------ utilidades
  const nf = new Intl.NumberFormat("pt-BR");
  // estados: nome e preposição ("no Pará", "na Bahia", "em São Paulo")
  const ESTADOS = { AC: ["Acre", "no"], AL: ["Alagoas", "em"], AP: ["Amapá", "no"], AM: ["Amazonas", "no"], BA: ["Bahia", "na"],
    CE: ["Ceará", "no"], DF: ["Distrito Federal", "no"], ES: ["Espírito Santo", "no"], GO: ["Goiás", "em"], MA: ["Maranhão", "no"],
    MT: ["Mato Grosso", "em"], MS: ["Mato Grosso do Sul", "em"], MG: ["Minas Gerais", "em"], PA: ["Pará", "no"], PB: ["Paraíba", "na"],
    PR: ["Paraná", "no"], PE: ["Pernambuco", "em"], PI: ["Piauí", "no"], RJ: ["Rio de Janeiro", "no"], RN: ["Rio Grande do Norte", "no"],
    RS: ["Rio Grande do Sul", "no"], RO: ["Rondônia", "em"], RR: ["Roraima", "em"], SC: ["Santa Catarina", "em"], SP: ["São Paulo", "em"],
    SE: ["Sergipe", "em"], TO: ["Tocantins", "no"] };
  const DE = { no: "do", na: "da", em: "de" };
  // a área da empresa: "no Pará" / "do Pará" / "no PA"; com mais de um estado, "na sua área"
  const umEstado = () => (E.ufs && E.ufs.length === 1 ? E.ufs[0] : null);
  const noEstado = (sigla, uf) => { const u = uf || umEstado(), e = u && ESTADOS[u]; return e ? `${e[1]} ${sigla ? u : e[0]}` : "na sua área"; };
  const doEstado = (uf) => { const u = uf || umEstado(), e = u && ESTADOS[u]; return e ? `${DE[e[1]]} ${e[0]}` : "da sua área"; };
  const nomeEstado = (u) => (ESTADOS[u] || [u])[0];
  // a pessoa pode receber obras deste estado? (o banco confere de novo ao encaminhar)
  const podeVerUF = (p, uf) => !uf || p.plataforma || ((E.areaConta || []).includes(uf) && (!p.ufs || p.ufs.includes(uf)));
  const $ = (id) => document.getElementById(id);
  const sem = (s) => (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const dataBR = (iso) => (iso ? iso.slice(8, 10) + "/" + iso.slice(5, 7) + "/" + iso.slice(0, 4) : "–");
  const ico = (n) => `<svg class="ico" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  const fmtCnpj = (s) => (/^[0-9A-Z]{12}\d{2}$/.test(s || "") ? `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 8)}/${s.slice(8, 12)}-${s.slice(12)}` : s || "");
  const limparCnpj = (s) => String(s || "").toUpperCase().replace(/[^0-9A-Z]/g, "");
  // CNPJ válido: os 12 primeiros podem ter letras (CNPJ alfanumérico, a partir de jul/2026); o banco confere de novo
  function cnpjValido(c) {
    if (!/^[0-9A-Z]{12}\d{2}$/.test(c) || /^(.)\1{13}$/.test(c)) return false;
    const v = [...c].map((ch) => ch.charCodeAt(0) - 48);
    const dv = (pesos) => { const r = pesos.reduce((a, p, i) => a + v[i] * p, 0) % 11; return r < 2 ? 0 : 11 - r; };
    return dv([5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === v[12] && dv([6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]) === v[13];
  }
  const fmtCnpjsNoTexto = (t) => (t || "").replace(/\b\d{14}\b/g, fmtCnpj);
  const fmtCno = (s) => (s && s.length === 12 ? `${s.slice(0, 2)}.${s.slice(2, 5)}.${s.slice(5, 10)}/${s.slice(10)}` : s);
  const HOJE = new Date(); HOJE.setHours(0, 0, 0, 0);
  const NEWS_DESDE = Date.parse("2026-11-23T11:00:00Z"), NEWS_DIAS = 7;
  const rotAtualizacao = () => (E.atualizacao ? `· dados atualizados em ${E.atualizacao.toLocaleDateString("pt-BR")}` : "");

  // Texto do cadastro vem TODO EM MAIÚSCULAS; vira "Título" para ler o dia inteiro.
  const SIGLAS = new Set(("LTDA SA SPE EIRELI ME EPP CNPJ PA UBS EMEF EMEIF EMEI UFPA UFOPA UFRA IFPA SEDUC SESAU SESPA SEDOP " +
    "SESAN CEP BR II III IV VI VII VIII IX XI XII XIII MRV DNIT CRAS CAPS UPA SENAI SESC SESI SEBRAE BB CEF INSS TRT TRE " +
    "TJPA MPPA COHAB CDP FII PCB SS CT PAC FL CPH HU SAAE COSANPA CELPA").split(" "));
  const MINUS = new Set("de da do das dos e em na no nas nos a o as os para com por ao à".split(" "));
  function titulo(s) {
    if (!s) return "";
    if (/[a-zà-ÿ]/.test(s)) return s;
    return s.toLowerCase().split(/(\s+|-|\/|\(|\))/).map((w, i) => {
      if (!w || /^(\s+|-|\/|\(|\))$/.test(w)) return w;
      const up = w.toUpperCase(), limpo = up.replace(/[.,;:]/g, "");
      if (SIGLAS.has(limpo)) return up;
      if (i > 0 && MINUS.has(w)) return w;
      if (/^\d/.test(w) || /^[a-z]\.?,?$/.test(w)) return up;
      if (w.length <= 3 && !/[aeiouáéíóúâêôãõày]/.test(w)) return up;
      return w.charAt(0).toUpperCase() + w.slice(1);
    }).join("");
  }
  function endereco(o) {
    const sn = ["SN", "S/N", "0", "00", "S.N", "S N"];
    const partes = [[o.tipo_logradouro, o.logradouro].filter(Boolean).join(" "), sn.includes((o.numero || "").toUpperCase()) ? "" : o.numero];
    let s = partes.filter(Boolean).join(", ");
    if (o.complemento) s += " - " + o.complemento;
    return s;
  }
  function linkMapa(o) {
    const q = `${endereco(o)}, ${o.bairro || ""}, ${o.municipio} - ${o.uf || umEstado() || ""}, ${o.cep || ""}`;
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  }
  let toastTimer;
  function toast(msg) {
    const t = $("toast"); t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => (t.hidden = true), 2600);
  }
  function falha(err, contexto) {
    console.error(contexto, err);
    const m = (err && (err.message || err.error_description)) || String(err);
    toast((contexto ? contexto + ": " : "") + (/row-level security|permission/i.test(m) ? "sem permissão para isso." : m));
  }

  // ------------------------------------------------------------ estado
  const E = {
    sb: null, eu: null, perfis: [], marcas: [], marcasSemBanco: false, clientes: new Map(), cliPorBasico: new Map(), cliPorCnpj: new Map(), clientesSemBanco: false, cliObra: new Map(), donoBasico: new Map(), pescaSemBanco: false, ruaRaw: new Map(), ruaSemBanco: false, obras: new Map(), enc: [], acomp: new Map(), notas: new Map(), etapas: [], negocios: [], negSemBanco: true,
    vista: "", filtros: {}, lista: [], mostradas: 0, baseNova: null, modo: lerModo(),
    links: new Map(), empresas: new Map(), salvas: new Set(), construtoras: new Map(), temEmpresas: false,
  };
  // diretor = admin da conta (também representante); cada conta só recebe do banco os próprios dados
  const MARCA_COLS = "id,nome,descricao,cor,fase_ini,fase_fim,comissao_pct,ativa";
  let PERFIL_COLS = "id,nome,email,papel,ativo,plataforma,conta_id,ufs";
  const ehAdmin = () => E.eu && (E.eu.papel === "diretor" || E.eu.papel === "admin"); // "admin" = nome antigo (v1.0)
  const nomeDe = (id) => { const p = E.perfis.find((x) => x.id === id); return p ? p.nome || p.email : "—"; };
  const encDe = (cno) => E.enc.filter((e) => e.cno === cno);
  const minha = (cno) => E.enc.some((e) => e.cno === cno && e.vendedor_id === E.eu.id);
  const acompDe = (cno, vid) => E.acomp.get(cno + "|" + vid);

  // ------------------------------------------------------------ telas
  function mostrar(qual) {
    $("tela-entrada").hidden = qual !== "entrada";
    $("tela-msg").hidden = qual !== "msg";
    $("tela-app").hidden = qual !== "app";
  }
  function msg(texto, acao) {
    $("msg-texto").innerHTML = esc(texto) + (acao ? `<br><br><button class="btn" type="button" id="msg-acao">${esc(acao.rotulo)}</button>` : "");
    if (acao) $("msg-acao").onclick = acao.fn;
    // o radar só gira enquanto carrega; em mensagem de erro ele para
    $("tela-msg").classList.toggle("parado", !!acao || !/^Carregando/.test(texto));
    mostrar("msg");
  }
  function mostrarEntrada() {
    E.eu = null;
    $("erro-entrada").hidden = true; $("aviso-entrada").hidden = true;
    $("form-entrada").hidden = false; $("form-primeira-senha").hidden = true;
    mostrar("entrada");
    setTimeout(() => $("email").focus(), 50);
  }

  // ------------------------------------------------------------ dados
  async function paginar(montar) {
    const out = [];
    for (let i = 0; ; i += PAGINA) {
      const { data, error } = await montar().range(i, i + PAGINA - 1);
      if (error) throw error;
      out.push(...data);
      if (data.length < PAGINA) break;
    }
    return out;
  }
  function calcular(o) {
    const ini = o.data_inicio ? new Date(o.data_inicio + "T00:00:00") : null;
    o.meses = ini ? Math.max(0, (HOJE - ini) / 86400000 / 30.44) : null;
    o.prazo = Number(o.prazo_meses) || 12;
    o.pct = o.meses == null ? null : (100 * o.meses) / o.prazo;
    o.fase = o.pct == null ? "Sem data de início" : FASES.find((f) => o.pct < f[0])[1];
    o.janelas = o.pct == null ? [] : JANELAS.filter((j) => o.pct >= j.ini && o.pct < j.fim);
    o.passou = o.pct != null && o.pct >= 115;
    o.area = o.area_principal == null ? null : Number(o.area_principal);
    o.susp = o.area != null && o.area > AREA_SUSPEITA;
    o.cnpjF = fmtCnpj(o.cnpj);
    o.tNome = titulo(o.nome); o.tResp = titulo(o.responsavel); o.tBairro = titulo(o.bairro); o.tMun = titulo(o.municipio) + (E.ufs && E.ufs.length > 1 && o.uf ? " · " + o.uf : "");
    o.tEnd = titulo(endereco(o)); o.tVinc = titulo(fmtCnpjsNoTexto(o.vinculadas));
    o.busca = sem([o.nome, o.responsavel, o.cnpj, o.cnpjF, o.bairro, o.municipio, endereco(o), o.vinculadas, o.cno, o.destinacoes].join(" "));
    return o;
  }
  async function carregarTudo() {
    const sb = E.sb;
    const [perfis, enc, acomp, notas] = await Promise.all([
      paginar(() => sb.from("perfis").select(PERFIL_COLS).order("nome")),
      paginar(() => sb.from("encaminhamentos").select("cno,vendedor_id,encaminhado_em,encaminhado_por").order("cno")),
      paginar(() => sb.from("acompanhamento").select("cno,vendedor_id,status,proxima_acao,atualizado_em").order("cno")),
      paginar(() => sb.from("anotacoes").select("cno").order("cno")),
    ]);
    E.perfis = perfis; E.enc = enc;
    await carregarClientes();
    await carregarLigacoes();
    await carregarNegocios();
    E.acomp = new Map(acomp.map((a) => [a.cno + "|" + a.vendedor_id, a]));
    E.notas = new Map(); notas.forEach((n) => E.notas.set(n.cno, (E.notas.get(n.cno) || 0) + 1));

    let obras;
    {
      try {
        obras = await paginar(() => sb.from("obras_radar").select(COLS).order("cno"));
      } catch (e) { // banco ainda sem a view: mesmo recorte direto na tabela
        obras = await paginar(() => sb.from("obras").select(COLS).eq("situacao", "02").gte("data_inicio", "2023-01-01")
          .gt("area_principal", 0).is("motivo_infra", null).order("cno"));
      }
      obras.forEach((o) => (o.recorte = true));
      const tem = new Set(obras.map((o) => o.cno));
      const faltam = [...new Set([...enc.map((e) => e.cno), ...E.negocios.map((n) => n.cno)])].filter((c) => !tem.has(c) && !c.startsWith("R"));
      for (let i = 0; i < faltam.length; i += 150) {
        const { data, error } = await sb.from("obras").select(COLS).in("cno", faltam.slice(i, i + 150));
        if (error) throw error;
        obras.push(...data);
      }
    }
    obras.push(...await carregarRua());
    E.obras = new Map(obras.map((o) => [o.cno, calcular(o)]));
    await carregarEmpresas();
    // "Obra Nova" (etiqueta) = obra que entrou na base nos últimos NEWS_DIAS dias, contando só as atualizações
    // feitas depois de NEWS_DESDE (as obras que já estavam na base não recebem a etiqueta)
    const limite = Math.max(NEWS_DESDE, Date.now() - NEWS_DIAS * 86400000);
    obras.forEach((o) => { const t = new Date(o.primeira_vez_em).getTime(); o.nova = !o.rua && t > limite; });
    // data da última atualização das obras (mostrada no lugar de "fase calculada para hoje")
    try {
      const { data, error } = await sb.rpc("ultima_atualizacao");
      E.atualizacao = !error && data && data[0] ? new Date(data[0].em) : null;
    } catch (e) { E.atualizacao = null; }
  }

  // empresas ligadas às obras carregadas, e as construtoras salvas pelo usuário
  async function carregarEmpresas() {
    const sb = E.sb, emBlocos = (lista, n) => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n));
    try {
      const CL = "cno,cnpj,cnpj_basico,papel,qualificacao,ativo";
      const links = [];
      let fora = [...E.obras.keys()].filter((c) => !c.startsWith("R"));
      {
        try {
          links.push(...await paginar(() => sb.from("obra_empresas_radar").select(CL).order("cno").order("cnpj").order("papel").order("qualificacao")));
          fora = [...E.obras.values()].filter((o) => !o.recorte && !o.rua).map((o) => o.cno);
        } catch (e) { /* sem a view: busca por blocos */ }
      }
      const partes = await Promise.all(emBlocos(fora, 150).map((b) => sb.from("obra_empresas").select(CL).in("cno", b)));
      partes.forEach(({ data, error }) => { if (error) throw error; links.push(...data); });
      const basicos = [...new Set(links.map((l) => l.cnpj_basico))];
      const [emps, salvas] = await Promise.all([
        Promise.all(emBlocos(basicos, 150).map((b) => sb.from("empresas_resumo").select("cnpj_basico,nome,cnpjs,obras_total,obras_ativas,primeira_obra,ultima_obra").in("cnpj_basico", b))),
        paginar(() => sb.from("empresas_salvas").select("cnpj_basico").eq("usuario_id", E.eu.id).order("cnpj_basico")),
      ]);
      E.empresas = new Map();
      emps.forEach(({ data, error }) => { if (error) throw error; data.forEach((e) => E.empresas.set(e.cnpj_basico, e)); });
      E.links = new Map();
      links.forEach((l) => { if (!E.links.has(l.cno)) E.links.set(l.cno, []); E.links.get(l.cno).push(l); });
      E.salvas = new Set(salvas.map((x) => x.cnpj_basico));
      E.temEmpresas = true;
      montarConstrutoras();
    } catch (e) {
      console.warn("construtoras indisponíveis", e);
      E.temEmpresas = false;
    }
  }

  // ------------------------------------------------------------ entrada e sessão
  async function iniciar() {
    const cfg = window.RADAR_CONFIG;
    if (!cfg || !window.supabase) {
      msg("O site está sem a configuração do banco de dados. Abra a página /checagem.html para ver o que falta.");
      return;
    }
    E.sb = window.supabase.createClient(cfg.supabaseUrl, cfg.supabaseKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    E.sb.auth.onAuthStateChange((evento) => { if (evento === "SIGNED_OUT") mostrarEntrada(); });
    const { data } = await E.sb.auth.getSession();
    let naoManter = false;
    try { naoManter = localStorage.getItem("radar-manter") === "0" && !sessionStorage.getItem("radar-aberto"); } catch (e) { /* sem armazenamento */ }
    if (data && data.session && naoManter) { await E.sb.auth.signOut(); return mostrarEntrada(); }
    if (data && data.session) await entrar(data.session.user);
    else mostrarEntrada();
  }
  async function entrar(user) {
    msg("Carregando obras…");
    try {
      let { data: perfil, error } = await E.sb.from("perfis").select(PERFIL_COLS).eq("id", user.id).maybeSingle();
      if (error && /ufs/.test(error.message || "")) {
        PERFIL_COLS = PERFIL_COLS.replace(",ufs", "");
        ({ data: perfil, error } = await E.sb.from("perfis").select(PERFIL_COLS).eq("id", user.id).maybeSingle());
      }
      if (error) throw error;
      if (!perfil) return msg("Seu usuário não tem perfil no sistema. Fale com o administrador.", { rotulo: "Sair", fn: sair });
      if (!perfil.ativo) return msg("Seu acesso está desativado. Fale com o diretor da sua empresa.", { rotulo: "Sair", fn: sair });
      if (perfil.conta_id == null) return msg("Seu login ainda não faz parte de nenhuma empresa. Peça ao diretor da sua empresa para cadastrar você no radar de obras.", { rotulo: "Sair", fn: sair });
      if (precisaTrocarSenha(user)) {
        try { const { data } = await E.sb.auth.getUser(); if (data && data.user) user = data.user; } catch (e) { /* usa o que já tem */ }
        if (precisaTrocarSenha(user)) return pedirSenhaNova(user, perfil);
      }
      E.eu = perfil;
      const [{ data: areas, error: eArea }, est, mar] = await Promise.all([
        E.sb.from("conta_areas").select("uf,cod_municipio").eq("conta_id", perfil.conta_id),
        E.sb.rpc("meus_estados"),
        E.sb.from("marcas").select(MARCA_COLS).order("fase_ini")]);
      if (eArea) throw eArea;
      // cadastro de marcas ainda não instalado no banco: usa as 4 de antes, sem poder editar
      E.marcasSemBanco = !!mar.error;
      if (mar.error) console.warn("marcas:", mar.error.message);
      definirMarcas(mar.error ? MARCAS_PADRAO : mar.data);
      E.areaConta = [...new Set((areas || []).map((a) => a.uf))].sort();
      E.ufs = est && !est.error && Array.isArray(est.data)
        ? [...new Set(est.data.map((x) => (typeof x === "string" ? x : Object.values(x || {})[0])).filter(Boolean))].sort()
        : E.areaConta.filter((u) => !perfil.ufs || perfil.ufs.includes(u));
      const u = umEstado();
      $("menu-regiao").textContent = u ? (ESTADOS[u] || [u])[0] : E.ufs.join(" · ");
      $("menu-regiao").hidden = !E.ufs.length;
      await carregarTudo();
    } catch (e) {
      console.error(e);
      return msg("Não foi possível carregar os dados (" + (e.message || e) + "). Recarregue a página.", { rotulo: "Sair", fn: sair });
    }
    $("eu-nome").textContent = E.eu.nome || E.eu.email;
    $("eu-email").textContent = E.eu.nome ? E.eu.email || "" : "";
    $("eu-inicial").textContent = ((E.eu.nome || E.eu.email || "?").trim()[0] || "?").toUpperCase();
    try { sessionStorage.setItem("radar-aberto", "1"); } catch (e) { /* sem armazenamento */ }
    mostrar("app");
    rota();
  }
  // senha provisória (criada pelo diretor): a pessoa cria a dela antes de entrar
  const precisaTrocarSenha = (user) => !!(user && user.user_metadata && user.user_metadata.trocar_senha === true);
  function pedirSenhaNova(user, perfil) {
    E.eu = null;
    const nome = String(perfil.nome || "").trim().split(/\s+/)[0];
    $("ps-sub").textContent = `${nome ? "Olá, " + nome + "! " : ""}Você entrou com uma senha provisória. Crie a sua para continuar.`;
    $("ps-email").value = user.email || "";
    $("ps-senha").value = ""; $("ps-confirma").value = ""; $("ps-erro").hidden = true;
    $("form-entrada").hidden = true; $("form-primeira-senha").hidden = false;
    mostrar("entrada");
    setTimeout(() => $("ps-senha").focus(), 50);
  }
  function erroDeSenha(error) {
    const m = (error && error.message) || String(error);
    if (/different from the old/i.test(m)) return "A senha nova precisa ser diferente da provisória.";
    if (/weak|at least|characters|pwned|leaked/i.test(m)) return "Senha fraca ou muito comum. Use pelo menos 8 caracteres, com letras e números.";
    if (/reauthenticat|recent/i.test(m)) return "Por segurança, saia, entre de novo e troque a senha logo em seguida.";
    if (/fetch|network/i.test(m)) return "Sem conexão com o servidor. Confira a internet e tente de novo.";
    return m;
  }
  $("form-primeira-senha").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const s = $("ps-senha").value, c = $("ps-confirma").value;
    const erro = (t) => { $("ps-erro").textContent = t; $("ps-erro").hidden = false; };
    if (s.length < 8) return erro("A senha precisa ter pelo menos 8 caracteres.");
    if (s !== c) return erro("As duas senhas não são iguais.");
    const btn = $("ps-salvar"); btn.disabled = true; $("ps-erro").hidden = true;
    const { data, error } = await E.sb.auth.updateUser({ password: s, data: { trocar_senha: false } });
    btn.disabled = false;
    if (error) return erro(erroDeSenha(error));
    $("ps-senha").value = ""; $("ps-confirma").value = "";
    toast("Senha criada");
    await entrar(data.user);
  });
  $("ps-sair").addEventListener("click", () => sair());
  $("ps-ver").addEventListener("click", () => {
    const ver = $("ps-senha").type === "password";
    ["ps-senha", "ps-confirma"].forEach((i) => ($(i).type = ver ? "text" : "password"));
    $("ps-ver").setAttribute("aria-pressed", String(ver));
    $("ps-ver").setAttribute("aria-label", ver ? "Ocultar senha" : "Mostrar senha");
    $("ps-ver").innerHTML = `<svg class="ico"><use href="#i-${ver ? "olho-fechado" : "olho"}"/></svg>`;
  });
  async function sair() {
    await E.sb.auth.signOut();
    mostrarEntrada();
  }
  $("form-entrada").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = $("btn-entrar"); btn.disabled = true; $("erro-entrada").hidden = true;
    const { data, error } = await E.sb.auth.signInWithPassword({ email: $("email").value.trim(), password: $("senha").value });
    btn.disabled = false;
    if (error) {
      $("erro-entrada").textContent = /invalid login/i.test(error.message) ? "E-mail ou senha incorretos."
        : /fetch|network/i.test(error.message) ? "Sem conexão com o servidor. Confira a internet e tente de novo." : error.message;
      $("erro-entrada").hidden = false;
      return;
    }
    $("senha").value = "";
    try { localStorage.setItem("radar-manter", $("manter").checked ? "1" : "0"); sessionStorage.setItem("radar-aberto", "1"); } catch (e) { /* sem armazenamento */ }
    await entrar(data.user);
  });
  $("btn-sair").addEventListener("click", () => { abrirConta(false); sair(); });
  // mostrar/ocultar a senha
  $("ver-senha").addEventListener("click", () => {
    const ver = $("senha").type === "password";
    $("senha").type = ver ? "text" : "password";
    $("ver-senha").setAttribute("aria-pressed", String(ver));
    $("ver-senha").setAttribute("aria-label", ver ? "Ocultar senha" : "Mostrar senha");
    $("ver-senha").innerHTML = `<svg class="ico"><use href="#i-${ver ? "olho-fechado" : "olho"}"/></svg>`;
  });
  // os acessos são criados pelo diretor da empresa; a senha provisória nova também
  $("esqueci").addEventListener("click", () => {
    $("aviso-entrada").textContent = "Peça ao diretor da sua empresa uma senha provisória nova. No próximo acesso, o sistema pede para você criar a sua.";
    $("aviso-entrada").hidden = false;
  });
  $("btn-senha").addEventListener("click", () => { abrirConta(false); $("nova-senha").value = ""; $("erro-senha").hidden = true; $("dlg-senha").showModal(); });
  $("btn-salvar-senha").addEventListener("click", async () => {
    const s = $("nova-senha").value;
    if (s.length < 8) { $("erro-senha").textContent = "A senha precisa ter pelo menos 8 caracteres."; $("erro-senha").hidden = false; return; }
    const { error } = await E.sb.auth.updateUser({ password: s, data: { trocar_senha: false } });
    if (error) { $("erro-senha").textContent = erroDeSenha(error); $("erro-senha").hidden = false; return; }
    $("dlg-senha").close(); toast("Senha alterada");
  });

  // ------------------------------------------------------------ navegação
  function rota() {
    if (!E.eu) return;
    let v = (location.hash || "").replace("#", "");
    if (!["todas", "minhas", "negocios", "construtoras", "clientes", "importacao", "insights", "marcas", "equipe"].includes(v) || (!ehAdmin() && ["importacao", "insights", "marcas", "equipe"].includes(v)) || (!ehAdmin() && v === "todas" && E.pescaSemBanco)) v = ehAdmin() ? "todas" : "minhas";
    E.vista = v;
    if (location.hash.replace("#", "") !== v) history.replaceState(null, "", "#" + v);
    renderAbas();
    renderVista();
  }
  window.addEventListener("hashchange", rota);
  function renderAbas() {
    const minhas = new Set(E.enc.filter((e) => e.vendedor_id === E.eu.id).map((e) => e.cno)).size;
    const abas = [];
    if (ehAdmin() || !E.pescaSemBanco) abas.push(["todas", "Todas as obras", [...E.obras.values()].filter((o) => o.recorte).length]);
    abas.push(["minhas", "Minhas obras", minhas]);
    if (!E.negSemBanco) abas.push(["negocios", "Negócios", E.negocios.filter(negAberto).length]);
    abas.push(["construtoras", "Construtoras", E.construtoras.size]);
    abas.push(["clientes", "Clientes", E.clientes.size]);
    if (ehAdmin()) abas.push(["importacao", "Importação", null]);
    if (ehAdmin()) abas.push(["insights", "Insights", null]);
    if (ehAdmin()) abas.push(["marcas", "Marcas", E.marcas.filter((m) => m.ativa).length]);
    if (ehAdmin()) abas.push(["equipe", "Equipe", E.perfis.length]);
    const ICO_MENU = { todas: "radar", minhas: "pin", negocios: "quadro", construtoras: "predio", clientes: "cliente", importacao: "importar", insights: "grafico", marcas: "marca", equipe: "equipe" };
    $("abas").innerHTML = abas.map(([id, rot, n]) =>
      `<a href="#${id}" ${E.vista === id ? 'aria-current="page"' : ""}>${ico(ICO_MENU[id])}<span>${esc(rot)}</span>${n == null ? "" : `<span class="cont">${nf.format(n)}</span>`}</a>`).join("");
    const [tit, sub] = TITULOS[E.vista] ? TITULOS[E.vista](ehAdmin()) : ["", ""];
    $("titulo-pagina").textContent = tit; $("sub-pagina").textContent = sub;
    estadoMenu();
    document.title = tit ? `${tit} · radar de obras` : "radar de obras";
  }
  // título e subtítulo de cada página (os da lista são os do guia da marca)
  const TITULOS = {
    todas: (adm) => ["Obras no radar", adm ? "Obras prontas para prospectar." : "Obras prontas para prospectar. Pesque uma obra livre para atendê-la."],
    minhas: () => ["Minhas obras", "Obras que você está atendendo, com os negócios e a próxima ação."],
    negocios: (adm) => ["Negócios", adm ? "Os negócios da equipe, um por obra e marca, em cada etapa." : "Os seus negócios, um por obra e marca, em cada etapa."],
    construtoras: () => ["Construtoras", "Empresas responsáveis pelas obras, com as que estão na janela agora."],
    clientes: (adm) => ["Clientes", adm ? "Os clientes da empresa, com contatos e responsável." : "Os seus clientes, com contatos."],
    importacao: () => ["Importação de construtoras", "Em teste: cruze uma planilha de construtoras com as obras ativas de cada CNPJ."],
    insights: () => ["Insights", "Demanda prevista por marca, mercado e mapa das obras."],
    marcas: () => ["Marcas", "As marcas que a empresa representa, com a janela de compra na obra e a comissão."],
    equipe: () => ["Equipe", "Negócios de cada pessoa e acesso ao sistema."],
  };
  // Menu: na tela larga alterna entre aberto e trilho (só ícones), e a escolha fica guardada;
  // no tablet fica em trilho e, aberto, passa por cima do conteúdo; no celular vira gaveta, aberta pelo ☰.
  const LARGA_MENU = window.matchMedia("(min-width: 1100px)");
  const MEDIA_MENU = window.matchMedia("(min-width: 768px)");
  function estadoMenu() {
    const app = $("tela-app"), larga = LARGA_MENU.matches, media = !larga && MEDIA_MENU.matches;
    const trilho = larga ? app.classList.contains("menu-recolhido") : media && !app.classList.contains("menu-aberto");
    app.classList.toggle("trilho", trilho);
    const rot = trilho ? "Expandir menu" : larga || media ? "Recolher menu" : "Fechar menu";
    const b = $("btn-recolher");
    b.querySelector("span").textContent = rot;
    b.setAttribute("aria-label", rot);
    b.setAttribute("aria-expanded", String(!trilho));
    if (trilho) b.title = rot; else b.removeAttribute("title");
    $("abas").querySelectorAll("a").forEach((a) => {
      const n = a.querySelector(".cont");
      if (trilho) a.title = a.querySelector("span").textContent + (n ? ` (${n.textContent})` : ""); else a.removeAttribute("title");
    });
  }
  function abrirMenu(abrir) {
    $("tela-app").classList.toggle("menu-aberto", abrir);
    $("veu").hidden = !abrir;
    $("btn-menu").setAttribute("aria-expanded", String(abrir));
    estadoMenu();
    if (abrir) { const a = $("abas").querySelector('[aria-current="page"]') || $("abas").querySelector("a"); if (a) a.focus(); }
  }
  function recolherMenu(recolher) {
    $("tela-app").classList.toggle("menu-recolhido", recolher);
    try { localStorage.setItem("radar-menu", recolher ? "recolhido" : "aberto"); } catch (e) { /* sem armazenamento */ }
    estadoMenu();
  }
  try { if (localStorage.getItem("radar-menu") === "recolhido") $("tela-app").classList.add("menu-recolhido"); } catch (e) { /* sem armazenamento */ }
  [LARGA_MENU, MEDIA_MENU].forEach((m) => m.addEventListener("change", () => abrirMenu(false)));
  estadoMenu();
  $("btn-menu").addEventListener("click", () => abrirMenu(!$("tela-app").classList.contains("menu-aberto")));
  $("btn-recolher").addEventListener("click", () => {
    const app = $("tela-app");
    if (LARGA_MENU.matches) return recolherMenu(!app.classList.contains("menu-recolhido"));
    abrirMenu(MEDIA_MENU.matches && !app.classList.contains("menu-aberto"));
  });
  $("veu").addEventListener("click", () => abrirMenu(false));
  $("abas").addEventListener("click", (ev) => { if (ev.target.closest("a")) abrirMenu(false); });
  // menu da conta (avatar)
  function abrirConta(abrir) { $("menu-conta").hidden = !abrir; $("btn-conta").setAttribute("aria-expanded", String(abrir)); }
  $("btn-conta").addEventListener("click", (ev) => { ev.stopPropagation(); abrirConta($("menu-conta").hidden); });
  document.addEventListener("click", (ev) => { if (!$("menu-conta").hidden && !ev.target.closest(".conta")) abrirConta(false); });
  document.addEventListener("keydown", (ev) => {
    if (ev.key !== "Escape") return;
    if (!$("menu-conta").hidden) abrirConta(false);
    if ($("tela-app").classList.contains("menu-aberto")) abrirMenu(false);
  });

  // ------------------------------------------------------------ listas de obras
  function filtrosPadrao(v) {
    return { busca: "", uf: "", mun: "", dest: "", janela: "", enc: "", status: "", salvas: false, area: "", especial: "", ordem: v === "minhas" ? "proxima" : "entrada" };
  }
  function baseDaVista() {
    const todas = [...E.obras.values()];
    if (E.vista === "todas") return todas;
    return todas.filter((o) => minha(o.cno));
  }
  function renderVista() {
    const c = $("conteudo");
    if (E.vista === "equipe") return renderEquipe();
    if (E.vista === "marcas") return renderMarcas();
    if (E.vista === "clientes") return renderClientes();
    if (E.vista === "construtoras") return renderConstrutoras();
    if (E.vista === "insights") return renderInsights();
    if (E.vista === "importacao") return renderImportacao();
    if (E.vista === "negocios") return renderNegocios();
    const f = (E.filtros[E.vista] = E.filtros[E.vista] || filtrosPadrao(E.vista));
    if (E.modo === "quadro") E.modo = "lista"; // o quadro antigo virou a tela Negócios
    const base = baseDaVista(), multi = E.ufs.length > 1, temRua = base.some((o) => o.rua);
    const porUF = {}; if (multi) base.forEach((o) => { porUF[o.uf] = (porUF[o.uf] || 0) + 1; });
    const baseUF = f.uf ? base.filter((o) => o.uf === f.uf) : base;
    const porMun = {}, porDest = {}, ufDoMun = {};
    baseUF.forEach((o) => { porMun[o.municipio] = (porMun[o.municipio] || 0) + 1; ufDoMun[o.municipio] = o.uf; porDest[o.destinacao || "Não informado"] = (porDest[o.destinacao || "Não informado"] || 0) + 1; });
    const nomeMun = (k) => titulo(k) + (multi && !f.uf && ufDoMun[k] ? " · " + ufDoMun[k] : "");
    const filtroUF = multi ? `<div class="campo"><label for="f-uf">Estado</label><select id="f-uf"><option value="">Todos os estados</option>
      ${E.ufs.map((u) => `<option value="${u}" ${f.uf === u ? "selected" : ""}>${esc(nomeEstado(u))} (${nf.format(porUF[u] || 0)})</option>`).join("")}</select></div>` : "";
    const opt = (obj, sel, fmt) => Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k, n]) => `<option value="${esc(k)}" ${k === sel ? "selected" : ""}>${esc(fmt ? fmt(k) : k)} (${n})</option>`).join("");
    const vendedores = E.perfis.filter((p) => p.ativo);
    const filtroEnc = E.vista === "todas" ? `
      <div class="campo"><label for="f-enc">Atendimento</label><select id="f-enc">
        <option value="">Todas</option>
        <option value="sem" ${f.enc === "sem" ? "selected" : ""}>Livres (ninguém atendendo)</option>
        <option value="com" ${f.enc === "com" ? "selected" : ""}>Em atendimento</option>
        ${vendedores.map((p) => `<option value="${esc(p.id)}" ${f.enc === p.id ? "selected" : ""}>${p.id === E.eu.id ? "Comigo" : "Com " + esc(p.nome || p.email)}</option>`).join("")}
      </select></div>` : "";
    const filtroOrigem = temRua ? `<div class="campo"><label for="f-origem">Origem</label><select id="f-origem">
        <option value="">Todas</option><option value="cno" ${f.origem === "cno" ? "selected" : ""}>Do CNO</option><option value="rua" ${f.origem === "rua" ? "selected" : ""}>Obras de rua</option></select></div>` : "";
    const ordens = E.vista === "todas"
      ? [["prioridade", "Momento de contato"], ["cidade", "Cidade (A–Z)"], ["area", "Maior área"], ["inicio", "Início mais recente"], ["registro", "Cadastro mais recente"], ["entrada", "Entrou na base mais recente"]]
      : [["proxima", "Próxima ação"], ["prioridade", "Momento de contato"], ["cidade", "Cidade (A–Z)"], ["area", "Maior área"], ["atualizado", "Movimentada mais recente"]];
    c.innerHTML = `
      <section class="painel" aria-label="Filtros">
        <div class="linha">
          <div class="campo largo"><label for="f-busca">Buscar</label><input id="f-busca" type="search" value="${esc(f.busca)}" placeholder="Obra, construtora, CNPJ, bairro…" autocomplete="off"></div>
          ${filtroUF}
          <div class="campo"><label for="f-mun">Município</label><select id="f-mun"><option value="">Todos</option>${opt(porMun, f.mun, nomeMun)}</select></div>
          <div class="campo"><label for="f-dest">Tipo de obra</label><select id="f-dest"><option value="">Todos</option>${opt(porDest, f.dest)}</select></div>
          <div class="campo"><label for="f-area">Área mínima</label><select id="f-area">${AREAS.map(([v, r]) => `<option value="${v}" ${String(f.area) === v ? "selected" : ""}>${r}</option>`).join("")}</select></div>
          ${filtroEnc}${filtroOrigem}
          <div class="campo"><label for="f-ordem">Ordenar por</label><select id="f-ordem">${ordens.map(([k, r]) => `<option value="${k}" ${f.ordem === k ? "selected" : ""}>${r}</option>`).join("")}</select></div>
        </div>
        <div class="linha" style="justify-content:space-between">
          <div class="chips" id="chips" role="group" aria-label="${E.vista === "minhas" ? "Negócios" : "Momento da obra"}"></div>
          ${E.temEmpresas ? `<label class="toggle"><input type="checkbox" id="f-salvas" ${f.salvas ? "checked" : ""}> Só de minhas construtoras ★</label>` : ""}
        </div>
      </section>
      <div class="resumo">
        <span><strong id="qtd">0</strong> <span id="qtd-rot">obras</span> <small class="hoje-rot">${rotAtualizacao()}</small></span>
        <div class="resumo-acoes">
        ${E.ruaSemBanco || E.pescaSemBanco ? "" : `<button class="btn" type="button" data-nova-rua>+ Obra de rua</button>`}
        <div class="modos" role="group" aria-label="Forma de ver as obras">
          <button type="button" data-modo="lista" aria-pressed="${E.modo === "lista"}">${ico("lista")}Lista</button>
          <button type="button" data-modo="fichas" aria-pressed="${E.modo === "fichas"}">${ico("fichas")}Fichas</button>
        </div></div>
      </div>
      <div class="${E.modo === "lista" ? (E.vista === "todas" ? "lista sem-agora" : "lista") : "grade"}" id="grade"></div>
      <button class="btn mais" id="mais" type="button" hidden>Mostrar mais</button>`;
    aplicar();
  }
  function baseFiltrada() {
    const f = E.filtros[E.vista];
    const enc = f.enc;
    const q = sem(f.busca.trim());
    return baseDaVista().filter((o) => (!q || o.busca.includes(q)) && (!f.uf || o.uf === f.uf) && (!f.mun || o.municipio === f.mun) &&
      (!f.dest || (o.destinacao || "Não informado") === f.dest) && (!f.salvas || deEmpresaSalva(o.cno)) &&
      (!f.area || (o.area || 0) >= Number(f.area)) && (!f.especial || (ESPECIAIS[f.especial] || {}).teste(o)) &&
      (!f.origem || (f.origem === "rua" ? !!o.rua : !o.rua)) &&
      (!enc || (enc === "sem" ? !encDe(o.cno).length : enc === "com" ? encDe(o.cno).length > 0 : encDe(o.cno).some((e) => e.vendedor_id === enc))));
  }
  // desenha os botões de filtro com as contagens atuais; devolve o teste do botão escolhido
  function renderChips(base) {
    const f = E.filtros[E.vista];
    let chips, passa;
    if (E.vista === "minhas") {
      if (E.negSemBanco) { $("chips").innerHTML = ""; return () => true; }
      const tipo = (o) => { const ns = negDaObra(o.cno); return !ns.length ? "sem" : ns.some(negAberto) ? "aberto" : ns.some((n) => (etapaDe(n.etapa_id) || {}).tipo === "ganho") ? "ganho" : "fechado"; };
      chips = [["", "Todas"], ["sem", "Sem negócio"], ["aberto", "Com negócio em aberto"], ["ganho", "Com negócio ganho"]]
        .map(([k, r]) => [k, r, k ? "" : "todas", k ? base.filter((o) => tipo(o) === k).length : base.length]);
      passa = (o) => !f.status || tipo(o) === f.status;
      $("chips").innerHTML = chips.map(([v, rot, cls, n]) => `<button type="button" class="chip ${cls}" data-filtro-status="${v}" aria-pressed="${f.status === v}"><span class="dot"></span>${esc(rot)} <b>${nf.format(n)}</b></button>`).join("");
    } else if (E.vista === "todas") {
      // botões por marca (Apresentação, Vibra, Mohawk…) tirados por enquanto; o código abaixo fica para quando voltarem
      $("chips").innerHTML = ""; return () => true;
    } else {
      chips = [["", "Todas", "todas", base.length], ...JANELAS.map((j) => [j.nome, j.curto, "", base.filter((o) => o.janelas.includes(j)).length, j.cor]),
        ["passou", "Passou do prazo", "prazo", base.filter((o) => o.passou).length]];
      passa = (o) => !f.janela || (f.janela === "passou" ? o.passou : o.janelas.some((j) => j.nome === f.janela));
      $("chips").innerHTML = chips.map(([v, rot, cls, n, cor]) => `<button type="button" class="chip ${cls}" data-filtro-janela="${esc(v)}" aria-pressed="${f.janela === v}" ${cor ? `style="--c:${cor}"` : ""}><span class="dot"></span>${esc(rot)} <b>${nf.format(n)}</b></button>`).join("");
    }
    return passa;
  }
  function aplicar() {
    const f = E.filtros[E.vista];
    const base = baseFiltrada();
    const passa = renderChips(base);
    if (f.especial && ESPECIAIS[f.especial]) $("chips").insertAdjacentHTML("afterbegin",
      `<button type="button" class="chip especial" data-tirar-especial aria-label="Tirar o filtro ${esc(ESPECIAIS[f.especial].rotulo)}">${esc(ESPECIAIS[f.especial].rotulo)} ×</button>`);
    E.lista = base.filter(passa).sort(ORDENS[f.ordem] || ORDENS.prioridade);
    $("qtd").textContent = nf.format(E.lista.length);
    $("qtd-rot").textContent = E.lista.length === 1 ? "obra" : "obras";
    E.mostradas = 0;
    $("grade").innerHTML = E.lista.length ? "" : `<p class="vazio">${E.vista === "minhas" && !baseDaVista().length
      ? (ehAdmin() ? "Nenhuma obra encaminhada para você. Em “Todas as obras”, use “Encaminhar para…” e escolha seu nome." : "Ainda não há obras encaminhadas para você. Elas aparecem aqui assim que o administrador encaminhar.")
      : "Nenhuma obra com esses filtros. Limpe a busca ou escolha “Todas”."}</p>`;
    desenharMais();
  }
  const areaOk = (o) => (o.susp ? 0 : o.area || 0);
  function prioridade(a, b) {
    const pa = a.janelas.filter((j) => j.marca).length, pb = b.janelas.filter((j) => j.marca).length;
    return (a.passou - b.passou) || (pb - pa) || (!a.janelas.length - !b.janelas.length) || (!a.cnpj - !b.cnpj) || (areaOk(b) - areaOk(a));
  }
  const ORDENS = {
    prioridade,
    area: (a, b) => areaOk(b) - areaOk(a),
    inicio: (a, b) => (b.data_inicio || "").localeCompare(a.data_inicio || ""),
    registro: (a, b) => (b.data_registro || "").localeCompare(a.data_registro || ""),
    entrada: (a, b) => (b.primeira_vez_em || "").localeCompare(a.primeira_vez_em || ""),
    cidade: (a, b) => (a.municipio || "").localeCompare(b.municipio || "", "pt-BR") || prioridade(a, b),
    proxima: (a, b) => {
      const pa = (acompDe(a.cno, E.eu.id) || {}).proxima_acao || "9999", pb = (acompDe(b.cno, E.eu.id) || {}).proxima_acao || "9999";
      return pa.localeCompare(pb) || prioridade(a, b);
    },
    atualizado: (a, b) => ((acompDe(b.cno, E.eu.id) || {}).atualizado_em || "").localeCompare((acompDe(a.cno, E.eu.id) || {}).atualizado_em || ""),
  };
  function desenharMais() {
    const emLista = E.modo === "lista", tam = emLista ? LOTE_LISTA : LOTE;
    const lote = E.lista.slice(E.mostradas, E.mostradas + tam);
    if (emLista && E.mostradas === 0 && lote.length) $("grade").insertAdjacentHTML("beforeend", cabecalhoLista());
    $("grade").insertAdjacentHTML("beforeend", lote.map(emLista ? linha : ficha).join(""));
    E.mostradas += lote.length;
    const falta = E.lista.length - E.mostradas;
    $("mais").hidden = falta <= 0;
    $("mais").textContent = `Mostrar mais ${nf.format(Math.min(tam, falta))} de ${nf.format(falta)}`;
  }

  // ------------------------------------------------------------ ficha da obra
  function trilho(o) {
    if (o.pct == null) return "";
    const pos = (p) => ((Math.min(p, ESCALA_MAX) / ESCALA_MAX) * 100).toFixed(2) + "%";
    const raias = JANELAS.map((j, i) => `<div class="raia" style="top:${i * 9}px"><i class="${o.janelas.includes(j) ? "aberta" : ""}" style="--c:${j.cor};left:${pos(j.ini)};width:calc(${pos(j.fim)} - ${pos(j.ini)})"></i></div>`).join("");
    return `<div class="trilho" aria-hidden="true" style="height:${JANELAS.length * 9 + 1}px">${raias}<div class="alem" style="left:${pos(100)}"></div><div class="hoje" style="left:${pos(o.pct)}"></div></div>
      <div class="escala" aria-hidden="true"><span style="left:0">início</span><span style="left:${pos(50)}">metade</span><span style="left:${pos(100)}">fim previsto</span></div>`;
  }
  function blocoTempo(o) {
    const agora = o.janelas.length
      ? `<span class="rot">Agora:</span>` + o.janelas.map((j) => `<span class="prod" style="--c:${j.cor}">${esc(j.curto)}</span>`).join("")
      : o.passou ? `<span class="rot">Já passou do prazo estimado. Vale confirmar se a obra terminou.</span>` : `<span class="rot">Fora das janelas de produto</span>`;
    const meses = o.pct == null ? "" : `${nf.format(Math.round(o.meses))} de ~${nf.format(Math.round(o.prazo))} meses · ${nf.format(Math.round(o.pct))}%`;
    return `<div class="tempo"><div class="cab"><span class="fase">${esc(o.fase)}</span><span class="meses">${meses}</span></div>${trilho(o)}<div class="agora">${agora}</div></div>`;
  }
  function cabecalhoObra(o) {
    const alertas = [];
    if (o.nova) alertas.push(`<span class="novo" title="Entrou na base nos últimos 7 dias">Obra Nova</span>`);
    if (o.rua) alertas.push(`<span class="tag-rua">Obra de rua</span>`);
    if (o.susp) alertas.push(`<span class="alerta">área provavelmente digitada errada</span>`);
    if (!o.cnpj && !o.rua) alertas.push(`<span class="alerta">pessoa física</span>`);
    if (o.situacao && o.situacao !== "02") alertas.push(`<span class="alerta">situação no CNO: ${esc({ "01": "nula", "03": "suspensa", "14": "paralisada", "15": "encerrada" }[o.situacao] || o.situacao)}</span>`);
    return {
      cidade: `<div class="cidade">${ico("pin")}<div class="lugar"><span class="mun">${esc(o.tMun || titulo(o.municipio))}</span>${o.bairro ? `<span class="bairro">${esc(o.tBairro)}</span>` : ""}</div>
        <div class="area"><b>${o.area ? nf.format(Math.round(o.area)) : "–"}</b><small>m²</small></div></div>`,
      tipos: `<div class="tipos"><span class="tipo">${ico(ICONE[o.destinacao] || "predio")}${esc(o.destinacao || "Tipo não informado")}</span>${o.categoria ? `<span class="cat">${esc(o.categoria)}</span>` : ""}${alertas.join("")}</div>`,
      resp: `<div class="resp">${o.responsavel && o.responsavel !== o.nome ? `<span class="nome">${esc(o.tResp)}</span>` : ""}${o.cnpj ? `<span class="cnpj"><span class="mono">${esc(o.cnpjF)}</span><button type="button" class="copiar" data-copiar="${esc(o.cnpjF)}">Copiar CNPJ</button>${linkCnpja(o.cnpj)}</span>` : ""}<span>${esc(QUALIF[o.qualificacao] || "")}</span></div>`,
      local: `<div class="local"><span class="end">${esc(o.tEnd)}${o.cep ? " · CEP " + esc(/^\d{8}$/.test(o.cep) ? o.cep.slice(0, 5) + "-" + o.cep.slice(5) : o.cep) : ""}</span><a class="mapa" href="${esc(linkMapa(o))}" target="_blank" rel="noopener">${ico("mapa")}Abrir no mapa</a></div>`,
    };
  }
  function seletorStatus(o) {
    return `<div class="linha andamento-ficha">${E.negSemBanco ? "" : `<div class="neg-resumo">${resumoNegObra(o.cno)}</div>`}${campoProxima(o)}</div>`;
  }
  function acoesFicha(o) {
    const n = E.notas.get(o.cno) || 0;
    const btnDet = `<button class="btn" type="button" data-detalhe="${esc(o.cno)}">Detalhes e anotações${n ? ` (${n})` : ""}</button>`;
    if (E.vista === "todas" && !ehAdmin() && !minha(o.cno)) return `<div class="acoes"><div class="linha">${celulaAtendimento(o)}${btnDet}</div></div>`;
    if (E.vista === "todas" && ehAdmin()) {
      const encs = encDe(o.cno);
      const opcoes = encs.length ? [] : E.perfis.filter((p) => p.ativo && podeVerUF(p, o.uf));
      const pessoas = encs.map((e) => {
        return `<span class="pessoa">${esc(nomeDe(e.vendedor_id))}
          <button type="button" data-remover="${esc(o.cno)}" data-vendedor="${esc(e.vendedor_id)}" aria-label="Tirar de ${esc(nomeDe(e.vendedor_id))}">×</button></span>`;
      }).join("");
      return `<div class="acoes">
        ${pessoas ? `<div class="atribuidos">${pessoas}</div>` : ""}
        <div class="linha">${opcoes.length ? `<select data-encaminhar="${esc(o.cno)}" aria-label="Encaminhar obra"><option value="">Encaminhar para…</option>${opcoes.map((p) => `<option value="${esc(p.id)}">${esc(p.nome || p.email)}</option>`).join("")}</select>` : !encs.length ? `<span class="fraco">Ninguém da equipe vê obras ${esc(noEstado(false, o.uf))}</span>` : ""}${btnDet}</div>
      </div>`;
    }
    return `<div class="acoes">${seletorStatus(o)}<div class="linha">${btnDet}</div></div>`;
  }
  function ficha(o) {
    const h = cabecalhoObra(o);
    return `<article class="ficha" data-cno="${esc(o.cno)}">${h.cidade}
      <div class="corpo">${h.tipos}
        <div style="display:grid;gap:6px;min-width:0"><h3>${esc(o.tNome)}</h3>${h.resp}</div>
        ${h.local}${blocoTempo(o)}${acoesFicha(o)}
        <div class="rodape"><span>Início ${dataBR(o.data_inicio)}</span><span>Cadastro ${dataBR(o.data_registro)}</span><span class="mono">${esc(rotCodigo(o))}</span></div>
      </div></article>`;
  }
  function atualizarFicha(cno) {
    const el = document.querySelector(`#grade [data-cno="${CSS.escape(cno)}"]`);
    const o = E.obras.get(cno);
    if (el && o) el.outerHTML = el.classList.contains("linha-obra") ? linha(o) : ficha(o);
    const d = $("detalhe");
    if (d.open && d.dataset.cno === cno) marcarSelecionada(cno);
    renderAbas();
  }

  // ------------------------------------------------------------ lista compacta (uma linha por obra)
  function cabecalhoLista() {
    const f = E.filtros[E.vista];
    const col = (rot, ordem) => ordem
      ? `<button type="button" data-ordenar="${ordem}" aria-sort="${f.ordem === ordem ? "descending" : "none"}">${rot}${f.ordem === ordem ? " ▾" : ""}</button>`
      : `<span>${rot}</span>`;
    return `<div class="cab-lista" aria-hidden="true">
      ${col("Cidade", "cidade")}${col("Obra", "")}${col("Tipo", "")}${col("Área", "area")}${col("Fase", "prioridade")}${E.vista === "todas" ? "" : col("Agora", "")}
      ${E.vista === "todas" ? col(ehAdmin() ? "Representante" : "Atendimento", "") : col("Negócios", "proxima")}</div>`;
  }
  function linha(o) {
    const barra = o.pct == null ? "" : `<span class="barra${o.passou ? " passou" : ""}"><i style="width:${Math.min(o.pct, 100).toFixed(0)}%"></i></span>`;
    const agora = o.janelas.length
      ? o.janelas.map((j) => `<span class="mini" style="--c:${j.cor}">${esc(j.curto)}</span>`).join("")
      : o.passou ? `<span class="fraco">passou do prazo</span>` : `<span class="fraco">—</span>`;
    const avisos = [o.nova ? `<span class="novo" title="Entrou na base nos últimos 7 dias">Obra Nova</span>` : "", o.rua ? `<span class="tag-rua">Obra de rua</span>` : "", !o.cnpj && !o.rua ? `<span class="alerta">pessoa física</span>` : "",
      o.susp ? `<span class="alerta">área suspeita</span>` : ""].join("");
    let vend;
    if (E.vista === "todas") {
      vend = celulaAtendimento(o);
    } else {
      const a = acompDe(o.cno, E.eu.id) || {};
      vend = `${E.negSemBanco ? "" : resumoNegObra(o.cno)}${a.proxima_acao ? `<span class="fraco">próxima ação ${dataBR(a.proxima_acao)}</span>` : ""}`;
    }
    const n = E.notas.get(o.cno) || 0;
    return `<div class="linha-obra" data-cno="${esc(o.cno)}" tabindex="0" role="button" aria-label="Abrir ${esc(o.tNome)}">
      <div class="c-cidade"><span class="mun">${esc(o.tMun || titulo(o.municipio))}</span><span class="bairro">${esc(o.tBairro)}</span></div>
      <div class="c-obra"><span class="t">${esc(o.tNome)}</span>
        <span class="s">${o.responsavel && o.responsavel !== o.nome ? esc(o.tResp) + (o.cnpjF || QUALIF[o.qualificacao] ? " · " : "") : ""}${esc(o.cnpjF || QUALIF[o.qualificacao] || "")}${n ? ` · ${n} anotaç${n === 1 ? "ão" : "ões"}` : ""}</span>
        ${avisos ? `<span class="avisos">${avisos}</span>` : ""}</div>
      <div class="c-tipo"><span class="tipo">${ico(ICONE[o.destinacao] || "predio")}${esc(TIPO_CURTO[o.destinacao] || o.destinacao || "—")}</span>${o.categoria && o.categoria !== "Obra Nova" ? `<span class="fraco">${esc(o.categoria)}</span>` : ""}</div>
      <div class="c-area"><b>${o.area ? nf.format(Math.round(o.area)) : "–"}</b><small>m²</small></div>
      <div class="c-fase"><span><b>${esc(o.fase)}</b>${o.pct == null ? "" : ` <span class="fraco">${nf.format(Math.round(o.pct))}%</span>`}</span>${barra}</div>
      ${E.vista === "todas" ? "" : `<div class="c-agora">${agora}</div>`}
      <div class="c-vend">${vend}</div>
    </div>`;
  }

  // ------------------------------------------------------------ ações
  async function encaminhar(cno, vid) {
    const { error } = await E.sb.from("encaminhamentos").insert({ cno, vendedor_id: vid, encaminhado_por: E.eu.id });
    if (error) {
      if (error.code === "23505") toast("Esta obra já está com outra pessoa da equipe. Recarregue a página para ver com quem.");
      return error.code === "23505" ? undefined : falha(error, "Não foi possível encaminhar");
    }
    E.enc.push({ cno, vendedor_id: vid, encaminhado_em: new Date().toISOString() });
    E.negocios.forEach((n) => { if (n.cno === cno && negAberto(n)) n.responsavel_id = vid; });
    atualizarFicha(cno);
    toast("Encaminhada para " + nomeDe(vid));
  }
  async function remover(cno, vid) {
    const { error } = await E.sb.from("encaminhamentos").delete().eq("cno", cno).eq("vendedor_id", vid);
    if (error) return falha(error, "Não foi possível tirar");
    E.enc = E.enc.filter((e) => !(e.cno === cno && e.vendedor_id === vid));
    atualizarFicha(cno);
    toast("Tirada de " + nomeDe(vid));
  }
  async function salvarAcomp(cno, mudanca) {
    const atual = acompDe(cno, E.eu.id) || { cno, vendedor_id: E.eu.id, status: "nova", proxima_acao: null };
    const novo = { ...atual, ...mudanca, atualizado_em: new Date().toISOString() };
    const { error } = await E.sb.from("acompanhamento").upsert({
      cno, vendedor_id: E.eu.id, status: novo.status, proxima_acao: novo.proxima_acao || null, atualizado_em: novo.atualizado_em,
    }, { onConflict: "cno,vendedor_id" });
    if (error) return falha(error, "Não foi possível salvar");
    E.acomp.set(cno + "|" + E.eu.id, novo);
    if (E.vista === "negocios") aplicarNegocios();
    else if (E.vista === "minhas" && E.modo === "lista") atualizarFicha(cno);
    toast("Próxima ação salva");
  }
  // abre a ficha da empresa no CNPJá (site público de consulta de CNPJ), numa nova aba
  function linkCnpja(cnpj) {
    const n = limparCnpj(cnpj);
    return n.length === 14 ? `<a class="copiar" href="https://cnpja.com/office/${n}" target="_blank" rel="noopener noreferrer">Ver no CNPJá ↗</a>` : "";
  }
  async function copiar(btn) {
    const txt = btn.dataset.copiar, antes = btn.dataset.rotulo || (btn.dataset.rotulo = btn.textContent);
    try { await navigator.clipboard.writeText(txt); btn.textContent = "Copiado"; }
    catch (e) {
      const r = document.createRange(); r.selectNodeContents(btn.previousElementSibling || btn);
      const s = getSelection(); s.removeAllRanges(); s.addRange(r); btn.textContent = "Selecionado";
    }
    setTimeout(() => (btn.textContent = antes), 1500);
  }

  // ------------------------------------------------------------ painel lateral
  // Tela larga: painel à direita, sem cobrir a lista (dá para tocar em outra obra).
  // Tela estreita: o painel desliza por cima, com fundo escurecido.
  const TELA_LARGA = window.matchMedia("(min-width: 1100px)");
  function medirTopo() {
    const topo = document.querySelector(".topo");
    if (topo) document.documentElement.style.setProperty("--topo-h", topo.getBoundingClientRect().height + "px");
  }
  function abrirPainel(dlg) {
    medirTopo();
    if (TELA_LARGA.matches) {
      if (dlg.open && dlg.matches(":modal")) dlg.close();
      if (!dlg.open) dlg.show();
      document.body.classList.add("com-painel");
    } else if (!dlg.open) {
      dlg.showModal();
    }
    dlg.scrollTop = 0;
  }
  function marcarSelecionada(valor, attr = "cno") {
    document.querySelectorAll("#grade .selecionada").forEach((el) => el.classList.remove("selecionada"));
    if (valor) { const el = document.querySelector(`#grade [data-${attr}="${CSS.escape(valor)}"]`); if (el) el.classList.add("selecionada"); }
  }
  // reabre o que está no painel (obra ou construtora), depois de uma alteração
  function reabrir() {
    const d = $("detalhe");
    if (d.dataset.cno) return abrirDetalhe(d.dataset.cno, d.dataset.voltar || null);
    if (d.dataset.basico) return abrirEmpresa(d.dataset.basico);
    if (d.dataset.cliente) return abrirCliente(d.dataset.cliente);
  }

  // ------------------------------------------------------------ painel de detalhes e anotações
  function controleEncaminhar(o) {
    const encs = encDe(o.cno);
    const tirar = encs.map((e) => `<button class="btn discreto" type="button" data-remover="${esc(o.cno)}" data-vendedor="${esc(e.vendedor_id)}">Tirar de ${esc(nomeDe(e.vendedor_id))}</button>`).join("");
    const opcoes = encs.length ? [] : E.perfis.filter((p) => p.ativo && podeVerUF(p, o.uf));
    return `<div class="linha">${opcoes.length ? `<select data-encaminhar="${esc(o.cno)}" aria-label="Encaminhar obra"><option value="">Encaminhar para…</option>${opcoes.map((p) => `<option value="${esc(p.id)}">${esc(p.nome || p.email)}</option>`).join("")}</select>` : !encs.length ? `<span class="fraco">Ninguém da equipe vê obras ${esc(noEstado(false, o.uf))}</span>` : ""}${tirar}</div>`;
  }
  async function abrirDetalhe(cno, voltar) {
    const o = E.obras.get(cno);
    if (!o) return;
    const h = cabecalhoObra(o);
    const encs = encDe(cno);
    const andamento = encs.length ? encs.map((e) => {
      const a = acompDe(cno, e.vendedor_id) || {}, ver = ehAdmin() || e.vendedor_id === E.eu.id;
      return `<div class="pessoa" style="padding-right:12px">${e.vendedor_id === E.eu.id ? "Você" : esc(nomeDe(e.vendedor_id))}${ver ? ` está atendendo${a.proxima_acao ? ` · próxima ação ${dataBR(a.proxima_acao)}` : ""}` : " está atendendo"}</div>`;
    }).join("") : `<p style="margin:0;color:var(--muted)">Ninguém da empresa está atendendo esta obra.</p>`;
    const podeAnotar = ehAdmin() || minha(cno);
    const dlg = $("detalhe");
    dlg.innerHTML = `
      <div class="cab-dialog"><h3>${esc(o.tNome)}</h3><button class="btn discreto" type="button" data-fechar aria-label="Fechar">${ico("fechar")}</button></div>
      ${voltar && E.construtoras.get(voltar) ? `<button class="voltar" type="button" data-abrir-empresa="${esc(voltar)}">← ${esc(E.construtoras.get(voltar).nome)}</button>` : ""}
      ${voltar === "lista" && I.ultimaLista ? `<button class="voltar" type="button" data-voltar-lista="1">← ${esc(I.ultimaLista.titulo)}</button>` : ""}
      ${h.cidade}
      <div class="conteudo">
        ${h.tipos}${h.resp}${h.local}${blocoTempo(o)}
        ${(E.vistaDialog = true, blocoNegocios(o))}
        <section><h4>Atendimento</h4><div class="atribuidos">${andamento}</div>${ehAdmin() ? controleEncaminhar(o) : blocoPesca(o)}</section>
        ${blocoClienteObra(o)}
        ${o.rua && o.ruaDados ? blocoRua(o) : ""}
        ${E.temEmpresas && (E.links.get(cno) || []).length ? `<section><h4>Empresas desta obra</h4><div class="empresas-obra">${empresasDaObra(cno)}</div></section>`
          : o.tVinc ? `<section><h4>Empresas ligadas à obra</h4><p style="margin:0">${esc(o.tVinc)}</p></section>` : ""}
        <section><h4>Anotações</h4>
          ${podeAnotar ? `<form id="form-nota" class="notas">
            <textarea id="nota-texto" placeholder="Ex.: Falei com o engenheiro Carlos, pediu proposta de porcelanato para o hall." maxlength="5000"></textarea>
            <button class="btn primario" type="submit">Salvar anotação</button>
          </form>` : `<p class="fraco" style="margin:0">As anotações ficam com quem atende a obra.</p>`}
          <div class="notas" id="lista-notas"><p style="margin:0;color:var(--muted)">Carregando anotações…</p></div>
        </section>
        <div class="rodape"><span>Início ${dataBR(o.data_inicio)}</span><span>Cadastro ${dataBR(o.data_registro)}</span><span class="mono">${esc(rotCodigo(o))}</span></div>
      </div>`;
    E.vistaDialog = false;
    dlg.dataset.cno = cno;
    dlg.dataset.basico = ""; dlg.dataset.cliente = "";
    dlg.dataset.lista = "";
    dlg.dataset.voltar = voltar || "";
    abrirPainel(dlg);
    marcarSelecionada(cno);
    await carregarNotas(cno);
  }
  async function carregarNotas(cno) {
    const { data, error } = await E.sb.from("anotacoes").select("id,texto,criado_em,autor_id").eq("cno", cno).order("criado_em", { ascending: false });
    const alvo = $("lista-notas");
    if (!alvo) return;
    if (error) { alvo.innerHTML = `<div class="aviso erro">Não foi possível carregar as anotações.</div>`; return; }
    E.notas.set(cno, data.length);
    alvo.innerHTML = data.length ? data.map((n) => `<div class="nota"><div class="quem"><span><b>${esc(n.autor_id === E.eu.id ? "Você" : nomeDe(n.autor_id))}</b> · ${new Date(n.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
      ${n.autor_id === E.eu.id || ehAdmin() ? `<button class="btn discreto" type="button" data-apagar-nota="${n.id}" style="min-height:28px;padding:0 6px">apagar</button>` : ""}</div><p>${esc(n.texto)}</p></div>`).join("")
      : `<p style="margin:0;color:var(--muted)">Nenhuma anotação ainda.</p>`;
  }
  $("detalhe").addEventListener("submit", async (ev) => {
    if (ev.target.id !== "form-nota") return;
    ev.preventDefault();
    const cno = $("detalhe").dataset.cno, texto = $("nota-texto").value.trim();
    if (!texto) return;
    const btn = ev.target.querySelector("button"); btn.disabled = true;
    const { error } = await E.sb.from("anotacoes").insert({ cno, texto, autor_id: E.eu.id });
    btn.disabled = false;
    if (error) return falha(error, "Não foi possível salvar a anotação");
    $("nota-texto").value = "";
    await carregarNotas(cno);
    atualizarFicha(cno);
    toast("Anotação salva");
  });
  $("detalhe").addEventListener("click", async (ev) => {
    // fecha pelo X; no modo sobreposto (tela estreita), também tocando fora do painel
    if (ev.target.closest("[data-fechar]") || (ev.target === $("detalhe") && $("detalhe").matches(":modal"))) return $("detalhe").close();
    const ap = ev.target.closest("[data-apagar-nota]");
    if (ap) {
      if (ap.dataset.confirmar !== "1") { ap.dataset.confirmar = "1"; ap.textContent = "toque de novo para apagar"; return; }
      const { error } = await E.sb.from("anotacoes").delete().eq("id", Number(ap.dataset.apagarNota));
      if (error) return falha(error, "Não foi possível apagar");
      const cno = $("detalhe").dataset.cno;
      await carregarNotas(cno); atualizarFicha(cno);
    }
  });

  // ------------------------------------------------------------ construtoras
  const PAPEL = { "0053": "Construtora", "0057": "Dona da obra", "0070": "Proprietária", "0064": "Incorporadora",
    "0109": "Consórcio", "0110": "Construção coletiva", "0111": "Líder de consórcio" };
  const papelDe = (l) => (l.papel === "vinculo" && l.qualificacao === "0053" ? "Construtora contratada" : PAPEL[l.qualificacao] || "Outro papel");
  const fmtRaiz = (b) => `${b.slice(0, 2)}.${b.slice(2, 5)}.${b.slice(5, 8)}`;
  const deEmpresaSalva = (cno) => (E.links.get(cno) || []).some((l) => E.salvas.has(l.cnpj_basico));

  function montarConstrutoras() {
    const m = new Map();
    for (const [cno, ls] of E.links) {
      const o = E.obras.get(cno);
      if (!o) continue;
      for (const l of ls) {
        let c = m.get(l.cnpj_basico);
        if (!c) {
          const emp = E.empresas.get(l.cnpj_basico) || {};
          c = { basico: l.cnpj_basico, emp, obras: new Map(), papeis: new Set(), nome: titulo(emp.nome || "CNPJ " + fmtRaiz(l.cnpj_basico)) };
          m.set(l.cnpj_basico, c);
        }
        c.obras.set(cno, o);
        c.papeis.add(papelDe(l));
      }
    }
    for (const c of m.values()) resumirConstrutora(c);
    E.construtoras = m;
  }
  function resumirConstrutora(c) {
    const obras = [...c.obras.values()];
    const cidades = new Map(), equipe = new Set(), janelas = new Map();
    let area = 0;
    obras.forEach((o) => {
      cidades.set(o.municipio, (cidades.get(o.municipio) || 0) + 1);
      area += o.susp ? 0 : o.area || 0;
      encDe(o.cno).forEach((e) => equipe.add(nomeDe(e.vendedor_id)));
      o.janelas.filter((j) => j.marca).forEach((j) => janelas.set(j.nome, (janelas.get(j.nome) || 0) + 1));
    });
    Object.assign(c, {
      lista: obras, n: obras.length, area, equipe: [...equipe],
      naJanela: obras.filter((o) => o.janelas.some((j) => j.marca)).length,
      andamento: obras.filter((o) => !o.passou).length,
      janelas, cidades: [...cidades.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k),
      tipos: new Set(obras.map((o) => o.destinacao || "Não informado")),
      busca: sem([c.nome, c.emp.nome, c.basico, fmtRaiz(c.basico), ...(c.emp.cnpjs || [])].join(" ")),
    });
  }
  const ORDENS_EMP = {
    janela: (a, b) => b.naJanela - a.naJanela || b.n - a.n || b.area - a.area,
    obras: (a, b) => b.n - a.n || b.naJanela - a.naJanela,
    area: (a, b) => b.area - a.area,
    historico: (a, b) => (b.emp.obras_total || 0) - (a.emp.obras_total || 0) || b.n - a.n,
    nome: (a, b) => a.nome.localeCompare(b.nome, "pt-BR"),
  };
  function renderConstrutoras() {
    const c = $("conteudo");
    if (!E.temEmpresas) {
      c.innerHTML = `<p class="vazio">As construtoras ainda estão sendo preparadas no banco. Volte em alguns minutos e recarregue a página.</p>`;
      return;
    }
    const f = (E.filtros.construtoras = E.filtros.construtoras || { busca: "", mun: "", dest: "", papel: "", salvas: false, ordem: "janela" });
    for (const x of E.construtoras.values()) resumirConstrutora(x); // reflete encaminhamentos recentes
    const todas = [...E.construtoras.values()];
    const conta = (fn) => { const m = {}; todas.forEach((x) => fn(x).forEach((k) => (m[k] = (m[k] || 0) + 1))); return m; };
    const opt = (obj, sel, fmt) => Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k, n]) => `<option value="${esc(k)}" ${k === sel ? "selected" : ""}>${esc(fmt ? fmt(k) : k)} (${n})</option>`).join("");
    const ordens = [["janela", "Mais obras na janela agora"], ["obras", "Mais obras"], ["area", "Maior área somada"], ["historico", "Mais obras no histórico"], ["nome", "Nome (A–Z)"]];
    c.innerHTML = `
      <section class="painel" aria-label="Filtros">
        <div class="linha">
          <div class="campo largo"><label for="f-busca">Buscar</label><input id="f-busca" type="search" value="${esc(f.busca)}" placeholder="Nome da empresa ou CNPJ…" autocomplete="off"></div>
          <div class="campo"><label for="f-mun">Com obra em</label><select id="f-mun"><option value="">Todos os municípios</option>${opt(conta((x) => x.cidades), f.mun, titulo)}</select></div>
          <div class="campo"><label for="f-dest">Com obra do tipo</label><select id="f-dest"><option value="">Todos os tipos</option>${opt(conta((x) => [...x.tipos]), f.dest)}</select></div>
          <div class="campo"><label for="f-papel">Papel</label><select id="f-papel"><option value="">Todos</option>${opt(conta((x) => [...x.papeis]), f.papel)}</select></div>
          <div class="campo"><label for="f-ordem">Ordenar por</label><select id="f-ordem">${ordens.map(([k, r]) => `<option value="${k}" ${f.ordem === k ? "selected" : ""}>${r}</option>`).join("")}</select></div>
        </div>
        <div class="chips" id="chips" role="group" aria-label="Quais construtoras"></div>
      </section>
      <div class="resumo"><span><strong id="qtd">0</strong> <span id="qtd-rot">construtoras</span> <small class="hoje-rot">${rotAtualizacao()}</small></span></div>
      <div class="lista" id="grade"></div>
      <button class="btn mais" id="mais" type="button" hidden>Mostrar mais</button>`;
    aplicarConstrutoras();
  }
  function aplicarConstrutoras() {
    const f = E.filtros.construtoras, q = sem(f.busca.trim());
    const base = [...E.construtoras.values()].filter((x) => (!q || x.busca.includes(q)) && (!f.mun || x.cidades.includes(f.mun)) &&
      (!f.dest || x.tipos.has(f.dest)) && (!f.papel || x.papeis.has(f.papel)) && (!f.soJanela || x.naJanela > 0));
    const nSalvas = base.filter((x) => E.salvas.has(x.basico)).length;
    $("chips").innerHTML = `
      <button type="button" class="chip todas" data-filtro-salvas="0" aria-pressed="${!f.salvas}"><span class="dot"></span>Todas <b>${nf.format(base.length)}</b></button>
      <button type="button" class="chip estrela-chip" data-filtro-salvas="1" aria-pressed="${f.salvas}"><span aria-hidden="true">★</span> Minhas construtoras <b>${nf.format(nSalvas)}</b></button>${f.soJanela ? `<button type="button" class="chip especial" data-tirar-sojanela>Com obra na janela agora ×</button>` : ""}`;
    E.lista = base.filter((x) => !f.salvas || E.salvas.has(x.basico)).sort(ORDENS_EMP[f.ordem] || ORDENS_EMP.janela);
    $("qtd").textContent = nf.format(E.lista.length);
    $("qtd-rot").textContent = E.lista.length === 1 ? "construtora" : "construtoras";
    E.mostradas = 0;
    $("grade").innerHTML = E.lista.length ? cabecalhoEmpresas() : `<p class="vazio">${f.salvas && !nSalvas
      ? "Você ainda não salvou nenhuma construtora. Toque na ☆ ao lado do nome para salvar."
      : "Nenhuma construtora com esses filtros."}</p>`;
    desenharMaisEmpresas();
  }
  function desenharMaisEmpresas() {
    const lote = E.lista.slice(E.mostradas, E.mostradas + LOTE_LISTA);
    $("grade").insertAdjacentHTML("beforeend", lote.map(linhaEmpresa).join(""));
    E.mostradas += lote.length;
    const falta = E.lista.length - E.mostradas;
    $("mais").hidden = falta <= 0;
    $("mais").textContent = `Mostrar mais ${nf.format(Math.min(LOTE_LISTA, falta))} de ${nf.format(falta)}`;
  }
  function cabecalhoEmpresas() {
    const f = E.filtros.construtoras;
    const col = (rot, ordem) => ordem ? `<button type="button" data-ordenar="${ordem}">${rot}${f.ordem === ordem ? " ▾" : ""}</button>` : `<span>${rot}</span>`;
    return `<div class="cab-lista cab-emp" aria-hidden="true"><span></span>${col("Construtora", "nome")}${col("Obras", "obras")}${col("Na janela agora", "janela")}${col("Área", "area")}<span>Cidades</span>${col("Histórico", "historico")}<span>Equipe</span></div>`;
  }
  function estrela(basico) {
    const on = E.salvas.has(basico);
    return `<button type="button" class="estrela" data-estrela="${esc(basico)}" aria-pressed="${on}" aria-label="${on ? "Tirar de" : "Salvar em"} minhas construtoras">${on ? "★" : "☆"}</button>`;
  }
  function janelasResumo(c) {
    if (!c.naJanela) return `<span class="fraco">nenhuma agora</span>`;
    return `<b class="num">${c.naJanela}</b> ` + JANELAS.filter((j) => c.janelas.get(j.nome)).map((j) => `<span class="mini" style="--c:${j.cor}">${esc(j.curto)} ${c.janelas.get(j.nome)}</span>`).join("");
  }
  function historico(c) {
    const e = c.emp;
    if (!e.obras_total) return `<span class="fraco">—</span>`;
    return `<span>${nf.format(e.obras_total)} obra${e.obras_total === 1 ? "" : "s"} ${noEstado(true)}</span><span class="fraco">desde ${e.primeira_obra ? e.primeira_obra.slice(0, 4) : "?"} · última ${e.ultima_obra ? e.ultima_obra.slice(5, 7) + "/" + e.ultima_obra.slice(0, 4) : "?"}</span>`;
  }
  function linhaEmpresa(c) {
    const filiais = (c.emp.cnpjs || []).length;
    const cid = c.cidades.slice(0, 2).map(titulo).join(", ") + (c.cidades.length > 2 ? ` +${c.cidades.length - 2}` : "");
    return `<div class="linha-emp" data-basico="${esc(c.basico)}" tabindex="0" role="button" aria-label="Abrir ${esc(c.nome)}">
      <div class="c-est">${estrela(c.basico)}</div>
      <div class="c-nome"><span class="t">${esc(c.nome)}</span>
        <span class="s mono">${fmtRaiz(c.basico)}${filiais > 1 ? ` · ${filiais} CNPJs (matriz e filiais)` : ""}</span>
        <span class="papeis">${[...c.papeis].map((p) => `<span class="papel">${esc(p)}</span>`).join("")}</span></div>
      <div class="c-n"><b>${c.n}</b><small>${c.andamento} em andamento</small></div>
      <div class="c-jan">${janelasResumo(c)}</div>
      <div class="c-area"><b>${nf.format(Math.round(c.area))}</b><small>m²</small></div>
      <div class="c-cid">${esc(cid)}</div>
      <div class="c-hist">${historico(c)}</div>
      <div class="c-eq">${c.equipe.length ? esc(c.equipe.join(", ")) : '<span class="fraco">ninguém ainda</span>'}</div>
    </div>`;
  }
  function atualizarLinhaEmpresa(basico) {
    const el = document.querySelector(`#grade .linha-emp[data-basico="${CSS.escape(basico)}"]`);
    const c = E.construtoras.get(basico);
    if (el && c) { resumirConstrutora(c); el.outerHTML = linhaEmpresa(c); }
  }
  async function alternarSalva(basico) {
    const salvar = !E.salvas.has(basico);
    const q = salvar ? E.sb.from("empresas_salvas").insert({ usuario_id: E.eu.id, cnpj_basico: basico })
      : E.sb.from("empresas_salvas").delete().eq("usuario_id", E.eu.id).eq("cnpj_basico", basico);
    const { error } = await q;
    if (error) return falha(error, "Não foi possível salvar");
    salvar ? E.salvas.add(basico) : E.salvas.delete(basico);
    const nome = (E.construtoras.get(basico) || {}).nome || "Construtora";
    toast(salvar ? `${nome} salva em Minhas construtoras` : `${nome} tirada de Minhas construtoras`);
    document.querySelectorAll(`[data-estrela="${CSS.escape(basico)}"]`).forEach((b) => { b.outerHTML = estrela(basico); });
    if (E.vista === "construtoras" && $("chips")) {
      if (E.filtros.construtoras.salvas) aplicarConstrutoras();
      else { const n = [...E.construtoras.keys()].filter((k) => E.salvas.has(k)).length; const b = document.querySelector('[data-filtro-salvas="1"] b'); if (b) b.textContent = nf.format(n); }
    }
    const d = $("detalhe");
    if (d.open && d.dataset.basico === basico) abrirEmpresa(basico);
  }
  function empresasDaObra(cno) {
    const porRaiz = new Map();
    (E.links.get(cno) || []).forEach((l) => { if (!porRaiz.has(l.cnpj_basico)) porRaiz.set(l.cnpj_basico, new Set()); porRaiz.get(l.cnpj_basico).add(papelDe(l)); });
    return [...porRaiz.entries()].map(([b, papeis]) => {
      const c = E.construtoras.get(b);
      const nome = c ? c.nome : titulo((E.empresas.get(b) || {}).nome || "CNPJ " + fmtRaiz(b));
      return `<div class="emp-item">${estrela(b)}<div><b>${esc(nome)}</b><span class="fraco">${esc([...papeis].join(" · "))}${c && c.n > 1 ? ` · ${c.n} obras no radar` : ""}</span></div>
        ${c ? `<button class="btn" type="button" data-abrir-empresa="${esc(b)}">Ver construtora</button>` : ""}</div>`;
    }).join("");
  }
  function linhaMini(o) {
    const vend = encDe(o.cno).map((e) => nomeDe(e.vendedor_id)).join(", ");
    return `<button type="button" class="obra-mini" data-abrir-obra="${esc(o.cno)}">
      <span class="topo-mini"><span class="mun">${esc(o.tMun || titulo(o.municipio))}</span><span class="tipo-mini">${ico(ICONE[o.destinacao] || "predio")}${esc(TIPO_CURTO[o.destinacao] || o.destinacao || "—")}</span><b>${o.area ? nf.format(Math.round(o.area)) + " m²" : "–"}</b></span>
      <span class="t">${esc(o.tNome)}</span>
      <span class="rodape-mini"><span>${esc(o.fase)}${o.pct == null ? "" : " · " + nf.format(Math.round(o.pct)) + "%"}</span>
        ${o.janelas.filter((j) => j.marca).map((j) => `<span class="mini" style="--c:${j.cor}">${esc(j.curto)}</span>`).join("")}
        ${vend ? `<span class="fraco">· ${esc(vend)}</span>` : ""}</span>
    </button>`;
  }
  function abrirEmpresa(basico) {
    const c = E.construtoras.get(basico);
    if (!c) return;
    resumirConstrutora(c);
    const e = c.emp, salva = E.salvas.has(basico);
    const obras = [...c.lista].sort(prioridade);
    const dlg = $("detalhe");
    dlg.innerHTML = `
      <div class="cab-dialog"><h3>${esc(c.nome)}</h3><button class="btn discreto" type="button" data-fechar aria-label="Fechar">${ico("fechar")}</button></div>
      <div class="cidade"><div class="lugar"><span class="mun" style="font-size:18px">${esc(c.nome)}</span><span class="bairro mono">CNPJ ${fmtRaiz(basico)}${(e.cnpjs || []).length > 1 ? ` · ${(e.cnpjs || []).length} CNPJs` : ""}</span></div>
        <div class="area"><b>${c.n}</b><small>obra${c.n === 1 ? "" : "s"}</small></div></div>
      <div class="conteudo">
        <button class="btn ${salva ? "" : "primario"}" type="button" data-estrela="${esc(basico)}">${salva ? "★ Salva em Minhas construtoras · tirar" : "☆ Salvar em Minhas construtoras"}</button>
        <div class="papeis">${[...c.papeis].map((p) => `<span class="papel">${esc(p)}</span>`).join("")}</div>
        <div class="numeros">
          <div><b>${c.naJanela}</b><span>na janela de produto agora</span></div>
          <div><b>${c.andamento}</b><span>em andamento (pelo prazo)</span></div>
          <div><b>${nf.format(Math.round(c.area))}</b><span>m² somados</span></div>
          <div><b>${e.obras_total ? nf.format(e.obras_total) : "–"}</b><span>obras ${noEstado(true)} desde ${e.primeira_obra ? e.primeira_obra.slice(0, 4) : "?"}</span></div>
        </div>
        ${c.naJanela ? `<div class="agora"><span class="rot">Janelas abertas:</span>${janelasResumo(c)}</div>` : ""}
        <section><h4>Cidades</h4><p style="margin:0">${esc(c.cidades.map(titulo).join(", "))}</p></section>
        <section><h4>Equipe atendendo</h4><p style="margin:0">${c.equipe.length ? esc(c.equipe.join(", ")) : "Nenhuma obra desta construtora encaminhada ainda."}</p></section>
        <section><h4>Obras no radar (${c.n})</h4><div class="obras-mini">${obras.map(linhaMini).join("")}</div></section>
        ${botaoClienteDaConstrutora(basico, c.nome)}
      </div>`;
    dlg.dataset.cno = "";
    dlg.dataset.voltar = "";
    dlg.dataset.lista = "";
    dlg.dataset.basico = basico; dlg.dataset.cliente = "";
    abrirPainel(dlg);
    marcarSelecionada(basico, "basico");
  }

  // ------------------------------------------------------------ insights (só admin)
  const AREAS = [["", "Qualquer"], ["100", "100 m² ou mais"], ["300", "300 m² ou mais"], ["800", "800 m² ou mais"], ["2000", "2.000 m² ou mais"], ["5000", "5.000 m² ou mais"]];
  const DIA = 86400000;
  const ESPECIAIS = {
    novas30: { rotulo: "Cadastradas nos últimos 30 dias", teste: (o) => o.data_registro && new Date(o.data_registro + "T00:00:00") >= new Date(HOJE - 30 * DIA) },
  };
  const MES_CURTO = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  // tipos do Mercado, na ordem fixa da paleta validada (cores --serie-1 a 6)
  const GRUPOS = [
    { id: "casa", nome: "Casa", de: ["Residencial unifamiliar"] },
    { id: "predio", nome: "Prédio residencial", de: ["Residencial multifamiliar"] },
    { id: "comercial", nome: "Comercial", de: ["Comercial salas e lojas"] },
    { id: "galpao", nome: "Galpão", de: ["Galpão industrial"] },
    { id: "popular", nome: "Habitação popular", de: ["Casa popular", "Conjunto habitacional popular"] },
    { id: "outros", nome: "Outros", de: ["Edifício de Garagens", "Sem área informada"] },
  ].map((g, i) => ({ ...g, cor: `var(--serie-${i + 1})` }));
  const grupoDe = (tipo) => (GRUPOS.find((g) => g.de.includes(tipo)) || GRUPOS[GRUPOS.length - 1]).id;
  const MERC_DESDE = "2020-01-01";
  const compacto = (v) => (v >= 1e6 ? nf.format(Math.round(v / 1e5) / 10) + " mi" : v >= 1e4 ? nf.format(Math.round(v / 1e3)) + " mil" : nf.format(Math.round(v)));

  const I = { aba: "demanda", d: { mun: "", dest: "", area: "", metrica: "obras" },
    m: { gran: "trimestre", metrica: "obras", cidade: "", grupo: "", infra: false, ordemCid: "volume", todasCid: false },
    cacheTipo: new Map(), cacheCid: new Map(), celulas: new Map(), carregando: false };

  function entrada(o, j) {
    if (!o.data_inicio) return null;
    return new Date(new Date(o.data_inicio + "T00:00:00").getTime() + o.prazo * 30.44 * DIA * j.ini / 100);
  }
  // Insights: quem vê mais de um estado escolhe um (começa pelo que tem mais obras no radar)
  function ufIns() {
    if (!E.ufs || E.ufs.length < 2) return null;
    if (!I.uf || !E.ufs.includes(I.uf)) {
      const n = {}; E.obras.forEach((o) => { if (o.recorte) n[o.uf] = (n[o.uf] || 0) + 1; });
      I.uf = [...E.ufs].sort((a, b) => (n[b] || 0) - (n[a] || 0))[0];
    }
    return I.uf;
  }
  const radar = () => { const u = ufIns(); return [...E.obras.values()].filter((o) => o.recorte && (!u || o.uf === u)); };

  function renderInsights() {
    $("conteudo").innerHTML = `
      <div class="resumo">${ufIns() ? `<div class="campo campo-uf"><label for="ins-uf">Estado</label><select id="ins-uf">${E.ufs.map((u) => `<option value="${u}" ${u === ufIns() ? "selected" : ""}>${esc(nomeEstado(u))}</option>`).join("")}</select></div>` : ""}<div class="modos" role="group" aria-label="Seção dos insights">
        <button type="button" data-insights-aba="demanda" aria-pressed="${I.aba === "demanda"}">Demanda prevista</button>
        <button type="button" data-insights-aba="mercado" aria-pressed="${I.aba === "mercado"}">Mercado</button>
        <button type="button" data-insights-aba="mapa" aria-pressed="${I.aba === "mapa"}">Mapa</button>
      </div></div>
      <div id="insights-corpo" class="insights"></div>`;
    if (I.aba === "mapa") return renderMapa();
    I.aba === "demanda" ? renderDemanda() : renderMercado();
  }

  // ---------- demanda prevista
  const listaOu = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " ou " + a[a.length - 1]);
  function renderDemanda() {
    const r = radar();
    const porMun = {}, porDest = {};
    r.forEach((o) => { porMun[o.municipio] = (porMun[o.municipio] || 0) + 1; porDest[o.destinacao || "Não informado"] = (porDest[o.destinacao || "Não informado"] || 0) + 1; });
    const opt = (obj, sel, fmt) => Object.entries(obj).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([k, n]) => `<option value="${esc(k)}" ${k === sel ? "selected" : ""}>${esc(fmt ? fmt(k) : k)} (${n})</option>`).join("");
    const d = I.d;
    // números do topo
    const em90 = new Date(HOJE.getTime() + 90 * DIA);
    const novas = r.filter(ESPECIAIS.novas30.teste).length;
    const entram = r.filter((o) => PRODUTOS.some((j) => { const e = entrada(o, j); return e && e > HOJE && e <= em90; }));
    const cJanela = [...E.construtoras.values()].filter((c) => c.naJanela > 0).length;
    I.entram90 = entram;
    $("insights-corpo").innerHTML = `
      <div class="kpis">
        <button type="button" class="kpi" data-kpi="radar"><span class="rot">Obras no radar</span><b>${nf.format(r.length)}</b><span class="sub">ativas, iniciadas desde 2023</span></button>
        <button type="button" class="kpi" data-kpi="novas"><span class="rot">Cadastradas nos últimos 30 dias</span><b>${nf.format(novas)}</b><span class="sub">ver a lista</span></button>
        <button type="button" class="kpi" data-kpi="entram"><span class="rot">Entram numa janela em 90 dias</span><b>${nf.format(entram.length)}</b><span class="sub">${esc(listaOu(PRODUTOS.map((m) => m.nome)) || "cadastre as marcas da empresa")}</span></button>
        <button type="button" class="kpi" data-kpi="construtoras"><span class="rot">Construtoras com obra na janela</span><b>${nf.format(cJanela)}</b><span class="sub">ver construtoras</span></button>
      </div>
      <section class="painel">
        <div class="linha">
          <div class="campo"><label for="d-mun">Município</label><select id="d-mun"><option value="">Todos</option>${opt(porMun, d.mun, titulo)}</select></div>
          <div class="campo"><label for="d-dest">Tipo de obra</label><select id="d-dest"><option value="">Todos</option>${opt(porDest, d.dest)}</select></div>
          <div class="campo"><label for="d-area">Área mínima</label><select id="d-area">${AREAS.map(([v, rot]) => `<option value="${v}" ${d.area === v ? "selected" : ""}>${rot}</option>`).join("")}</select></div>
          <div class="campo"><span class="rotulo">Contar</span><div class="modos" role="group" aria-label="Contar por">
            <button type="button" data-d-metrica="obras" aria-pressed="${d.metrica === "obras"}">Obras</button>
            <button type="button" data-d-metrica="m2" aria-pressed="${d.metrica === "m2"}">m²</button></div></div>
        </div>
      </section>
      <section class="cartao-viz">
        <div class="cab-viz"><h2>Demanda prevista por produto</h2>
          <p>Quantas obras do radar entram na janela de cada produto nos próximos meses, pelo prazo estimado de cada obra. Toque num número para ver as obras.</p></div>
        <div class="tabela-viz" id="matriz"></div>
        <div class="escala-viz" aria-hidden="true"><span>menos</span>${[0, 1, 2, 3, 4, 5].map((i) => `<i style="background:var(--seq-${i})"></i>`).join("")}<span>mais</span></div>
      </section>`;
    if (!PRODUTOS.length) {
      $("matriz").innerHTML = `<p class="vazio-marcas">Nenhuma marca ativa. ${ehAdmin() ? `Cadastre as marcas da empresa em <a href="#marcas">Marcas</a> para ver a demanda de cada uma.` : "O diretor da empresa cadastra as marcas."}</p>`;
      return;
    }
    desenharMatriz();
  }
  function desenharMatriz() {
    const d = I.d;
    const obras = radar().filter((o) => (!d.mun || o.municipio === d.mun) && (!d.dest || (o.destinacao || "Não informado") === d.dest) && (!d.area || (o.area || 0) >= Number(d.area)));
    const meses = Array.from({ length: 6 }, (_, i) => new Date(HOJE.getFullYear(), HOJE.getMonth() + i, 1));
    const fim = new Date(HOJE.getFullYear(), HOJE.getMonth() + 6, 1);
    I.celulas = new Map();
    const pega = (k) => { if (!I.celulas.has(k)) I.celulas.set(k, []); return I.celulas.get(k); };
    obras.forEach((o) => PRODUTOS.forEach((j) => {
      if (o.janelas.includes(j)) return pega(j.nome + "|agora").push(o);
      const e = entrada(o, j);
      if (!e || e <= HOJE || e >= fim) return;
      const i = (e.getFullYear() - HOJE.getFullYear()) * 12 + e.getMonth() - HOJE.getMonth();
      pega(j.nome + "|" + i).push(o);
    }));
    const valor = (lista) => (d.metrica === "m2" ? lista.reduce((s, o) => s + (o.susp ? 0 : o.area || 0), 0) : lista.length);
    let max = 0;
    PRODUTOS.forEach((j) => meses.forEach((_, i) => { max = Math.max(max, valor(I.celulas.get(j.nome + "|" + i) || [])); }));
    const passo = (v) => (v <= 0 || !max ? -1 : Math.min(5, Math.floor((v / max) * 6 - 1e-9)));
    const celula = (j, chave, destaque) => {
      const lista = I.celulas.get(j.nome + "|" + chave) || [];
      const v = valor(lista), m2 = lista.reduce((s, o) => s + (o.susp ? 0 : o.area || 0), 0);
      const outro = d.metrica === "m2" ? `${nf.format(lista.length)} obra${lista.length === 1 ? "" : "s"}` : `${compacto(m2)} m²`;
      if (!lista.length) return `<td class="vazia">–</td>`;
      const p = destaque ? -1 : passo(v);
      return `<td><button type="button" class="celula ${p >= 3 ? "escura" : ""}" style="${p >= 0 ? `background:var(--seq-${p})` : ""}" data-celula="${esc(j.nome + "|" + chave)}">
        <b>${d.metrica === "m2" ? compacto(v) : nf.format(v)}</b><small>${esc(outro)}</small></button></td>`;
    };
    $("matriz").innerHTML = `<table class="matriz">
      <thead><tr><th scope="col">Produto</th><th scope="col">Já na janela</th>${meses.map((m, i) => `<th scope="col">${i === 0 ? "Resto de " : ""}${MES_CURTO[m.getMonth()]}/${String(m.getFullYear()).slice(2)}</th>`).join("")}</tr></thead>
      <tbody>${PRODUTOS.map((j) => `<tr><th scope="row"><span class="dot" style="background:${j.cor}"></span>${esc(j.curto)}<small>${esc(j.desc)}</small></th>${celula(j, "agora", true)}${meses.map((_, i) => celula(j, i, false)).join("")}</tr>`).join("")}</tbody>
    </table>`;
  }

  // lista de obras no painel lateral (a partir de um número dos insights)
  function abrirListaObras(titulo, sub, obras, dataDe) {
    I.ultimaLista = { titulo, sub, obras, dataDe };
    const ordenadas = [...obras].sort((a, b) => (dataDe ? (dataDe(a) || 0) - (dataDe(b) || 0) : 0) || areaOk(b) - areaOk(a));
    const dlg = $("detalhe");
    dlg.innerHTML = `
      <div class="cab-dialog"><h3>${esc(titulo)}</h3><button class="btn discreto" type="button" data-fechar aria-label="Fechar">${ico("fechar")}</button></div>
      <div class="conteudo"><p class="fraco" style="margin:0">${esc(sub)}</p>
        <div class="obras-mini">${ordenadas.map((o) => linhaMini(o).replace('data-abrir-obra=', `data-voltar-lista="1" data-abrir-obra=`)
          .replace('<span class="t">', dataDe && dataDe(o) ? `<span class="fraco">entra por volta de ${dataDe(o).toLocaleDateString("pt-BR")}</span><span class="t">` : '<span class="t">')).join("")}</div></div>`;
    dlg.dataset.cno = ""; dlg.dataset.basico = ""; dlg.dataset.voltar = "";
    dlg.dataset.lista = "1";
    abrirPainel(dlg);
  }
  function cliqueInsights(t) {
    const aba = t.closest("[data-insights-aba]");
    if (aba) { I.aba = aba.dataset.insightsAba; renderInsights(); return true; }
    const dm = t.closest("[data-d-metrica]");
    if (dm) { I.d.metrica = dm.dataset.dMetrica; renderDemanda(); return true; }
    const cel = t.closest("[data-celula]");
    if (cel) {
      const [nome, chave] = cel.dataset.celula.split("|");
      const j = PRODUTOS.find((x) => x.nome === nome);
      const lista = I.celulas.get(cel.dataset.celula) || [];
      const m2 = lista.reduce((s, o) => s + (o.susp ? 0 : o.area || 0), 0);
      if (chave === "agora") abrirListaObras(`${j.curto}: já na janela`, `${nf.format(lista.length)} obras · ${nf.format(Math.round(m2))} m²`, lista);
      else {
        const m = new Date(HOJE.getFullYear(), HOJE.getMonth() + Number(chave), 1);
        abrirListaObras(`${j.curto}: entram em ${MES_CURTO[m.getMonth()]}/${m.getFullYear()}`, `${nf.format(lista.length)} obras · ${nf.format(Math.round(m2))} m² · data estimada pelo prazo típico`, lista, (o) => entrada(o, j));
      }
      return true;
    }
    const k = t.closest("[data-kpi]");
    if (k) {
      const v = k.dataset.kpi;
      if (v === "radar") { E.filtros.todas = filtrosPadrao("todas"); location.hash = "#todas"; }
      if (v === "novas") { E.filtros.todas = { ...filtrosPadrao("todas"), especial: "novas30", ordem: "registro" }; location.hash = "#todas"; }
      if (v === "entram") {
        const prox = (o) => PRODUTOS.map((j) => entrada(o, j)).filter((e) => e && e > HOJE).sort((a, b) => a - b)[0];
        abrirListaObras("Entram numa janela em 90 dias", `${nf.format(I.entram90.length)} obras · primeira janela de produto que se abre em cada uma`, I.entram90, prox);
      }
      if (v === "construtoras") { E.filtros.construtoras = { ...(E.filtros.construtoras || {}), busca: "", mun: "", dest: "", papel: "", salvas: false, ordem: "janela", soJanela: true }; location.hash = "#construtoras"; }
      return true;
    }
    const mmo = t.closest("[data-mapa-modo]");
    if (mmo) { I.mp.modo = mmo.dataset.mapaModo; renderMapa(); return true; }
    if (t.closest("[data-mapa-todos]")) { I.mp.todos = !I.mp.todos; renderMapa(); return true; }
    const mg = t.closest("[data-mapa-grupo]");
    if (mg) {
      const nome = mg.dataset.mapaGrupo, lista = (I.mapaGrupos && I.mapaGrupos.get(nome)) || [];
      const m2 = lista.reduce((s, o) => s + (o.susp ? 0 : o.area || 0), 0);
      abrirListaObras(`${nome}: ${nf.format(lista.length)} obras no radar`, `${nf.format(Math.round(m2))} m² somados · ordenadas pela maior área`, lista);
      return true;
    }
    const mm = t.closest("[data-m]");
    if (mm) { const [chave, v] = mm.dataset.m.split(":"); I.m[chave] = v; renderMercado(); return true; }
    const cid = t.closest("[data-cidade]");
    if (cid) { I.m.cidade = I.m.cidade === cid.dataset.cidade ? "" : cid.dataset.cidade; renderMercado(); window.scrollTo({ top: 0, behavior: "smooth" }); return true; }
    if (t.closest("[data-todas-cidades]")) { I.m.todasCid = !I.m.todasCid; renderMercado(); return true; }
    return false;
  }
  function mudouInsights(t) {
    if (t.id === "ins-uf") { I.uf = t.value; I.geo = null; I.d.mun = ""; I.m.cidade = ""; return renderInsights(); }
    const mapaD = { "d-mun": "mun", "d-dest": "dest", "d-area": "area" };
    if (mapaD[t.id]) { I.d[mapaD[t.id]] = t.value; return desenharMatriz(); }
    if (t.id === "m-cidade") { I.m.cidade = t.value; return renderMercado(); }
    if (t.id === "m-grupo") { I.m.grupo = t.value; return renderMercado(); }
    if (t.id === "m-infra") { I.m.infra = t.checked; return renderMercado(); }
    if (t.id === "mp-dest") { I.mp.dest = t.value; return renderMapa(); }
    if (t.id === "mp-area") { I.mp.area = t.value; return renderMapa(); }
  }

  // ---------- mapa: obras do radar por município ou por mesorregião
  const APELIDOS_MUN = { "ELDORADO DOS CARAJAS": "ELDORADO DO CARAJAS", "SANTA ISABEL DO PARA": "SANTA IZABEL DO PARA" };
  const normMun = (s) => {
    const n = (s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toUpperCase().replace(/[^A-Z ]/g, " ").replace(/\s+/g, " ").trim();
    return APELIDOS_MUN[n] || n;
  };
  I.mp = { modo: "municipio", dest: "", area: "", todos: false };
  async function carregarGeo() {
    if (I.geo) return I.geo;
    const pegar = (u) => fetch(u).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    const porUF = await Promise.all((ufIns() ? [ufIns()] : E.ufs || []).map(async (uf) => {
      const [m, r] = await Promise.all([pegar(`mapas/${uf.toLowerCase()}_municipios.geojson`), pegar(`mapas/${uf.toLowerCase()}_mesorregioes.geojson`)]);
      if (!m || !r) return null;
      m.features.forEach((f) => { f.properties.uf = uf; }); r.features.forEach((f) => { f.properties.uf = uf; });
      return [m, r];
    }));
    const ok = porUF.filter(Boolean);
    if (!ok.length) throw new Error("o mapa deste estado ainda não está disponível");
    const mun = { features: ok.flatMap((x) => x[0].features) }, meso = { features: ok.flatMap((x) => x[1].features) };
    // projeção simples: a região fica perto do Equador
    let minx = 180, maxx = -180, miny = 90, maxy = -90;
    const polys = (g) => (g.type === "MultiPolygon" ? g.coordinates : [g.coordinates]);
    meso.features.forEach((f) => polys(f.geometry).forEach((p) => p[0].forEach(([x, y]) => { minx = Math.min(minx, x); maxx = Math.max(maxx, x); miny = Math.min(miny, y); maxy = Math.max(maxy, y); })));
    const kx = Math.cos(((miny + maxy) / 2) * Math.PI / 180), W = 1000, esc = W / ((maxx - minx) * kx), H = (maxy - miny) * esc;
    const P = ([x, y]) => [(x - minx) * kx * esc, (maxy - y) * esc];
    const forma = (f) => {
      let d = "", melhor = null, maiorArea = -1;
      polys(f.geometry).forEach((p) => p.forEach((anel, i) => {
        const pts = anel.map(P);
        d += "M" + pts.map((q) => q[0].toFixed(1) + "," + q[1].toFixed(1)).join("L") + "Z";
        if (i) return;
        let a = 0, cx = 0, cy = 0;
        for (let k = 0; k < pts.length - 1; k++) { const c = pts[k][0] * pts[k + 1][1] - pts[k + 1][0] * pts[k][1]; a += c; cx += (pts[k][0] + pts[k + 1][0]) * c; cy += (pts[k][1] + pts[k + 1][1]) * c; }
        if (Math.abs(a) > maiorArea && a) { maiorArea = Math.abs(a); melhor = [cx / (3 * a), cy / (3 * a)]; }
      }));
      return { d, centro: melhor };
    };
    I.geo = {
      W, H,
      mun: mun.features.map((f) => ({ ...f.properties, chave: f.properties.uf + "|" + normMun(f.properties.nome), ...forma(f) })),
      meso: meso.features.map((f) => ({ ...f.properties, ...forma(f) })),
    };
    return I.geo;
  }
  async function renderMapa() {
    const corpo = $("insights-corpo");
    corpo.innerHTML = `<p class="vazio">Carregando o mapa…</p>`;
    let geo;
    try { geo = await carregarGeo(); }
    catch (e) { console.error(e); corpo.innerHTML = `<p class="vazio">Não foi possível carregar o mapa (${esc(e.message || e)}). Recarregue a página.</p>`; return; }
    const mp = I.mp, r = radar();
    const porDest = {};
    r.forEach((o) => { porDest[o.destinacao || "Não informado"] = (porDest[o.destinacao || "Não informado"] || 0) + 1; });
    const obras = r.filter((o) => (!mp.dest || (o.destinacao || "Não informado") === mp.dest) && (!mp.area || (o.area || 0) >= Number(mp.area)));
    const munPorChave = new Map(geo.mun.map((m) => [m.chave, m]));
    const grupos = new Map();   // nome do município ou da região -> obras
    let fora = 0;
    obras.forEach((o) => {
      const m = munPorChave.get((o.uf || umEstado() || "") + "|" + normMun(o.municipio));
      if (!m) { fora++; return; }
      const k = mp.modo === "regiao" ? m.mesorregiao : m.nome;
      if (!grupos.has(k)) grupos.set(k, []);
      grupos.get(k).push(o);
    });
    I.mapaGrupos = grupos;
    const n = (k) => (grupos.get(k) || []).length;
    const max = Math.max(1, ...[...grupos.values()].map((l) => l.length));
    let svg = `<svg class="mapa-svg" viewBox="0 0 ${geo.W} ${geo.H.toFixed(0)}" role="img" aria-label="Obras do radar ${mp.modo === "regiao" ? "por mesorregião" : "por município"} ${noEstado(false, ufIns())}">`;
    if (mp.modo === "regiao") {
      const passo = (v) => (v ? Math.min(5, Math.floor((v / max) * 6 - 1e-9)) : -1);
      geo.meso.forEach((g) => {
        const v = n(g.nome), p = passo(v);
        svg += `<path d="${g.d}" class="area-meso" fill="${p < 0 ? "var(--surface-2)" : `var(--seq-${p})`}" data-mapa-grupo="${esc(g.nome)}" tabindex="0"><title>${esc(g.nome)}: ${nf.format(v)} obras</title></path>`;
      });
      geo.meso.forEach((g) => {
        if (!g.centro) return;
        const [cx, cy] = g.centro, metro = g.nome === "Metropolitana de Belém";
        const escuro = !metro && passo(n(g.nome)) >= 3 ? " sobre-escuro" : "";
        const linhas = metro ? ["Metropolitana", "de Belém"] : g.nome.replace(" Paraense", "|Paraense").split("|");
        const [ox, oy] = { "Nordeste Paraense": [-50, 45] }[g.nome] || [0, 0];
        const tx = metro ? Math.min(cx + 30, geo.W - 100) : cx + ox, ty = metro ? cy - 150 : cy + oy - 14 * linhas.length;
        if (metro) svg += `<line x1="${cx.toFixed(1)}" y1="${(cy - 8).toFixed(1)}" x2="${tx.toFixed(1)}" y2="${(ty + 64).toFixed(1)}" class="guia"/>`;
        svg += `<text x="${tx.toFixed(1)}" y="${ty.toFixed(1)}" text-anchor="middle" class="rot-mapa forte${escuro}">${linhas.map((l, i) => `<tspan x="${tx.toFixed(1)}" dy="${i ? "1.1em" : 0}">${esc(l)}</tspan>`).join("")}</text>`
          + `<text x="${tx.toFixed(1)}" y="${(ty + 28 * linhas.length + 12).toFixed(1)}" text-anchor="middle" class="rot-mapa num-mapa${escuro}">${nf.format(n(g.nome))}</text>`;
      });
    } else {
      geo.mun.forEach((m) => { svg += `<path d="${m.d}" class="area-mun"><title>${esc(m.nome)}: ${nf.format(n(m.nome))} obras</title></path>`; });
      geo.meso.forEach((g) => { svg += `<path d="${g.d}" class="borda-meso"/>`; });
      const rmax = 40, raio = (v) => rmax * Math.sqrt(v / max);
      const comObras = geo.mun.filter((m) => n(m.nome) > 0 && m.centro).sort((a, b) => n(b.nome) - n(a.nome));
      comObras.forEach((m) => {
        const [cx, cy] = m.centro;
        svg += `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${Math.max(3, raio(n(m.nome))).toFixed(1)}" class="bolha" data-mapa-grupo="${esc(m.nome)}" tabindex="0"><title>${esc(m.nome)}: ${nf.format(n(m.nome))} obras</title></circle>`;
      });
      // legenda das bolhas (no canto sudeste, que é vazio) — dentro do SVG para ter a mesma escala do mapa
      const refs = [max, max / 4, max / 16].map((v) => Math.max(1, Math.round(v))).filter((v, i, a) => a.indexOf(v) === i);
      const lx = 840, lb = geo.H - 24, LEG = [790, lb - 2 * rmax - 52, geo.W, geo.H];
      svg += `<g class="leg-mapa" aria-hidden="true"><text x="${LEG[0]}" y="${lb - 2 * rmax - 22}" class="rot-mapa leg-tit">Nº de obras</text>`;
      refs.forEach((v) => {
        const rr = Math.max(3, raio(v)), topo = lb - 2 * rr;
        svg += `<circle cx="${lx}" cy="${(lb - rr).toFixed(1)}" r="${rr.toFixed(1)}" class="bolha leg"/>`
          + `<line x1="${lx}" y1="${topo.toFixed(1)}" x2="${lx + rmax + 14}" y2="${topo.toFixed(1)}" class="guia"/>`
          + `<text x="${lx + rmax + 20}" y="${(topo + 7).toFixed(1)}" class="rot-mapa">${nf.format(v)}</text>`;
      });
      svg += `</g>`;
      // nomes das maiores: ao lado da bolha, sem cobrir outro nome nem outra bolha;
      // se não couber (aglomerado de Belém), vai para o mar ao nordeste com uma linha-guia
      const bolhas = comObras.map((m) => ({ nome: m.nome, cx: m.centro[0], cy: m.centro[1], r: Math.max(3, raio(n(m.nome))) })).filter((b) => b.r >= 5);
      const toca = (c, b) => { const dx = b.cx - Math.max(c[0], Math.min(b.cx, c[2])), dy = b.cy - Math.max(c[1], Math.min(b.cy, c[3])); return dx * dx + dy * dy < b.r * b.r; };
      const cruza = (a, c) => !(a[2] < c[0] || a[0] > c[2] || a[3] < c[1] || a[1] > c[3]);
      const caixas = [LEG], noMar = [];
      const rotulo = (m) => `${esc(m.nome)} <tspan class="fraco-mapa">${nf.format(n(m.nome))}</tspan>`;
      comObras.slice(0, 30).forEach((m) => {
        if (caixas.length > 12) return;
        const [cx, cy] = m.centro, rr = Math.max(3, raio(n(m.nome)));
        const txt = `${m.nome} ${nf.format(n(m.nome))}`, w = txt.length * 11.6, h = 26;
        const opcoes = [[cx + rr + 5, cy + 7, "start"], [cx - rr - 5, cy + 7, "end"], [cx, cy - rr - 8, "middle"], [cx, cy + rr + 24, "middle"]];
        for (const [x, y, anc] of opcoes) {
          const x0 = anc === "start" ? x : anc === "end" ? x - w : x - w / 2;
          const caixa = [x0, y - 19, x0 + w, y - 19 + h];
          if (caixa[0] < 0 || caixa[2] > geo.W || caixa[1] < 0 || caixa[3] > geo.H) continue;
          if (caixas.some((c) => cruza(caixa, c)) || bolhas.some((b) => b.nome !== m.nome && toca(caixa, b))) continue;
          caixas.push(caixa);
          svg += `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="${anc}" class="rot-mapa rot-mun">${rotulo(m)}</text>`;
          return;
        }
        if (cx > geo.W * 0.6 && cy < geo.H * 0.4 && noMar.length < 6) { noMar.push({ m, cx, cy, rr, w }); caixas.push([0, 0, 0, 0]); }
      });
      // nomes que foram para o mar: coluna à esquerda das bolhas, alinhada à direita; a bolha mais a leste
      // fica no alto, assim as linhas-guia não se cruzam nem passam por cima dos nomes
      if (noMar.length) {
        const x = Math.max(...noMar.map((c) => c.w)) + 8 > Math.min(...noMar.map((c) => c.cx - c.rr)) - 30 ? geo.W - 8 : Math.min(...noMar.map((c) => c.cx - c.rr)) - 30;
        const base = Math.min(230, Math.min(...noMar.map((c) => c.cy - c.rr)) - 40);
        noMar.sort((a, b) => b.cx - a.cx).forEach((c, k) => {
          const y = base - 34 * (noMar.length - 1 - k);
          svg += `<polyline points="${c.cx.toFixed(1)},${(c.cy - c.rr).toFixed(1)} ${(x + 6).toFixed(1)},${(y - 7).toFixed(1)}" class="guia rot-mun"/>`
            + `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="end" class="rot-mapa rot-mun">${rotulo(c.m)}</text>`;
        });
      }
    }
    svg += `</svg>`;
    const legenda = mp.modo === "regiao"
      ? `<div class="escala-viz"><span>menos</span>${[0, 1, 2, 3, 4, 5].map((i) => `<i style="background:var(--seq-${i})"></i>`).join("")}<span>mais obras</span></div>` : "";
    // lista ordenada
    const itens = [...grupos.entries()].map(([k, l]) => ({ k, v: l.length, meso: mp.modo === "regiao" ? "" : (geo.mun.find((m) => m.nome === k) || {}).mesorregiao }))
      .sort((a, b) => b.v - a.v);
    const total = obras.length - fora;
    const mostrar = mp.modo === "regiao" || mp.todos ? itens : itens.slice(0, 15);
    const lista = mostrar.map((x) => `<button type="button" class="ranking-item" data-mapa-grupo="${esc(x.k)}">
        <span class="rk-nome">${esc(x.k)}${x.meso ? `<small>${esc(x.meso)}</small>` : ""}</span>
        <span class="rk-barra"><i style="width:${((x.v / max) * 100).toFixed(1)}%"></i></span>
        <span class="rk-num">${nf.format(x.v)}${mp.modo === "regiao" ? `<small>${Math.round((x.v / Math.max(1, total)) * 100)}%</small>` : ""}</span></button>`).join("");
    corpo.innerHTML = `
      <section class="painel">
        <div class="linha">
          <div class="campo"><span class="rotulo">Ver por</span><div class="modos" role="group" aria-label="Ver por">
            <button type="button" data-mapa-modo="municipio" aria-pressed="${mp.modo === "municipio"}">Município</button>
            <button type="button" data-mapa-modo="regiao" aria-pressed="${mp.modo === "regiao"}">Região</button></div></div>
          <div class="campo"><label for="mp-dest">Tipo de obra</label><select id="mp-dest"><option value="">Todos</option>${Object.entries(porDest).sort((a, b) => b[1] - a[1]).map(([k, v]) => `<option value="${esc(k)}" ${mp.dest === k ? "selected" : ""}>${esc(k)} (${v})</option>`).join("")}</select></div>
          <div class="campo"><label for="mp-area">Área mínima</label><select id="mp-area">${AREAS.map(([v, rot]) => `<option value="${v}" ${mp.area === v ? "selected" : ""}>${rot}</option>`).join("")}</select></div>
        </div>
      </section>
      <section class="cartao-viz">
        <div class="cab-viz"><h2>Obras no radar ${mp.modo === "regiao" ? "por região" : "por município"}</h2>
          <p>${nf.format(total)} obras ativas iniciadas desde 2023. ${mp.modo === "regiao" ? "Regiões = mesorregiões do IBGE." : "Contornos mais escuros = mesorregiões do IBGE."} Toque ${mp.modo === "regiao" ? "numa região" : "numa bolha"} ou na lista para ver as obras.</p></div>
        <div class="mapa-layout">
          <div class="mapa-caixa">${svg}${legenda}</div>
          <div class="ranking"><h3>${mp.modo === "regiao" ? "Regiões" : "Municípios com mais obras"}</h3>${lista || '<p class="fraco">Nenhuma obra com esses filtros.</p>'}
            ${mp.modo === "municipio" && itens.length > 15 ? `<button type="button" class="btn mais" data-mapa-todos>${mp.todos ? "Mostrar só os 15 primeiros" : `Mostrar os ${itens.length} municípios`}</button>` : ""}</div>
        </div>
        <p class="rodape-viz">Malhas: IBGE.${fora ? ` ${nf.format(fora)} obra(s) com município não localizado no mapa.` : ""}</p>
      </section>`;
  }

  // ---------- mercado
  async function rpcTudo(nome, args) {
    const out = [];
    for (let i = 0; ; i += PAGINA) {
      const { data, error } = await E.sb.rpc(nome, args).range(i, i + PAGINA - 1);
      if (error) throw error;
      out.push(...data);
      if (data.length < PAGINA) break;
    }
    return out;
  }
  async function dadosMercado() {
    const u = ufIns(), kT = (u || "") + "|" + (I.m.cidade || "*"), kC = I.m.grupo || "*";
    if (!I.cacheTipo.has(kT)) I.cacheTipo.set(kT, await rpcTudo("mercado_por_tipo", u ? { p_desde: MERC_DESDE, p_municipio: I.m.cidade || null, p_uf: u } : { p_desde: MERC_DESDE, p_municipio: I.m.cidade || null }));
    if (!I.cacheCid.has(kC)) {
      const tipos = I.m.grupo ? GRUPOS.find((g) => g.id === I.m.grupo).de : [null];
      const partes = await Promise.all(tipos.map((t) => rpcTudo("mercado_por_cidade", { p_desde: MERC_DESDE, p_tipo: t })));
      I.cacheCid.set(kC, partes.flat());
    }
    return { tipo: I.cacheTipo.get(kT), cid: u ? I.cacheCid.get(kC).filter((r) => !r.uf || r.uf === u) : I.cacheCid.get(kC) };
  }
  // períodos: chave e rótulo para mês, trimestre ou ano
  function periodoDe(dataIso, gran) {
    const a = Number(dataIso.slice(0, 4)), m = Number(dataIso.slice(5, 7)) - 1;
    if (gran === "ano") return { k: String(a), ini: new Date(a, 0, 1), fim: new Date(a + 1, 0, 1), rot: String(a) };
    if (gran === "mes") return { k: dataIso.slice(0, 7), ini: new Date(a, m, 1), fim: new Date(a, m + 1, 1), rot: `${MES_CURTO[m]}/${String(a).slice(2)}` };
    const t = Math.floor(m / 3);
    return { k: `${a}-T${t + 1}`, ini: new Date(a, t * 3, 1), fim: new Date(a, t * 3 + 3, 1), rot: `${t + 1}º tri ${a}` };
  }
  function listaPeriodos(gran) {
    const out = [];
    let d = new Date(2020, 0, 1);
    while (d <= HOJE) {
      const p = periodoDe(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`, gran);
      out.push(p);
      d = p.fim;
    }
    return out;
  }
  // a obra é cadastrada no CNO, em média, 1 a 2 meses depois de começar: períodos recentes vêm incompletos
  const CORTE_PARCIAL = new Date(HOJE.getFullYear(), HOJE.getMonth() - 3, 1);

  async function renderMercado() {
    const m = I.m;
    const corpo = $("insights-corpo");
    if (!corpo.querySelector("#viz-mercado")) corpo.innerHTML = `<p class="vazio">Carregando os dados do mercado…</p>`;
    else corpo.classList.add("recarregando");
    let dados;
    try { dados = await dadosMercado(); }
    catch (e) { console.error(e); corpo.innerHTML = `<p class="vazio">Não foi possível carregar o mercado (${esc(e.message || e)}). Recarregue a página.</p>`; return; }
    corpo.classList.remove("recarregando");
    const val = (r) => (m.metrica === "m2" ? Number(r.m2) || 0 : r.obras);
    const ok = (r) => (m.infra || !r.infra);
    // ---- série por tipo
    const periodos = listaPeriodos(m.gran);
    const idx = new Map(periodos.map((p, i) => [p.k, i]));
    const serie = GRUPOS.map(() => periodos.map(() => 0));
    dados.tipo.filter(ok).forEach((r) => {
      const g = grupoDe(r.tipo);
      if (m.grupo && g !== m.grupo) return;
      const i = idx.get(periodoDe(r.mes, m.gran).k);
      if (i != null) serie[GRUPOS.findIndex((x) => x.id === g)][i] += val(r);
    });
    // ---- janelas de 12 meses completos (sem o atraso de cadastro)
    const fimAtual = CORTE_PARCIAL, iniAtual = new Date(fimAtual.getFullYear() - 1, fimAtual.getMonth(), 1), iniAnt = new Date(fimAtual.getFullYear() - 2, fimAtual.getMonth(), 1);
    const janela = (dIso) => { const d = new Date(dIso + "T00:00:00"); return d >= iniAtual && d < fimAtual ? "atual" : d >= iniAnt && d < iniAtual ? "ant" : null; };
    const porGrupo = GRUPOS.map(() => ({ atual: 0, ant: 0 }));
    dados.tipo.filter(ok).forEach((r) => { const w = janela(r.mes); if (!w) return; porGrupo[GRUPOS.findIndex((x) => x.id === grupoDe(r.tipo))][w] += val(r); });
    const rotJan = (a, b) => `${MES_CURTO[a.getMonth()]}/${a.getFullYear()}–${MES_CURTO[new Date(b - DIA).getMonth()]}/${new Date(b - DIA).getFullYear()}`;
    // ---- cidades
    const cidades = new Map();
    const trimestres = listaPeriodos("trimestre").filter((p) => p.fim <= CORTE_PARCIAL);
    const tIdx = new Map(trimestres.map((p, i) => [p.k, i]));
    dados.cid.filter(ok).forEach((r) => {
      let c = cidades.get(r.municipio);
      if (!c) { c = { nome: r.municipio, atual: 0, ant: 0, total: 0, tri: trimestres.map(() => 0) }; cidades.set(r.municipio, c); }
      const v = val(r);
      c.total += v;
      const ti = tIdx.get(periodoDe(r.trimestre, "trimestre").k);
      if (ti != null) c.tri[ti] += v;
      // trimestre inteiro dentro da janela?
      const ini = new Date(r.trimestre + "T00:00:00");
      if (ini >= iniAtual && ini < fimAtual) c.atual += v; else if (ini >= iniAnt && ini < iniAtual) c.ant += v;
    });
    let lista = [...cidades.values()].filter((c) => c.atual + c.ant > 0);
    const minAnt = m.metrica === "m2" ? 5000 : 10;
    if (m.ordemCid === "crescimento") lista = lista.filter((c) => c.ant >= minAnt).sort((a, b) => (b.atual / b.ant) - (a.atual / a.ant));
    else lista.sort((a, b) => b.atual - a.atual);
    const todasCid = [...cidades.values()].sort((a, b) => b.total - a.total);
    const mostrar = m.todasCid ? lista : lista.slice(0, 15);
    const variacao = (a, b) => {
      if (!b) return a ? `<span class="var sobe">novo</span>` : `<span class="fraco">–</span>`;
      const p = Math.round(((a - b) / b) * 100);
      return p === 0 ? `<span class="var">0%</span>` : `<span class="var ${p > 0 ? "sobe" : "desce"}">${p > 0 ? "▲ +" : "▼ "}${nf.format(p)}%</span>`;
    };
    const fmtV = (v) => (m.metrica === "m2" ? compacto(v) + " m²" : nf.format(v));
    const soma = (campo) => porGrupo.reduce((acc, x, i) => acc + (!m.grupo || GRUPOS[i].id === m.grupo ? x[campo] : 0), 0);
    const unidade = m.metrica === "m2" ? "m²" : "obras";
    corpo.innerHTML = `
      <section class="painel">
        <div class="linha">
          <div class="campo"><span class="rotulo">Período</span><div class="modos" role="group" aria-label="Período">
            ${[["mes", "Mês"], ["trimestre", "Trimestre"], ["ano", "Ano"]].map(([k, r]) => `<button type="button" data-m="gran:${k}" aria-pressed="${m.gran === k}">${r}</button>`).join("")}</div></div>
          <div class="campo"><span class="rotulo">Contar</span><div class="modos" role="group" aria-label="Contar por">
            <button type="button" data-m="metrica:obras" aria-pressed="${m.metrica === "obras"}">Obras</button><button type="button" data-m="metrica:m2" aria-pressed="${m.metrica === "m2"}">m²</button></div></div>
          <div class="campo"><label for="m-cidade">Município</label><select id="m-cidade"><option value="">Todos os municípios</option>${todasCid.map((c) => `<option value="${esc(c.nome)}" ${m.cidade === c.nome ? "selected" : ""}>${esc(titulo(c.nome))}</option>`).join("")}</select></div>
          <div class="campo"><label for="m-grupo">Tipo de obra</label><select id="m-grupo"><option value="">Todos</option>${GRUPOS.map((g) => `<option value="${g.id}" ${m.grupo === g.id ? "selected" : ""}>${g.nome}</option>`).join("")}</select></div>
          <label class="toggle" for="m-infra"><input id="m-infra" type="checkbox" ${m.infra ? "checked" : ""}> Incluir infraestrutura</label>
        </div>
      </section>
      <section class="cartao-viz" id="viz-mercado">
        <div class="cab-viz"><h2>Obras que começaram ${m.cidade ? "em " + esc(titulo(m.cidade)) : noEstado(false, ufIns())}, por tipo</h2>
          <p>Todas as obras, de qualquer tamanho e situação, desde 2020, pela data de início. Sem regularizações de obras antigas.</p></div>
        <div class="legenda-viz">${GRUPOS.filter((g) => !m.grupo || g.id === m.grupo).map((g) => `<span><i style="background:${g.cor}"></i>${esc(g.nome)}</span>`).join("")}
          <span class="fraco"><i class="parcial-chave"></i>período incompleto</span></div>
        <div class="grafico" id="grafico"></div>
        <p class="nota">Os períodos mais recentes aparecem mais claros porque estão incompletos: a obra costuma ser cadastrada na Receita 1 a 2 meses depois de começar.</p>
      </section>
      <section class="cartao-viz">
        <div class="cab-viz"><h2>Por tipo: últimos 12 meses completos</h2><p>${rotJan(iniAtual, fimAtual)} comparado com ${rotJan(iniAnt, iniAtual)}.</p></div>
        <div class="tabela"><table class="t-viz"><thead><tr><th>Tipo</th><th class="n">Últimos 12 meses</th><th class="n">12 meses anteriores</th><th class="n">Variação</th></tr></thead>
          <tbody>${GRUPOS.map((g, i) => (m.grupo && g.id !== m.grupo ? "" : `<tr><td><span class="dot" style="background:${g.cor}"></span>${esc(g.nome)}</td><td class="n">${fmtV(porGrupo[i].atual)}</td><td class="n">${fmtV(porGrupo[i].ant)}</td><td class="n">${variacao(porGrupo[i].atual, porGrupo[i].ant)}</td></tr>`)).join("")}
          <tr class="total"><td>Total</td><td class="n">${fmtV(soma("atual"))}</td><td class="n">${fmtV(soma("ant"))}</td><td class="n">${variacao(soma("atual"), soma("ant"))}</td></tr></tbody></table></div>
      </section>
      <section class="cartao-viz">
        <div class="cab-viz"><h2>Cidades${m.grupo ? " · " + esc(GRUPOS.find((g) => g.id === m.grupo).nome) : ""}</h2>
          <p>${unidade === "m²" ? "m² de obras iniciadas" : "Obras iniciadas"} nos últimos 12 meses completos, contra os 12 anteriores. Toque numa cidade para ver o gráfico dela.</p>
          <div class="modos" role="group" aria-label="Ordenar cidades"><button type="button" data-m="ordemCid:volume" aria-pressed="${m.ordemCid === "volume"}">Mais obras</button><button type="button" data-m="ordemCid:crescimento" aria-pressed="${m.ordemCid === "crescimento"}">Mais crescimento</button></div></div>
        <div class="tabela"><table class="t-viz"><thead><tr><th>Cidade</th><th class="n">Últimos 12 meses</th><th class="n">Anteriores</th><th class="n">Variação</th><th>Desde 2020 (por trimestre)</th></tr></thead>
          <tbody>${mostrar.map((c) => `<tr class="${m.cidade === c.nome ? "sel" : ""}"><td><button type="button" class="link-cidade" data-cidade="${esc(c.nome)}">${esc(titulo(c.nome))}</button></td><td class="n">${fmtV(c.atual)}</td><td class="n">${fmtV(c.ant)}</td><td class="n">${variacao(c.atual, c.ant)}</td><td>${sparkline(c.tri)}</td></tr>`).join("") || `<tr><td colspan="5" class="fraco">Nenhuma cidade com volume suficiente para comparar.</td></tr>`}</tbody></table></div>
        ${lista.length > 15 ? `<button type="button" class="btn mais" data-todas-cidades>${m.todasCid ? "Mostrar só as 15 primeiras" : `Mostrar todas as ${nf.format(lista.length)} cidades`}</button>` : ""}
        ${m.ordemCid === "crescimento" ? `<p class="nota">Só cidades com pelo menos ${fmtV(minAnt)} nos 12 meses anteriores, para não exagerar o crescimento de quem partiu de quase zero.</p>` : ""}
      </section>`;
    desenharColunas($("grafico"), periodos, serie, m);
  }
  function sparkline(vals) {
    const w = 120, h = 28, max = Math.max(1, ...vals);
    const pts = vals.map((v, i) => [vals.length > 1 ? (i / (vals.length - 1)) * (w - 6) + 3 : w / 2, h - 3 - (v / max) * (h - 6)]);
    const ult = pts[pts.length - 1];
    return `<svg class="spark" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline points="${pts.map((p) => p.map((x) => x.toFixed(1)).join(",")).join(" ")}" fill="none" stroke="var(--muted)" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"/>${ult ? `<circle cx="${ult[0].toFixed(1)}" cy="${ult[1].toFixed(1)}" r="3" fill="var(--dado)"/>` : ""}</svg>`;
  }
  // colunas empilhadas por tipo, com dica ao tocar/passar o dedo
  function desenharColunas(alvo, periodos, serie, m) {
    const largura = Math.max(320, alvo.clientWidth || 600), altura = 260, mt = 16, mb = 34, ml = 52, mr = 8;
    const ativos = GRUPOS.map((g, i) => i).filter((i) => !m.grupo || GRUPOS[i].id === m.grupo);
    const totais = periodos.map((_, p) => ativos.reduce((s, i) => s + serie[i][p], 0));
    const bruto = Math.max(1, ...totais);
    const mag = Math.pow(10, Math.floor(Math.log10(bruto)));
    const passoY = [1, 2, 2.5, 5, 10].map((x) => x * mag / 4).find((x) => bruto / x <= 5) || mag;
    const maxY = Math.ceil(bruto / passoY) * passoY;
    const ph = altura - mt - mb, pw = largura - ml - mr;
    const banda = pw / periodos.length, bw = Math.max(2, Math.min(24, banda * 0.7));
    const y = (v) => mt + ph - (v / maxY) * ph;
    let svg = `<svg width="${largura}" height="${altura}" viewBox="0 0 ${largura} ${altura}" role="img" aria-label="Obras iniciadas por período e tipo, desde 2020">`;
    for (let v = 0; v <= maxY + 1e-9; v += passoY) {
      svg += `<line x1="${ml}" x2="${largura - mr}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}" stroke="var(--line)" stroke-width="1"/>`;
      svg += `<text x="${ml - 6}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end" class="eixo">${m.metrica === "m2" ? compacto(v) : nf.format(v)}</text>`;
    }
    periodos.forEach((p, pi) => {
      const x = ml + pi * banda + (banda - bw) / 2;
      const parcial = p.fim > CORTE_PARCIAL;
      let base = 0;
      const segs = ativos.filter((i) => serie[i][pi] > 0);
      segs.forEach((i, si) => {
        const v = serie[i][pi], y0 = y(base), y1 = y(base + v);
        const topo = si === segs.length - 1;
        const hgt = Math.max(0, y0 - y1 - (topo ? 0 : 2));
        const r = topo ? Math.min(4, bw / 2, hgt) : 0;
        const yt = y0 - hgt;
        svg += r > 0
          ? `<path d="M${x.toFixed(1)},${y0.toFixed(1)} V${(yt + r).toFixed(1)} Q${x.toFixed(1)},${yt.toFixed(1)} ${(x + r).toFixed(1)},${yt.toFixed(1)} H${(x + bw - r).toFixed(1)} Q${(x + bw).toFixed(1)},${yt.toFixed(1)} ${(x + bw).toFixed(1)},${(yt + r).toFixed(1)} V${y0.toFixed(1)} Z" fill="${GRUPOS[i].cor}" ${parcial ? 'opacity="0.38"' : ""}/>`
          : `<rect x="${x.toFixed(1)}" y="${yt.toFixed(1)}" width="${bw.toFixed(1)}" height="${hgt.toFixed(1)}" fill="${GRUPOS[i].cor}" ${parcial ? 'opacity="0.38"' : ""}/>`;
        base += v;
      });
      // rótulos do eixo: o ano no começo de cada ano
      const mostraAno = m.gran === "ano" || p.ini.getMonth() === 0;
      if (mostraAno) svg += `<text x="${(ml + pi * banda + (m.gran === "ano" ? banda / 2 : 0)).toFixed(1)}" y="${altura - 12}" text-anchor="${m.gran === "ano" ? "middle" : "start"}" class="eixo">${p.ini.getFullYear()}</text>`;
      svg += `<rect class="alvo" x="${(ml + pi * banda).toFixed(1)}" y="${mt}" width="${banda.toFixed(1)}" height="${ph}" fill="transparent" tabindex="0" data-p="${pi}"/>`;
    });
    svg += `<line x1="${ml}" x2="${largura - mr}" y1="${y(0).toFixed(1)}" y2="${y(0).toFixed(1)}" stroke="var(--muted)" stroke-width="1"/></svg>`;
    alvo.innerHTML = svg + `<div class="dica" hidden></div>`;
    const dica = alvo.querySelector(".dica");
    const mostrar = (el) => {
      const pi = Number(el.dataset.p), p = periodos[pi];
      dica.textContent = "";
      const t = document.createElement("div"); t.className = "dica-tit"; t.textContent = `${p.rot}${p.fim > CORTE_PARCIAL ? " (incompleto)" : ""}`; dica.appendChild(t);
      const tot = document.createElement("div"); tot.className = "dica-tot"; tot.textContent = `${m.metrica === "m2" ? compacto(totais[pi]) + " m²" : nf.format(totais[pi]) + " obras"}`; dica.appendChild(tot);
      [...ativos].reverse().forEach((i) => {
        if (!serie[i][pi]) return;
        const l = document.createElement("div"); l.className = "dica-linha";
        const k = document.createElement("i"); k.style.background = GRUPOS[i].cor; l.appendChild(k);
        const b = document.createElement("b"); b.textContent = m.metrica === "m2" ? compacto(serie[i][pi]) : nf.format(serie[i][pi]); l.appendChild(b);
        l.appendChild(document.createTextNode(" " + GRUPOS[i].nome)); dica.appendChild(l);
      });
      dica.hidden = false;
      const caixa = alvo.getBoundingClientRect(), r = el.getBoundingClientRect();
      const left = Math.min(Math.max(0, r.left - caixa.left + r.width / 2 - 90), caixa.width - 190);
      dica.style.left = left + "px"; dica.style.top = "4px";
      alvo.querySelectorAll(".alvo.ativo").forEach((a) => a.classList.remove("ativo")); el.classList.add("ativo");
    };
    alvo.querySelectorAll(".alvo").forEach((el) => {
      el.addEventListener("pointerenter", () => mostrar(el));
      el.addEventListener("focus", () => mostrar(el));
      el.addEventListener("click", () => mostrar(el));
    });
    alvo.addEventListener("pointerleave", () => { dica.hidden = true; });
  }
  let tResize;
  window.addEventListener("resize", () => { clearTimeout(tResize); tResize = setTimeout(() => { if (E.vista === "insights" && I.aba === "mercado" && $("grafico")) renderMercado(); }, 250); });

  // ------------------------------------------------------------ negócios (C1): um por obra e marca, em etapas
  const NEG_COLS = "id,cno,marca_id,etapa_id,responsavel_id,valor,previsao,observacao,criado_em,atualizado_em,etapa_desde,fechado_em";
  const PARADO_DIAS = 14, FECHADOS_DIAS = 90;
  const brlCurto = new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", notation: "compact", maximumFractionDigits: 1 });
  const nf2 = new Intl.NumberFormat("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
  const fmtMes = (d) => (d ? MESES[Number(String(d).slice(5, 7)) - 1] + "/" + String(d).slice(0, 4) : "");
  const mesISO = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  const mesAtual = () => mesISO(new Date(HOJE.getFullYear(), HOJE.getMonth(), 1));
  const hojeISO = () => `${HOJE.getFullYear()}-${String(HOJE.getMonth() + 1).padStart(2, "0")}-${String(HOJE.getDate()).padStart(2, "0")}`;
  const etapaDe = (id) => E.etapas.find((e) => e.id === id);
  const etapasAbertas = () => E.etapas.filter((e) => e.tipo === "aberta");
  const negDaObra = (cno) => E.negocios.filter((n) => n.cno === cno);
  const marcaDe = (id) => E.marcas.find((m) => m.id === id);
  const negAberto = (n) => !n.fechado_em;
  // campo de mês: navegadores sem <input type="month"> (Safari no computador) mostram texto "mm/aaaa"
  const temCampoMes = (() => { const i = document.createElement("input"); i.setAttribute("type", "month"); return i.type === "month"; })();
  const mesParaCampo = (d) => (!d ? "" : temCampoMes ? String(d).slice(0, 7) : `${String(d).slice(5, 7)}/${String(d).slice(0, 4)}`);
  function campoParaMes(v) {
    const t = String(v || "").trim(); if (!t) return null;
    let m = t.match(/^(\d{4})-(\d{1,2})$/); if (m) return Number(m[2]) >= 1 && Number(m[2]) <= 12 ? `${m[1]}-${m[2].padStart(2, "0")}-01` : undefined;
    m = t.match(/^(\d{1,2})\s*\/\s*(\d{4})$/); if (m) return Number(m[1]) >= 1 && Number(m[1]) <= 12 ? `${m[2]}-${m[1].padStart(2, "0")}-01` : undefined;
    return undefined;
  }
  const valorCurto = (v) => (v == null || v === "" ? "sem valor" : brlCurto.format(Number(v)));
  async function carregarNegocios() {
    try {
      const [et, ng] = await Promise.all([
        paginar(() => E.sb.from("negocio_etapas").select("id,nome,ordem,tipo").order("ordem").order("id")),
        paginar(() => E.sb.from("negocios").select(NEG_COLS).order("id")),
      ]);
      E.etapas = et; E.negocios = ng; E.negSemBanco = !et.length;
    } catch (e) {
      console.warn("negócios ainda não instalados:", e.message || e);
      E.etapas = []; E.negocios = []; E.negSemBanco = true;
    }
  }
  // situação do negócio: dias na etapa, parado, próxima ação (da obra, de quem atende) vencida, previsão que já passou
  function sitNeg(n) {
    const dias = Math.max(0, Math.floor((Date.now() - new Date(n.etapa_desde || n.criado_em).getTime()) / 86400000));
    const a = acompDe(n.cno, n.responsavel_id) || {}, aberto = negAberto(n);
    return { aberto, dias, parado: aberto && dias >= PARADO_DIAS, proxima: a.proxima_acao || null,
      vencida: aberto && !!a.proxima_acao && a.proxima_acao < hojeISO(), atrasada: aberto && !!n.previsao && n.previsao < mesAtual() };
  }
  // previsão sugerida: o mês em que a obra entra na janela da marca (ou este mês, se já entrou)
  function previsaoSugerida(o, m) {
    if (!o || o.pct == null || !m || !o.data_inicio) return null;
    const ini = new Date(o.data_inicio + "T00:00:00");
    const d = new Date(ini.getFullYear(), ini.getMonth() + Math.round((o.prazo * Number(m.fase_ini)) / 100), 1);
    const hoje = new Date(HOJE.getFullYear(), HOJE.getMonth(), 1);
    return mesISO(d < hoje ? hoje : d);
  }
  // valor digitado: "150.000,00", "150000", "1.234,5" ou "R$ 80 000"
  function lerValor(s) {
    const t = String(s || "").replace(/[R$\s]/g, "");
    if (!t) return null;
    const n = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t.replace(/\.(?=\d{3}(\D|$))/g, ""));
    return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) / 100 : NaN;
  }
  // etapa inicial de um negócio novo: segue o andamento antigo da obra, quando houver
  function etapaInicial(cno) {
    const ab = etapasAbertas(); if (!ab.length) return null;
    const e = encDe(cno)[0], st = ((e && acompDe(cno, e.vendedor_id)) || {}).status;
    const alvo = { contato: "qualificacao", visita: "qualificacao", proposta: "proposta", fechada: "negociacao" }[st];
    return (alvo && ab.find((x) => sem(x.nome).startsWith(alvo))) || ab[0];
  }
  const ANDAMENTO_ANTIGO = { contato: "Contato feito", visita: "Visita", proposta: "Proposta", fechada: "Fechada", perdida: "Perdida" };
  // obras em atendimento (minhas, ou de todos para o diretor) que ainda não têm nenhum negócio
  function obrasSemNegocio() {
    const com = new Set(E.negocios.map((n) => n.cno)), f = filtrosNeg();
    return [...new Set(E.enc.filter((e) => (ehAdmin() ? !f.resp || e.vendedor_id === f.resp : e.vendedor_id === E.eu.id)).map((e) => e.cno))]
      .filter((c) => !com.has(c) && E.obras.has(c)).map((c) => E.obras.get(c));
  }
  function resumoNegObra(cno) {
    const ns = negDaObra(cno);
    if (!ns.length) return `<span class="fraco">sem negócio</span>`;
    return `<span class="negs-mini">${ns.slice(0, 3).map((n) => { const m = marcaDe(n.marca_id) || {}, e = etapaDe(n.etapa_id) || {};
      return `<span class="mini" style="--c:${esc(m.cor || "#8a90a6")}">${esc(m.nome || "Marca")} · ${esc(e.nome || "")}</span>`; }).join("")}${ns.length > 3 ? `<span class="fraco">+${ns.length - 3}</span>` : ""}</span>`;
  }

  // ---- tela Negócios (quadro)
  function filtrosNeg() { return (E.filtros.negocios = E.filtros.negocios || { busca: "", marca: "", resp: "", prev: "", uf: "" }); }
  function renderNegocios() {
    const c = $("conteudo"), f = filtrosNeg();
    if (E.negSemBanco) { c.innerHTML = `<div class="aviso info">Os negócios ainda estão sendo instalados no banco. Recarregue a página em alguns minutos.</div>`; return; }
    const pessoas = ehAdmin() ? E.perfis.filter((p) => p.ativo || E.negocios.some((n) => n.responsavel_id === p.id)) : [];
    const marcas = E.marcas.filter((m) => m.ativa || E.negocios.some((n) => n.marca_id === m.id));
    const multi = E.ufs.length > 1, semNeg = obrasSemNegocio();
    c.innerHTML = `
      <section class="painel" aria-label="Filtros">
        <div class="linha">
          <div class="campo largo"><label for="n-busca">Buscar</label><input id="n-busca" type="search" value="${esc(f.busca)}" placeholder="Obra, cliente, cidade, marca…" autocomplete="off"></div>
          ${multi ? `<div class="campo"><label for="n-uf">Estado</label><select id="n-uf"><option value="">Todos os estados</option>${E.ufs.map((u) => `<option value="${u}" ${f.uf === u ? "selected" : ""}>${esc(nomeEstado(u))}</option>`).join("")}</select></div>` : ""}
          <div class="campo"><label for="n-marca">Marca</label><select id="n-marca"><option value="">Todas</option>${marcas.map((m) => `<option value="${m.id}" ${String(f.marca) === String(m.id) ? "selected" : ""}>${esc(m.nome)}</option>`).join("")}</select></div>
          ${ehAdmin() ? `<div class="campo"><label for="n-resp">Representante</label><select id="n-resp"><option value="">Todas</option>${pessoas.map((p) => `<option value="${esc(p.id)}" ${f.resp === p.id ? "selected" : ""}>${p.id === E.eu.id ? "Você" : esc(p.nome || p.email)}</option>`).join("")}</select></div>` : ""}
          <div class="campo"><label for="n-prev">Previsão de compra</label><select id="n-prev">${[["", "Todas"], ["atrasada", "Já passou"], ["mes", "Este mês"], ["3m", "Próximos 3 meses"], ["sem", "Sem previsão"]]
            .map(([v, r]) => `<option value="${v}" ${f.prev === v ? "selected" : ""}>${r}</option>`).join("")}</select></div>
        </div>
      </section>
      <div class="resumo">
        <span id="n-resumo"></span>
        <div class="resumo-acoes">
          ${semNeg.length ? `<button class="btn" type="button" data-sem-negocio>Obras sem negócio (${nf.format(semNeg.length)})</button>` : ""}
          ${ehAdmin() ? `<button class="btn" type="button" data-etapas>Etapas</button>` : ""}
        </div>
      </div>
      <p class="dica-quadro">Para mudar a etapa, arraste o cartão pela alça ${ico("arrastar")} ou toque nele. Em Ganho e Perdido ficam os fechados nos últimos ${FECHADOS_DIAS} dias.
        ${E.negocios.length ? "" : " Os negócios nascem nas obras: abra uma obra que você atende e toque em “+ Novo negócio”."}</p>
      <div class="quadro neg" id="grade"></div>`;
    aplicarNegocios();
  }
  function negFiltrados() {
    const f = filtrosNeg(), q = sem(f.busca.trim()), mes = mesAtual();
    const lim3 = mesISO(new Date(HOJE.getFullYear(), HOJE.getMonth() + 3, 1)), corte = Date.now() - FECHADOS_DIAS * 86400000;
    return E.negocios.filter((n) => {
      const o = E.obras.get(n.cno);
      if (n.fechado_em && new Date(n.fechado_em).getTime() < corte) return false;
      if (f.marca && String(n.marca_id) !== String(f.marca)) return false;
      if (f.resp && n.responsavel_id !== f.resp) return false;
      if (f.uf && (!o || o.uf !== f.uf)) return false;
      if (f.prev === "sem" && n.previsao) return false;
      if (f.prev === "atrasada" && !(n.previsao && n.previsao < mes && negAberto(n))) return false;
      if (f.prev === "mes" && n.previsao !== mes) return false;
      if (f.prev === "3m" && !(n.previsao && n.previsao >= mes && n.previsao < lim3)) return false;
      if (q) {
        const cli = (E.cliObra.get(n.cno) || {}).cliente_nome || "", m = marcaDe(n.marca_id);
        if (!sem([o ? o.busca : n.cno, cli, m ? m.nome : "", nomeDe(n.responsavel_id)].join(" ")).includes(q)) return false;
      }
      return true;
    });
  }
  const somaValor = (l) => l.reduce((s, n) => s + (Number(n.valor) || 0), 0);
  // em aberto: primeiro o que pede atenção, depois a compra mais perto; fechados: os mais recentes primeiro
  function ordemNeg(a, b) {
    if (a.fechado_em || b.fechado_em) return String(b.fechado_em || "").localeCompare(String(a.fechado_em || ""));
    const sa = sitNeg(a), sb = sitNeg(b);
    return (sb.vencida - sa.vencida) || String(a.previsao || "9999").localeCompare(String(b.previsao || "9999")) || (Number(b.valor) || 0) - (Number(a.valor) || 0);
  }
  function aplicarNegocios() {
    const g = $("grade"); if (!g || E.vista !== "negocios") return;
    const lista = negFiltrados(), abertos = lista.filter(negAberto), x = g.scrollLeft;
    $("n-resumo").innerHTML = `<strong id="qtd">${nf.format(abertos.length)}</strong> negócio${abertos.length === 1 ? "" : "s"} em aberto${somaValor(abertos) ? ` · <strong>${esc(brlCurto.format(somaValor(abertos)))}</strong>` : ""}`;
    g.innerHTML = E.etapas.map((e) => {
      const cs = lista.filter((n) => n.etapa_id === e.id).sort(ordemNeg), tot = somaValor(cs);
      return `<section class="coluna${e.tipo !== "aberta" ? " fechada " + e.tipo : ""}" data-etapa="${e.id}" aria-label="${esc(e.nome)}: ${cs.length}">
        <h3 class="col-cab"><span class="et">${esc(e.nome)}</span><b>${nf.format(cs.length)}</b></h3>
        <p class="col-total">${tot ? esc(brlCurto.format(tot)) : "&nbsp;"}</p>
        <div class="col-cards">${cs.map(cartaoNeg).join("") || `<p class="col-vazia">nenhum</p>`}</div></section>`;
    }).join("");
    g.scrollLeft = x;
    if (E.negFoco) { const col = g.querySelector(`[data-etapa="${E.negFoco}"]`); E.negFoco = null; if (col) col.scrollIntoView({ block: "nearest", inline: "start" }); }
    const d = $("dlg-negocio"); if (d.open && NEG.atual && NEG.atual.id) marcarSelecionada(String(NEG.atual.id), "negocio");
  }
  function cartaoNeg(n) {
    const o = E.obras.get(n.cno), m = marcaDe(n.marca_id) || { nome: "Marca", cor: "#8a90a6" }, s = sitNeg(n);
    const cli = (E.cliObra.get(n.cno) || {}).cliente_nome;
    const rod = [s.vencida ? `<span class="q-vencida">ação vencida ${dataBR(s.proxima)}</span>` : s.proxima && s.aberto ? `<span class="fraco">próxima ação ${dataBR(s.proxima)}</span>` : "",
      s.parado ? `<span class="q-parada">parado há ${s.dias} dias</span>` : "", s.atrasada ? `<span class="q-parada">previsão passou</span>` : ""].join("");
    return `<div class="card-q card-n${s.vencida || s.parado ? " atencao" : ""}" data-negocio="${n.id}" tabindex="0" role="button" aria-label="Negócio ${esc(m.nome)} em ${esc(o ? o.tNome : n.cno)}">
      <div class="q-top"><span class="mini" style="--c:${esc(m.cor)}">${esc(m.nome)}</span><span class="q-valor">${esc(valorCurto(n.valor))}</span>
        <button type="button" class="alca" data-alca aria-label="Arrastar para outra etapa" title="Arrastar">${ico("arrastar")}</button></div>
      <div class="q-obra">${esc(o ? o.tNome : "Obra " + n.cno)}</div>
      <div class="q-cli">${cli ? esc(cli) : `<span class="fraco">sem cliente</span>`}</div>
      <div class="q-sub">${o ? esc(o.tMun || titulo(o.municipio)) : ""}${n.previsao ? `${o ? " · " : ""}compra ${esc(fmtMes(n.previsao))}` : ""}</div>
      ${ehAdmin() ? `<div class="q-quem">${n.responsavel_id === E.eu.id ? "Você" : esc(nomeDe(n.responsavel_id))}</div>` : ""}
      ${rod ? `<div class="q-rodape">${rod}</div>` : ""}
    </div>`;
  }
  // depois de criar, mover ou excluir: redesenha o que estiver na tela
  function depoisNegocio(cno) {
    renderAbas();
    if (E.vista === "negocios") aplicarNegocios();
    else if ((E.vista === "minhas" || E.vista === "todas") && cno) { atualizarFicha(cno); if (E.vista === "minhas" && $("chips")) renderChips(baseFiltrada()); }
    if (E.vista === "equipe") renderEquipe();
    const d = $("detalhe"); if (d.open && d.dataset.cno && d.dataset.cno === cno) reabrir();
  }
  const erroNeg = (e) => (e && e.code === "P0001" ? e.message
    : e && (e.code === "42501" || /security|permission/i.test(e.message || "")) ? "Sem permissão para mexer neste negócio."
    : "Não foi possível salvar o negócio. Tente de novo.");
  async function moverNegocio(id, etapa) {
    const n = E.negocios.find((x) => x.id === id), e = etapaDe(etapa);
    if (!n || !e || n.etapa_id === etapa) return;
    if (e.tipo === "ganho" && !(Number(n.valor) > 0)) return abrirNegocio({ id, etapa, aviso: "Informe o valor do negócio para marcar como ganho." });
    const { data, error } = await E.sb.from("negocios").update({ etapa_id: etapa }).eq("id", id).select(NEG_COLS);
    if (error || !data || !data.length) { if (error && error.code !== "P0001") console.error(error); return toast(erroNeg(error)); }
    Object.assign(n, data[0]);
    depoisNegocio(n.cno);
    toast(`${(marcaDe(n.marca_id) || {}).nome || "Negócio"}: ${e.nome}`);
  }

  // ---- arrastar: pela alça (toque e caneta) ou pelo cartão inteiro (mouse)
  const ARR = { card: null, pendente: null, solto: 0 };
  function iniciarArraste(ev, card) {
    const r = card.getBoundingClientRect(), fant = card.cloneNode(true);
    fant.classList.add("fantasma"); fant.removeAttribute("tabindex"); fant.style.width = r.width + "px";
    document.body.appendChild(fant);
    Object.assign(ARR, { card, fant, id: Number(card.dataset.negocio), dx: ev.clientX - r.left, dy: ev.clientY - r.top, alvo: null });
    card.classList.add("arrastando"); document.body.classList.add("arrastando-neg");
    moverFantasma(ev);
  }
  function moverFantasma(ev) {
    ARR.fant.style.transform = `translate(${ev.clientX - ARR.dx}px, ${ev.clientY - ARR.dy}px) rotate(1.5deg)`;
    const sob = document.elementFromPoint(ev.clientX, ev.clientY), col = sob && sob.closest("#grade .coluna");
    if (ARR.alvo !== col) { if (ARR.alvo) ARR.alvo.classList.remove("solta"); ARR.alvo = col; if (col) col.classList.add("solta"); }
    const g = $("grade"), gr = g.getBoundingClientRect();
    if (ev.clientX < gr.left + 48) g.scrollLeft -= 16; else if (ev.clientX > gr.right - 48) g.scrollLeft += 16;
  }
  function fimArraste(cancelar) {
    const { card, fant, alvo, id } = ARR;
    ARR.card = null; ARR.solto = Date.now();
    fant.remove(); card.classList.remove("arrastando"); document.body.classList.remove("arrastando-neg");
    if (alvo) alvo.classList.remove("solta");
    if (!cancelar && alvo) moverNegocio(id, Number(alvo.dataset.etapa));
  }
  $("conteudo").addEventListener("pointerdown", (ev) => {
    if (E.vista !== "negocios" || ev.button > 0 || ARR.card) return;
    const card = ev.target.closest(".card-n"), alca = ev.target.closest("[data-alca]");
    if (!card || (ev.pointerType !== "mouse" && !alca)) return;
    if (alca) { ev.preventDefault(); return iniciarArraste(ev, card); }
    ARR.pendente = { card, x: ev.clientX, y: ev.clientY };
  });
  document.addEventListener("pointermove", (ev) => {
    if (ARR.pendente && Math.hypot(ev.clientX - ARR.pendente.x, ev.clientY - ARR.pendente.y) > 6) { const p = ARR.pendente; ARR.pendente = null; iniciarArraste(ev, p.card); }
    if (ARR.card) { ev.preventDefault(); moverFantasma(ev); }
  });
  document.addEventListener("pointerup", () => { ARR.pendente = null; if (ARR.card) fimArraste(false); });
  document.addEventListener("pointercancel", () => { ARR.pendente = null; if (ARR.card) fimArraste(true); });
  // no toque, a alça segura a rolagem enquanto arrasta
  document.addEventListener("touchmove", (ev) => { if (ARR.card) ev.preventDefault(); }, { passive: false });

  // ---- janela do negócio: criar (a partir da obra) ou editar
  const NEG = { atual: null };
  function abrirNegocio(op) {
    const n = op.id ? E.negocios.find((x) => x.id === op.id) : null;
    const cno = n ? n.cno : op.cno, o = E.obras.get(cno);
    if (!n && !cno) return;
    NEG.atual = { id: n ? n.id : null, cno };
    const pode = !n || ehAdmin() || n.responsavel_id === E.eu.id;
    const cli = (E.cliObra.get(cno) || {}).cliente_nome, m0 = n && marcaDe(n.marca_id);
    $("neg-titulo").textContent = n ? `Negócio ${m0 ? m0.nome : ""}` : "Novo negócio";
    $("neg-obra").innerHTML = `<b>${esc(o ? o.tNome : cno)}</b>${o ? ` · ${esc(o.tMun || titulo(o.municipio))}` : ""}<br>
      <span class="fraco">${cli ? "Cliente: " + esc(cli) : "Obra sem cliente definido"}${n && ehAdmin() ? ` · com ${n.responsavel_id === E.eu.id ? "você" : esc(nomeDe(n.responsavel_id))}` : ""}</span>`;
    const usadas = new Set(negDaObra(cno).map((x) => x.marca_id)), livres = E.marcas.filter((m) => m.ativa && !usadas.has(m.id));
    $("neg-marca-campo").hidden = !!n;
    $("neg-marca").innerHTML = livres.map((m) => `<option value="${m.id}">${esc(m.nome)}${m.descricao ? " · " + esc(m.descricao) : ""}</option>`).join("");
    const ets = n ? E.etapas : etapasAbertas(), et = op.etapa || (n ? n.etapa_id : (etapaInicial(cno) || {}).id);
    $("neg-etapa").innerHTML = ets.map((e) => `<option value="${e.id}" ${e.id === et ? "selected" : ""}>${esc(e.nome)}</option>`).join("");
    $("neg-valor").value = n && n.valor != null ? nf2.format(Number(n.valor)) : "";
    $("neg-obs").value = n ? n.observacao || "" : "";
    if (!temCampoMes) { $("neg-previsao").type = "text"; $("neg-previsao").placeholder = "mm/aaaa"; $("neg-previsao").inputMode = "numeric"; }
    $("neg-previsao").value = n ? mesParaCampo(n.previsao) : mesParaCampo(previsaoSugerida(o, marcaDe(Number($("neg-marca").value))));
    dicaPrevisao();
    const antigo = !n && ANDAMENTO_ANTIGO[((acompDe(cno, (encDe(cno)[0] || {}).vendedor_id) || {}).status)];
    $("neg-antigo").hidden = !antigo; $("neg-antigo").textContent = antigo ? `Andamento antigo desta obra: ${antigo}. A etapa já vem escolhida a partir dele.` : "";
    ["neg-etapa", "neg-valor", "neg-previsao", "neg-obs", "neg-salvar"].forEach((id) => ($(id).disabled = !pode));
    $("neg-salvar").textContent = n ? "Salvar" : "Criar negócio";
    $("neg-excluir").hidden = !n || !(ehAdmin() || (n.responsavel_id === E.eu.id && !n.fechado_em));
    $("neg-excluir").dataset.confirmar = ""; $("neg-excluir").textContent = "Excluir negócio";
    $("neg-erro").textContent = op.aviso || ""; $("neg-erro").hidden = !op.aviso;
    const dlg = $("dlg-negocio"); if (!dlg.open) dlg.showModal();
    if (op.aviso) $("neg-valor").focus();
    if (E.vista === "negocios" && n) marcarSelecionada(String(n.id), "negocio");
  }
  function dicaPrevisao() {
    const c = NEG.atual; if (!c) return;
    const n = c.id && E.negocios.find((x) => x.id === c.id), o = E.obras.get(c.cno);
    const m = n ? marcaDe(n.marca_id) : marcaDe(Number($("neg-marca").value)), s = previsaoSugerida(o, m);
    const jan = m ? `janela da ${m.nome} (${nf.format(Number(m.fase_ini))}% a ${nf.format(Number(m.fase_fim))}% do prazo)` : "";
    $("neg-dica").textContent = !m ? "" : !s ? "Sem data de início da obra: preencha a previsão pelo que o cliente disser."
      : o.pct >= Number(m.fase_fim) ? `A obra já passou da ${jan}: confirme a previsão com o cliente.`
      : o.pct >= Number(m.fase_ini) ? `A obra está na ${jan} agora: a compra pode sair já.`
      : `Pela ${jan}, a compra cai por volta de ${fmtMes(s)}.`;
  }
  $("neg-marca").addEventListener("change", () => {
    const o = NEG.atual && E.obras.get(NEG.atual.cno), s = previsaoSugerida(o, marcaDe(Number($("neg-marca").value)));
    $("neg-previsao").value = mesParaCampo(s); dicaPrevisao();
  });
  async function salvarNegocio() {
    const c = NEG.atual; if (!c) return;
    const erro = (t) => { $("neg-erro").textContent = t; $("neg-erro").hidden = false; };
    const v = lerValor($("neg-valor").value);
    if (Number.isNaN(v)) return erro("Valor inválido. Escreva, por exemplo, 150.000,00.");
    const prev = campoParaMes($("neg-previsao").value);
    if (prev === undefined) return erro("Previsão de compra: escolha o mês e o ano (por exemplo, 03/2027).");
    const obs = $("neg-obs").value.trim() || null, etapa = Number($("neg-etapa").value);
    const e = etapaDe(etapa);
    if (e && e.tipo === "ganho" && !(v > 0)) return erro("Informe o valor do negócio para marcar como ganho.");
    const btn = $("neg-salvar"); btn.disabled = true;
    try {
      if (c.id) {
        const { data, error } = await E.sb.from("negocios").update({ etapa_id: etapa, valor: v, previsao: prev, observacao: obs }).eq("id", c.id).select(NEG_COLS);
        if (error || !data || !data.length) { if (error && error.code !== "P0001") console.error(error); return erro(erroNeg(error)); }
        Object.assign(E.negocios.find((x) => x.id === c.id), data[0]);
        toast("Negócio salvo");
      } else {
        const marca = Number($("neg-marca").value);
        if (!marca) return erro("Escolha a marca do negócio.");
        const r = await E.sb.rpc("criar_negocio", { p_cno: c.cno, p_marca: marca, p_etapa: etapa, p_valor: v, p_previsao: prev, p_obs: obs });
        if (r.error) { if (r.error.code !== "P0001") console.error(r.error); return erro(erroNeg(r.error)); }
        const id = Array.isArray(r.data) ? r.data[0] : r.data;
        const { data, error } = await E.sb.from("negocios").select(NEG_COLS).eq("id", id);
        if (error) throw error;
        E.negocios.push(...data);
        toast(`Negócio ${(marcaDe(marca) || {}).nome || ""} criado`);
      }
      $("dlg-negocio").close();
      depoisNegocio(c.cno);
    } catch (e) { console.error(e); erro("Não foi possível salvar o negócio. Tente de novo."); }
    finally { btn.disabled = false; }
  }
  async function excluirNegocio() {
    const c = NEG.atual, b = $("neg-excluir"); if (!c || !c.id) return;
    if (b.dataset.confirmar !== "1") { b.dataset.confirmar = "1"; b.textContent = "Toque de novo para excluir"; return; }
    const { data, error } = await E.sb.from("negocios").delete().eq("id", c.id).select("id");
    if (error || !data || !data.length) { if (error) console.error(error); $("neg-erro").textContent = erroNeg(error); $("neg-erro").hidden = false; return; }
    E.negocios = E.negocios.filter((x) => x.id !== c.id);
    $("dlg-negocio").close(); depoisNegocio(c.cno); toast("Negócio excluído");
  }
  $("neg-salvar").addEventListener("click", salvarNegocio);
  $("neg-excluir").addEventListener("click", excluirNegocio);
  $("neg-ver-obra").addEventListener("click", () => { const c = NEG.atual; $("dlg-negocio").close(); if (c) abrirDetalhe(c.cno); });
  $("dlg-negocio").addEventListener("close", () => { NEG.atual = null; if (E.vista === "negocios") marcarSelecionada(null); });
  $("form-negocio").addEventListener("submit", (ev) => { if (ev.submitter && ev.submitter.value === "cancelar") return; ev.preventDefault(); salvarNegocio(); });

  // ---- bloco "Negócios" no painel da obra
  function blocoNegocios(o) {
    if (E.negSemBanco) return minha(o.cno) ? `<section><h4>Próxima ação</h4>${campoProxima(o)}</section>` : "";
    const encs = encDe(o.cno), ns = negDaObra(o.cno), pode = encs.length > 0 && (ehAdmin() || minha(o.cno));
    if (!ns.length && !pode && !minha(o.cno)) return "";
    const usadas = new Set(ns.map((n) => n.marca_id)), livres = E.marcas.filter((m) => m.ativa && !usadas.has(m.id));
    const linhas = ns.map((n) => { const m = marcaDe(n.marca_id) || {}, e = etapaDe(n.etapa_id) || {};
      return `<button type="button" class="neg-linha" data-abrir-negocio="${n.id}"><span class="mini" style="--c:${esc(m.cor || "#8a90a6")}">${esc(m.nome || "Marca")}</span>
        <span class="et-pill ${esc(e.tipo || "")}">${esc(e.nome || "")}</span><span class="v">${esc(valorCurto(n.valor))}</span>
        <span class="fraco">${n.previsao ? "compra " + esc(fmtMes(n.previsao)) : ""}</span></button>`; }).join("");
    return `<section><h4>Negócios</h4>
      ${linhas ? `<div class="negs-obra">${linhas}</div>` : `<p class="fraco" style="margin:0">${encs.length ? "Nenhum negócio nesta obra ainda. Crie um para cada marca que você vai vender aqui." : "Pesque ou encaminhe a obra para criar negócios."}</p>`}
      ${pode && livres.length && etapasAbertas().length ? `<div class="linha"><button class="btn" type="button" data-novo-negocio="${esc(o.cno)}">+ Novo negócio</button></div>` : ""}
      ${minha(o.cno) ? campoProxima(o) : ""}</section>`;
  }
  function campoProxima(o) {
    const a = acompDe(o.cno, E.eu.id) || {}, id = "px" + o.cno + (E.vistaDialog ? "d" : "");
    return `<div class="campo campo-proxima"><label for="${id}">Próxima ação na obra</label><input id="${id}" type="date" data-proxima="${esc(o.cno)}" value="${esc(a.proxima_acao || "")}"></div>`;
  }

  // ---- etapas (só o diretor): criar, renomear, reordenar, excluir
  async function recarregarEtapas() {
    const { data, error } = await E.sb.from("negocio_etapas").select("id,nome,ordem,tipo").order("ordem").order("id");
    if (!error && data) E.etapas = data;
  }
  function abrirEtapas() { $("etapas-erro").hidden = true; $("etapa-nova").value = ""; desenharEtapas(); $("dlg-etapas").showModal(); }
  function desenharEtapas(excluindo) {
    const ab = etapasAbertas(), cont = (id) => E.negocios.filter((n) => n.etapa_id === id).length;
    $("etapas-lista").innerHTML = ab.map((e, i) => `<div class="etapa-ed" data-etapa-ed="${e.id}">
        <span class="n-et">${i + 1}</span>
        <input type="text" value="${esc(e.nome)}" maxlength="40" data-renomear-etapa="${e.id}" aria-label="Nome da etapa ${i + 1}">
        <span class="fraco qt">${cont(e.id) ? nf.format(cont(e.id)) + " neg." : ""}</span>
        <button type="button" class="btn discreto" data-subir-etapa="${e.id}" ${i === 0 ? "disabled" : ""} aria-label="Subir ${esc(e.nome)}">↑</button>
        <button type="button" class="btn discreto" data-descer-etapa="${e.id}" ${i === ab.length - 1 ? "disabled" : ""} aria-label="Descer ${esc(e.nome)}">↓</button>
        <button type="button" class="btn discreto" data-excluir-etapa="${e.id}" ${ab.length < 2 ? "disabled" : ""}>Excluir</button>
        ${excluindo === e.id ? `<div class="mover-et"><label for="et-destino">Os ${nf.format(cont(e.id))} negócios desta etapa vão para</label>
          <select id="et-destino">${ab.filter((x) => x.id !== e.id).map((x) => `<option value="${x.id}">${esc(x.nome)}</option>`).join("")}</select>
          <button type="button" class="btn primario" data-confirmar-excluir-etapa="${e.id}">Excluir etapa</button></div>` : ""}
      </div>`).join("") + E.etapas.filter((e) => e.tipo !== "aberta").map((e) => `<div class="etapa-ed fixa"><span class="n-et">✓</span><span>${esc(e.nome)}</span><span class="fraco">fixa</span></div>`).join("");
    $("etapa-nova").disabled = $("etapa-add").disabled = ab.length >= 10;
  }
  async function acaoEtapa(fn) {
    $("etapas-erro").hidden = true;
    try {
      const r = await fn();
      if (r && r.error) {
        if (r.error.code !== "P0001" && r.error.code !== "23505") console.error(r.error);
        $("etapas-erro").textContent = r.error.code === "23505" ? "Já existe uma etapa com esse nome." : erroNeg(r.error).replace("negócio", "etapa");
        $("etapas-erro").hidden = false;
      }
    } catch (e) { console.error(e); $("etapas-erro").textContent = "Não foi possível mudar as etapas. Tente de novo."; $("etapas-erro").hidden = false; }
    await recarregarEtapas(); desenharEtapas();
    if (E.vista === "negocios") aplicarNegocios();
  }
  $("dlg-etapas").addEventListener("click", (ev) => {
    const t = ev.target, ab = etapasAbertas().map((e) => e.id);
    const sobe = t.closest("[data-subir-etapa]"), desce = t.closest("[data-descer-etapa]");
    if (sobe || desce) {
      const id = Number((sobe || desce).dataset.subirEtapa || (sobe || desce).dataset.descerEtapa), i = ab.indexOf(id), j = sobe ? i - 1 : i + 1;
      if (j < 0 || j >= ab.length) return;
      [ab[i], ab[j]] = [ab[j], ab[i]];
      return acaoEtapa(() => E.sb.rpc("ordenar_etapas", { p_ids: ab }));
    }
    const ex = t.closest("[data-excluir-etapa]");
    if (ex) {
      const id = Number(ex.dataset.excluirEtapa);
      if (E.negocios.some((n) => n.etapa_id === id)) return desenharEtapas(id);
      return acaoEtapa(() => E.sb.rpc("excluir_etapa", { p_id: id, p_destino: null }));
    }
    const cf = t.closest("[data-confirmar-excluir-etapa]");
    if (cf) {
      const id = Number(cf.dataset.confirmarExcluirEtapa), destino = Number($("et-destino").value);
      return acaoEtapa(async () => {
        const r = await E.sb.rpc("excluir_etapa", { p_id: id, p_destino: destino });
        if (!r.error) { E.negocios.forEach((n) => { if (n.etapa_id === id) { n.etapa_id = destino; n.etapa_desde = new Date().toISOString(); } }); }
        return r;
      });
    }
    if (t.id === "etapa-add") {
      const nome = $("etapa-nova").value.trim(); if (!nome) return $("etapa-nova").focus();
      return acaoEtapa(async () => { const r = await E.sb.from("negocio_etapas").insert({ nome }); if (!r.error) $("etapa-nova").value = ""; return r; });
    }
  });
  $("dlg-etapas").addEventListener("change", (ev) => {
    const t = ev.target.closest("[data-renomear-etapa]"); if (!t) return;
    const id = Number(t.dataset.renomearEtapa), nome = t.value.trim(), e = etapaDe(id);
    if (!nome || !e || nome === e.nome) { t.value = e ? e.nome : t.value; return; }
    acaoEtapa(() => E.sb.from("negocio_etapas").update({ nome }).eq("id", id));
  });
  $("dlg-etapas").addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.id === "etapa-nova") { ev.preventDefault(); $("etapa-add").click(); } });

  // ------------------------------------------------------------ equipe (admin)
  // negócios de cada pessoa por etapa, mais os sinais de atenção (parados, obras sem negócio, ações vencidas)
  function painelEquipe() {
    E.eqGrupos = new Map();
    if (E.negSemBanco) return "";
    const corte = Date.now() - FECHADOS_DIAS * 86400000;
    const pessoas = E.perfis.filter((p) => p.ativo || E.negocios.some((n) => n.responsavel_id === p.id)).map((p) => ({ p,
      negs: E.negocios.filter((n) => n.responsavel_id === p.id),
      obras: [...new Set(E.enc.filter((e) => e.vendedor_id === p.id && E.obras.has(e.cno)).map((e) => e.cno))].map((c) => E.obras.get(c)) }))
      .filter((x) => x.negs.length || x.obras.length || x.p.papel === "representante")
      .sort((a, b) => b.negs.length - a.negs.length || b.obras.length - a.obras.length || (a.p.nome || "").localeCompare(b.p.nome || ""));
    const grupos = [...E.etapas.map((e) => ["e" + e.id, e.nome, (x) => x.negs.filter((n) => n.etapa_id === e.id && (e.tipo === "aberta" || new Date(n.fechado_em).getTime() >= corte)), "neg", e]),
      ["parado", `Parados (${PARADO_DIAS}+ dias)`, (x) => x.negs.filter((n) => sitNeg(n).parado), "neg"],
      ["semneg", "Obras sem negócio", (x) => x.obras.filter((o) => !negDaObra(o.cno).length), "obra"],
      ["vencida", "Ações vencidas", (x) => x.obras.filter((o) => { const a = acompDe(o.cno, x.p.id) || {}; return a.proxima_acao && a.proxima_acao < hojeISO(); }), "obra"]];
    const cel = (x, [k, rot, teste, tipo, et]) => {
      const lista = teste(x);
      if (!lista.length) return `<td class="n zero">–</td>`;
      const nome = x.p.nome || x.p.email, alerta = ["parado", "vencida", "semneg"].includes(k) ? " alerta-eq" : "";
      if (tipo === "obra") E.eqGrupos.set(x.p.id + "|" + k, { titulo: `${nome}: ${rot.toLowerCase()}`, sub: `${nf.format(lista.length)} obra${lista.length === 1 ? "" : "s"} · toque para abrir`, obras: lista });
      const dado = tipo === "obra" ? `data-eq="${esc(x.p.id + "|" + k)}"` : `data-eq-neg="${esc(x.p.id)}" data-etapa-foco="${et ? et.id : ""}"`;
      return `<td class="n"><button type="button" class="num-eq${alerta}" ${dado}>${nf.format(lista.length)}</button></td>`;
    };
    if (!pessoas.length) return `<section class="cartao-viz"><div class="cab-viz"><h2>Negócios da equipe</h2><p>Nenhuma obra em atendimento ainda.</p></div></section>`;
    return `<section class="cartao-viz">
      <div class="cab-viz"><h2>Negócios da equipe</h2>
        <p>Negócios de cada pessoa, por etapa (Ganho e Perdido contam os fechados nos últimos ${FECHADOS_DIAS} dias). Toque num número ou no nome para abrir os negócios.
        “Parado” = há ${PARADO_DIAS} dias ou mais na mesma etapa.</p></div>
      <div class="tabela-viz"><table class="t-eq">
        <thead><tr><th>Pessoa</th>${grupos.map(([, r]) => `<th class="n">${esc(r)}</th>`).join("")}<th class="n">Em aberto</th></tr></thead>
        <tbody>${pessoas.map((x) => `<tr><th scope="row"><button type="button" class="link-cidade" data-eq-neg="${esc(x.p.id)}" data-etapa-foco="">${esc(x.p.nome || x.p.email)}</button></th>${grupos.map((g) => cel(x, g)).join("")}
          <td class="n">${somaValor(x.negs.filter(negAberto)) ? esc(brlCurto.format(somaValor(x.negs.filter(negAberto)))) : "–"}</td></tr>`).join("")}</tbody>
      </table></div></section>`;
  }
  // ------------------------------------------------------------ pescar obra, cliente da obra e obra de rua (B3)
  const RUA_COLS = "id,cno,nome,destinacao,categoria,area_principal,data_inicio,inicio_estimado,prazo_meses,cep,logradouro,numero,complemento,bairro,municipio,uf,observacao,cno_vinculado,criado_por,criado_em,atualizado_em";
  const TIPOS_OBRA = ["Residencial unifamiliar", "Residencial multifamiliar", "Comercial salas e lojas", "Galpão industrial", "Casa popular", "Conjunto habitacional popular", "Edifício de Garagens"];
  // em que ponto do prazo fica cada fase vista na rua (meio da fase); serve para estimar o início da obra
  const FASES_RUA = [["fundacao", "Início / fundação", 8], ["estrutura", "Estrutura", 30], ["alvenaria", "Alvenaria e instalações", 58], ["acabamento", "Acabamento", 82], ["finalizacao", "Finalização", 100]];
  // prazo típico em meses (igual ao do banco e da carga do CNO)
  function duracaoMeses(d, area, cat) {
    const a = Number(area) || 0;
    let m = d === "Galpão industrial" ? (a < 2000 ? 6 : a < 10000 ? 9 : 12)
      : d === "Comercial salas e lojas" ? (a < 2000 ? 10 : a < 5000 ? 14 : a < 15000 ? 20 : 26)
      : d === "Residencial multifamiliar" ? (a < 2000 ? 14 : a < 5000 ? 20 : a < 15000 ? 28 : 36)
      : d === "Residencial unifamiliar" ? (a < 2000 ? 12 : 18)
      : d === "Conjunto habitacional popular" || d === "Casa popular" ? (a < 5000 ? 14 : a < 20000 ? 20 : 26)
      : d === "Edifício de Garagens" ? (a < 5000 ? 12 : 18) : 12;
    return m * (cat === "Reforma" ? 0.6 : cat === "Acréscimo" ? 0.8 : 1);
  }
  async function carregarLigacoes() {
    try {
      const [a, b] = await Promise.all([paginar(() => E.sb.rpc("clientes_das_obras").order("cno")), paginar(() => E.sb.rpc("clientes_com_dono").order("cnpj_basico"))]);
      E.cliObra = new Map(a.map((x) => [x.cno, x]));
      E.donoBasico = new Map(b.map((x) => [x.cnpj_basico, x.dono_id]));
      E.pescaSemBanco = false;
    } catch (e) {
      console.warn("pescar ainda não instalado:", e.message || e);
      E.cliObra = new Map(); E.donoBasico = new Map(); E.pescaSemBanco = true;
    }
  }
  function obraDeRua(r) {
    const co = E.cliObra.get(r.cno), cli = co && E.clientes.get(co.cliente_id);
    return { cno: r.cno, nome: r.nome, responsavel: co ? co.cliente_nome : "", cnpj: cli ? cli.cnpj : "", qualificacao: "", situacao: "02",
      data_inicio: r.data_inicio, data_registro: String(r.criado_em || "").slice(0, 10), municipio: String(r.municipio || "").toUpperCase(),
      bairro: r.bairro, tipo_logradouro: "", logradouro: r.logradouro, numero: r.numero, complemento: r.complemento, cep: r.cep,
      area_principal: r.area_principal, destinacao: r.destinacao, destinacoes: r.destinacao, categoria: r.categoria, vinculadas: "",
      prazo_meses: r.prazo_meses, primeira_vez_em: r.criado_em, uf: r.uf, rua: true, recorte: true, ruaDados: r };
  }
  async function carregarRua() {
    try {
      const l = await paginar(() => E.sb.from("obras_rua").select(RUA_COLS).is("cno_vinculado", null).order("id"));
      E.ruaSemBanco = false; E.ruaRaw = new Map(l.map((r) => [r.cno, r]));
      return l.map(obraDeRua);
    } catch (e) { E.ruaSemBanco = true; E.ruaRaw = new Map(); return []; }
  }
  // depois de pescar, devolver, cadastrar obra de rua ou juntar: busca de novo quem atende e o cliente de cada obra
  async function recarregarAtendimento() {
    E.enc = await paginar(() => E.sb.from("encaminhamentos").select("cno,vendedor_id,encaminhado_em,encaminhado_por").order("cno"));
    await carregarClientes(); await carregarLigacoes(); await carregarNegocios();
    [...E.obras.keys()].filter((k) => k.startsWith("R")).forEach((k) => E.obras.delete(k));
    (await carregarRua()).forEach((o) => { calcular(o); o.nova = false; E.obras.set(o.cno, o); });
    const faltam = [...new Set(E.enc.map((e) => e.cno))].filter((c) => !c.startsWith("R") && !E.obras.has(c));
    for (let i = 0; i < faltam.length; i += 150) {
      const { data, error } = await E.sb.from("obras").select(COLS).in("cno", faltam.slice(i, i + 150));
      if (!error) data.forEach((o) => E.obras.set(o.cno, calcular(o)));
    }
    renderAbas();
    if (E.vista === "todas" || E.vista === "minhas") renderVista();
    if (E.vista === "clientes" && $("grade")) aplicarClientes();
  }
  // outra pessoa é responsável por um cliente desta obra? (então a obra fica com ela; o diretor pode encaminhar)
  function donoDeClienteDaObra(cno) {
    const co = E.cliObra.get(cno);
    if (co && co.dono_id !== E.eu.id) return co.dono_id;
    for (const l of E.links.get(cno) || []) { const d = E.donoBasico.get(l.cnpj_basico); if (d && d !== E.eu.id) return d; }
    return null;
  }
  const rotCodigo = (o) => (o.rua ? "Obra de rua" : "CNO " + fmtCno(o.cno));
  // o que aparece na coluna de atendimento (lista, fichas)
  function celulaAtendimento(o) {
    const encs = encDe(o.cno);
    if (encs.length) return encs.map((e) => {
      const meu = e.vendedor_id === E.eu.id;
      return `<span class="quem">${meu && !ehAdmin() ? "Você" : esc(nomeDe(e.vendedor_id))}</span>`;
    }).join("");
    if (ehAdmin()) {
      const opcoes = E.perfis.filter((p) => p.ativo && podeVerUF(p, o.uf));
      return `<select data-encaminhar="${esc(o.cno)}" aria-label="Encaminhar obra"><option value="">Encaminhar…</option>${opcoes.map((p) => `<option value="${esc(p.id)}">${esc(p.nome || p.email)}</option>`).join("")}</select>`;
    }
    if (E.pescaSemBanco) return `<span class="fraco">—</span>`;
    const d = donoDeClienteDaObra(o.cno);
    if (d) return `<span class="fraco">cliente de ${esc(nomeDe(d))}</span>`;
    return `<button class="btn pescar" type="button" data-pescar="${esc(o.cno)}">Pescar</button>`;
  }
  function blocoPesca(o) {
    if (E.pescaSemBanco) return "";
    const e = encDe(o.cno)[0];
    if (e) return e.vendedor_id === E.eu.id && e.encaminhado_por === E.eu.id
      ? `<div class="linha"><button class="btn discreto" type="button" data-devolver="${esc(o.cno)}">Devolver ao radar</button></div>` : "";
    const d = donoDeClienteDaObra(o.cno);
    if (d) return `<p class="aviso info" style="margin:0">Esta obra é de um cliente de <b>${esc(nomeDe(d))}</b>. Para atendê-la, fale com o diretor.</p>`;
    return `<div class="linha"><button class="btn primario" type="button" data-pescar="${esc(o.cno)}">Pescar obra</button>
      <span class="fraco">A obra fica com você: ninguém mais da empresa a pesca.</span></div>`;
  }
  function blocoClienteObra(o) {
    if (E.pescaSemBanco) return "";
    const co = E.cliObra.get(o.cno), cli = co && E.clientes.get(co.cliente_id), pode = ehAdmin() || minha(o.cno);
    return `<section><h4>Cliente da obra</h4>
      ${co ? `<div class="cli-obra"><span><b>${esc(co.cliente_nome)}</b>${co.dono_id !== E.eu.id ? ` <span class="fraco">· responsável: ${esc(nomeDe(co.dono_id))}</span>` : ""}</span>
        ${cli ? `<button class="btn discreto" type="button" data-abrir-cliente="${cli.id}">Abrir cliente</button>` : ""}</div>`
        : `<p class="fraco" style="margin:0">Sem cliente definido.</p>`}
      ${pode ? `<div class="linha"><button class="btn" type="button" data-cliente-obra="${esc(o.cno)}">${co ? "Trocar cliente" : "Definir cliente"}</button></div>` : ""}</section>`;
  }
  // obras do CNO que podem ser esta obra de rua: mesma construtora (cliente), mesmo município, ninguém mais atendendo
  function candidatosCno(o) {
    const co = E.cliObra.get(o.cno), cli = co && E.clientes.get(co.cliente_id);
    if (!cli) return [];
    const b = cli.cnpj.slice(0, 8), mun = sem(o.municipio);
    return [...E.obras.values()].filter((x) => !x.rua && sem(x.municipio) === mun && (E.links.get(x.cno) || []).some((l) => l.cnpj_basico === b)
      && encDe(x.cno).every((e) => e.vendedor_id === E.eu.id)).sort((a, z) => String(z.data_registro).localeCompare(String(a.data_registro))).slice(0, 6);
  }
  function blocoRua(o) {
    const r = o.ruaDados, pode = ehAdmin() || minha(o.cno), apaga = ehAdmin() || (r.criado_por === E.eu.id && minha(o.cno));
    const cand = pode ? candidatosCno(o) : [];
    return `<section><h4>Obra de rua</h4>
      <p class="fraco" style="margin:0">Cadastrada${r.criado_por ? ` por ${esc(nomeDe(r.criado_por))}` : ""} em ${new Date(r.criado_em).toLocaleDateString("pt-BR")}.${r.inicio_estimado ? " O início foi estimado pela fase vista na obra." : ""} Ainda não está no CNO.</p>
      ${r.observacao ? `<p style="margin:0;white-space:pre-wrap">${esc(r.observacao)}</p>` : ""}
      ${pode || apaga ? `<div class="linha">${pode ? `<button class="btn" type="button" data-editar-rua="${esc(o.cno)}">Editar obra</button>` : ""}${apaga ? `<button class="btn perigo" type="button" data-apagar-rua="${esc(o.cno)}">Apagar</button>` : ""}</div>` : ""}
      ${pode ? (cand.length ? `<div class="juntar"><b>Esta obra apareceu no CNO?</b><span class="fraco">Obras do CNO deste cliente em ${esc(titulo(o.municipio))}. Ao juntar, o atendimento, as etapas e as anotações passam para a obra do CNO.</span>
          ${cand.map((x) => `<div class="cand"><span><b>${esc(x.tNome)}</b><small>${x.area ? nf.format(Math.round(x.area)) + " m² · " : ""}${esc(x.destinacao || "")} · cadastro ${dataBR(x.data_registro)}</small></span>
            <button class="btn" type="button" data-juntar="${esc(o.cno)}" data-com="${esc(x.cno)}">É esta</button></div>`).join("")}</div>`
        : `<p class="fraco" style="margin:0;font-size:13px">Quando esta obra aparecer no CNO, ela vai ser sugerida aqui para juntar.</p>`) : ""}
    </section>`;
  }
  const msgBanco = (e, padrao) => (e && e.code === "P0001" && e.message) || (e && (e.code === "42501" || /permission/i.test(e.message || "")) ? "Você não tem permissão para isso." : padrao || "Não foi possível salvar. Tente de novo.");
  // ---- escolher o cliente (para pescar ou para trocar o cliente da obra)
  let pescarCtx = null, cliDepois = null;
  function empresasParaCliente(o) {
    const porRaiz = new Map();
    (E.links.get(o.cno) || []).forEach((l) => { const x = porRaiz.get(l.cnpj_basico) || { basico: l.cnpj_basico, cnpj: "", papeis: new Set(), resp: false }; x.papeis.add(papelDe(l)); if (cnpjValido(limparCnpj(l.cnpj))) x.cnpj = x.cnpj || limparCnpj(l.cnpj); if (l.papel === "responsavel") x.resp = true; porRaiz.set(l.cnpj_basico, x); });
    return [...porRaiz.values()].sort((a, b) => b.resp - a.resp).map((x) => {
      const c = E.construtoras.get(x.basico), e = E.empresas.get(x.basico) || {};
      const bruto = c ? c.nome : e.nome ? titulo(e.nome) : "", nome = bruto && !/^CNPJ /i.test(bruto) ? bruto : "";
      const cli = (E.cliPorBasico.get(x.basico) || []).find((k) => ehAdmin() || k.dono_id === E.eu.id);
      const dono = !cli && E.donoBasico.get(x.basico);
      return { ...x, nome, cli, dono: dono && dono !== E.eu.id ? dono : null, cnpj: x.cnpj || cnpjDaConstrutora(x.basico) };
    });
  }
  function abrirPescar(cno, modo, marcar) {
    const o = E.obras.get(cno); if (!o) return;
    pescarCtx = { cno, modo };
    const meus = [...E.clientes.values()].filter((c) => ehAdmin() || c.dono_id === E.eu.id).sort((a, b) => a.nomeVer.localeCompare(b.nomeVer, "pt-BR"));
    const emps = o.rua ? [] : empresasParaCliente(o), atual = E.cliObra.get(cno);
    const escolhido = Number(marcar) || (atual && meus.some((c) => c.id === atual.cliente_id) ? atual.cliente_id : ((emps.find((x) => x.cli) || {}).cli || {}).id) || 0;
    const naLista = new Set(emps.filter((x) => x.cli).map((x) => x.cli.id));
    $("pescar-titulo").textContent = modo === "pescar" ? "Pescar obra" : "Cliente da obra";
    $("pescar-corpo").innerHTML = `
      <p style="margin:0"><b>${esc(o.tNome)}</b> <span class="fraco">· ${esc(o.tMun || titulo(o.municipio))}</span></p>
      ${modo === "pescar" ? `<p class="fraco" style="margin:0">Escolha o cliente desta obra. A obra fica com você, e ninguém mais da empresa pode pescá-la.</p>` : ""}
      ${emps.length ? `<fieldset class="campo sem-borda"><legend class="rotulo">Empresas desta obra no CNO</legend><div class="opcoes-cli">
        ${emps.map((x) => x.cli
          ? `<label class="opcao-cli"><input type="radio" name="pescar-cli" value="${x.cli.id}" ${x.cli.id === escolhido ? "checked" : ""}><span><b>${esc(x.cli.nomeVer)}</b><small>${esc([...x.papeis].join(" · "))} · já é cliente${ehAdmin() && x.cli.dono_id !== E.eu.id ? ` de ${esc(nomeDe(x.cli.dono_id))}` : ""}</small></span></label>`
          : x.dono ? `<div class="opcao-cli off"><span><b>${esc(x.nome || fmtCnpj(x.cnpj))}</b><small>${esc([...x.papeis].join(" · "))} · cliente de ${esc(nomeDe(x.dono))}</small></span></div>`
          : `<div class="opcao-cli"><span><b>${esc(x.nome || fmtCnpj(x.cnpj))}</b><small>${esc([...x.papeis].join(" · "))}${x.cnpj ? " · " + esc(fmtCnpj(x.cnpj)) : ""} · ainda não é cliente</small></span>
              ${x.cnpj ? `<button class="btn" type="button" data-pescar-cadastrar="${esc(x.cnpj)}" data-nome="${esc(x.nome)}">Cadastrar como cliente</button>` : ""}</div>`).join("")}
      </div></fieldset>` : ""}
      <div class="campo"><label for="pescar-outro">${emps.length ? "Ou outro cliente seu" : "Cliente"}</label><select id="pescar-outro"><option value="">—</option>
        ${meus.filter((c) => !naLista.has(c.id)).map((c) => `<option value="${c.id}" ${c.id === escolhido ? "selected" : ""}>${esc(c.nomeVer)} · ${esc(fmtCnpj(c.cnpj))}</option>`).join("")}</select></div>
      <button class="btn discreto add-contato" type="button" data-pescar-novo>+ Cadastrar outro cliente</button>
      <div class="aviso erro" id="pescar-erro" hidden></div>
      <div class="acoes-marca"><button class="btn primario" type="button" id="pescar-ok">${modo === "pescar" ? "Pescar obra" : "Salvar cliente da obra"}</button></div>`;
    const d = $("dlg-pescar"); if (!d.open) d.showModal();
  }
  async function confirmarPescar() {
    const { cno, modo } = pescarCtx || {}, r = document.querySelector('input[name="pescar-cli"]:checked');
    const id = Number((r && r.value) || $("pescar-outro").value);
    const erro = (t) => { $("pescar-erro").textContent = t; $("pescar-erro").hidden = false; };
    if (!id) return erro("Escolha o cliente desta obra.");
    const btn = $("pescar-ok"); btn.disabled = true;
    const { error } = await E.sb.rpc(modo === "pescar" ? "pescar_obra" : "definir_cliente_obra", { p_cno: cno, p_cliente_id: id });
    btn.disabled = false;
    if (error) { if (error.code !== "P0001") console.error(error); return erro(msgBanco(error)); }
    $("dlg-pescar").close();
    await recarregarAtendimento();
    toast(modo === "pescar" ? "Obra pescada. Ela está em Minhas obras." : "Cliente da obra salvo.");
    if (modo === "pescar" || ($("detalhe").open && $("detalhe").dataset.cno === cno)) abrirDetalhe(cno);
  }
  async function devolverObra(cno) {
    if (!confirm("Devolver esta obra ao radar? Ela fica livre para outra pessoa da empresa pescar.")) return;
    const { data, error } = await E.sb.from("encaminhamentos").delete().eq("cno", cno).eq("vendedor_id", E.eu.id).select("cno");
    if (error && error.code === "P0001") return toast(error.message);
    if (error || !data || !data.length) { if (error) console.error(error); return toast("Não foi possível devolver. Só a obra que você pescou pode ser devolvida; as encaminhadas, o diretor tira."); }
    await recarregarAtendimento();
    toast("Obra devolvida ao radar.");
    abrirDetalhe(cno);
  }
  // ---- obra de rua: cadastro e edição
  let ruaEditando = null;
  function abrirRua(cno) {
    const r = cno ? E.ruaRaw.get(cno) : null, co = r && E.cliObra.get(r.cno);
    ruaEditando = r;
    $("rua-titulo").textContent = r ? "Editar obra de rua" : "Cadastrar obra de rua";
    preencherClientesRua(co ? co.cliente_id : 0);
    $("rua-nome").value = r ? r.nome : "";
    $("rua-dest").innerHTML = `<option value="">Não sei</option>${TIPOS_OBRA.map((t) => `<option value="${esc(t)}" ${r && r.destinacao === t ? "selected" : ""}>${esc(t)}</option>`).join("")}`;
    $("rua-cat").value = r ? r.categoria : "Obra Nova";
    $("rua-area").value = r && r.area_principal ? String(Number(r.area_principal)).replace(".", ",") : "";
    $("rua-fase").innerHTML = `<option value="">Escolha…</option>${FASES_RUA.map(([k, n]) => `<option value="${k}">${esc(n)}</option>`).join("")}<option value="data">Sei a data de início</option>`;
    $("rua-fase").value = r ? (r.data_inicio ? "data" : "") : "";
    $("rua-inicio").value = r && r.data_inicio ? r.data_inicio : ""; $("rua-inicio-campo").hidden = !(r && r.data_inicio);
    $("rua-cep").value = r && r.cep ? r.cep.slice(0, 5) + "-" + r.cep.slice(5) : "";
    ["logradouro", "numero", "bairro"].forEach((k) => ($("rua-" + k).value = (r && r[k]) || ""));
    $("rua-municipio").value = r ? titulo(r.municipio) : "";
    $("rua-uf").innerHTML = E.ufs.map((u) => `<option value="${u}">${u}</option>`).join(""); $("rua-uf").value = r ? r.uf : umEstado() || E.ufs[0] || "";
    $("rua-obs").value = r && r.observacao ? r.observacao : "";
    $("rua-erro").hidden = true; ultimoCepRua = "";
    avisoRepetida();
    $("dlg-rua").showModal(); $("dlg-rua").scrollTop = 0;
  }
  function preencherClientesRua(marcar) {
    const meus = [...E.clientes.values()].filter((c) => ehAdmin() || c.dono_id === E.eu.id).sort((a, b) => a.nomeVer.localeCompare(b.nomeVer, "pt-BR"));
    const atual = Number(marcar || $("rua-cliente").value) || 0;
    $("rua-cliente").innerHTML = `<option value="">Escolha o cliente…</option>${meus.map((c) => `<option value="${c.id}" ${c.id === atual ? "selected" : ""}>${esc(c.nomeVer)} · ${esc(fmtCnpj(c.cnpj))}</option>`).join("")}`;
  }
  // a construtora já tem obra no CNO neste município? então talvez seja melhor pescar a obra do CNO
  function avisoRepetida() {
    const cli = E.clientes.get(Number($("rua-cliente").value)), mun = sem($("rua-municipio").value.trim()), box = $("rua-dup");
    const lst = cli && mun ? [...E.obras.values()].filter((x) => !x.rua && sem(x.municipio) === mun && (E.links.get(x.cno) || []).some((l) => l.cnpj_basico === cli.cnpj.slice(0, 8))).slice(0, 5) : [];
    box.hidden = !lst.length || !!ruaEditando;
    box.innerHTML = lst.length ? `<b>Esta construtora já tem ${lst.length === 5 ? "5 ou mais obras" : lst.length === 1 ? "1 obra" : lst.length + " obras"} no CNO em ${esc(titulo($("rua-municipio").value.trim().toUpperCase()))}.</b>
      <span>Se for uma delas, abra e pesque a obra do CNO em vez de cadastrar:</span>
      ${lst.map((x) => `<button type="button" class="link" data-abrir-do-rua="${esc(x.cno)}">${esc(x.tNome)}${x.area ? " · " + nf.format(Math.round(x.area)) + " m²" : ""}</button>`).join("")}` : "";
  }
  let ultimoCepRua = "";
  async function buscarCepRua() {
    const cep = soDigitos($("rua-cep").value);
    if (cep.length !== 8 || cep === ultimoCepRua) return;
    ultimoCepRua = cep;
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
      const d = await (await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: ctl.signal })).json(); clearTimeout(t);
      if (!d || d.erro) return;
      const pode = (id, v) => { if (v && !$(id).value.trim()) $(id).value = v; };
      pode("rua-logradouro", d.logradouro); pode("rua-bairro", d.bairro); pode("rua-municipio", d.localidade);
      if (d.uf && E.ufs.includes(d.uf)) $("rua-uf").value = d.uf;
      avisoRepetida();
    } catch (e) { /* preenche à mão */ }
  }
  function lerRua() {
    const v = (id) => $(id).value.trim().replace(/\s+/g, " ");
    const area = Number(v("rua-area").replace(/\./g, "").replace(",", ".")) || null;
    const dest = $("rua-dest").value || null, cat = $("rua-cat").value, fase = $("rua-fase").value;
    let inicio = null, estimado = false;
    if (fase === "data") inicio = $("rua-inicio").value || null;
    else if (fase) {
      const pct = FASES_RUA.find((f) => f[0] === fase)[2], meses = (pct * duracaoMeses(dest, area, cat)) / 100;
      inicio = new Date(HOJE.getTime() - meses * 30.44 * 86400000).toISOString().slice(0, 10); estimado = true;
    }
    return { cliente_id: Number($("rua-cliente").value) || null, nome: v("rua-nome"), destinacao: dest, categoria: cat, area_principal: area,
      data_inicio: inicio, inicio_estimado: estimado, cep: soDigitos($("rua-cep").value) || null, logradouro: v("rua-logradouro") || null,
      numero: v("rua-numero") || null, bairro: v("rua-bairro") || null, municipio: v("rua-municipio"), uf: $("rua-uf").value,
      observacao: $("rua-obs").value.trim() || null, _fase: fase };
  }
  function problemaRua(p) {
    if (!p.cliente_id) return "Escolha o cliente (a construtora) desta obra.";
    if (p.nome.length < 2) return "Escreva o nome da obra.";
    if (p.municipio.length < 2) return "Escreva o município.";
    if (!p.uf) return "Escolha o estado.";
    if (!p._fase) return "Diga em que fase a obra está hoje (ou a data de início).";
    if (p._fase === "data" && !p.data_inicio) return "Escolha a data de início.";
    if (p.area_principal != null && (p.area_principal <= 0 || p.area_principal >= 10000000)) return "Confira a área.";
    if (p.cep && p.cep.length !== 8) return "O CEP tem 8 números.";
    return "";
  }
  async function salvarRua() {
    const p = lerRua(), prob = problemaRua(p);
    const erro = (t) => { $("rua-erro").textContent = t; $("rua-erro").hidden = false; $("rua-erro").scrollIntoView({ block: "nearest" }); };
    if (prob) return erro(prob);
    delete p._fase;
    const btn = $("rua-salvar"); btn.disabled = true;
    const { data, error } = await E.sb.rpc("salvar_obra_rua", { p_id: ruaEditando ? ruaEditando.id : null, p });
    btn.disabled = false;
    if (error) { if (error.code !== "P0001") console.error(error); return erro(msgBanco(error, "Não foi possível salvar a obra. Tente de novo.")); }
    const cno = typeof data === "string" ? data : Array.isArray(data) ? (data[0] && (data[0].salvar_obra_rua || data[0])) : data;
    $("dlg-rua").close();
    await recarregarAtendimento();
    toast(ruaEditando ? "Obra atualizada." : "Obra de rua cadastrada. Ela está em Minhas obras.");
    if (cno && E.obras.has(cno)) abrirDetalhe(cno);
  }
  async function apagarRua(cno) {
    const o = E.obras.get(cno); if (!o) return;
    if (!confirm(`Apagar a obra de rua "${o.tNome}"? As etapas e anotações dela também são apagadas.`)) return;
    const { data, error } = await E.sb.from("obras_rua").delete().eq("cno", cno).select("id");
    if (error || !data || !data.length) { if (error) console.error(error); return toast("Não foi possível apagar esta obra."); }
    $("detalhe").close();
    await recarregarAtendimento();
    toast("Obra de rua apagada.");
  }
  async function juntarRua(rua, cno) {
    const a = E.obras.get(rua), b = E.obras.get(cno); if (!a || !b) return;
    if (!confirm(`Juntar "${a.tNome}" com a obra do CNO "${b.tNome}"? O atendimento, as etapas, as anotações e o cliente passam para a obra do CNO.`)) return;
    const { error } = await E.sb.rpc("juntar_obra_rua", { p_rua: rua, p_cno: cno });
    if (error) { if (error.code !== "P0001") console.error(error); return toast(msgBanco(error, "Não foi possível juntar.")); }
    await recarregarAtendimento();
    toast("Pronto: a obra agora é a do CNO.");
    abrirDetalhe(cno);
  }

  // ------------------------------------------------------------ clientes (B2)
  const TIPOS_CLIENTE = [["construtora", "Construtora"], ["clinica", "Clínica"], ["cliente_final", "Cliente final"], ["outro", "Outros"]];
  const nomeTipo = (t) => (TIPOS_CLIENTE.find((x) => x[0] === t) || [t, t])[1];
  const CLIENTE_COLS = "id,cnpj,razao_social,nome_fantasia,tipo,email,telefone,cep,logradouro,numero,complemento,bairro,municipio,uf,dono_id,criado_por,criado_em,atualizado_em";
  const CONTATO_COLS = "id,cliente_id,nome,cargo,telefone,email";
  async function carregarClientes() {
    try {
      const [cli, con] = await Promise.all([
        paginar(() => E.sb.from("clientes").select(CLIENTE_COLS).order("id")),
        paginar(() => E.sb.from("cliente_contatos").select(CONTATO_COLS).order("id"))]);
      E.clientes = new Map(cli.map((c) => [c.id, { ...c, contatos: [] }]));
      con.forEach((k) => { const c = E.clientes.get(k.cliente_id); if (c) c.contatos.push(k); });
      E.clientesSemBanco = false;
    } catch (e) {
      // cadastro de clientes ainda não instalado no banco (logo depois de publicar)
      console.warn("clientes:", e.message || e);
      E.clientes = new Map(); E.clientesSemBanco = true;
    }
    indexarClientes();
  }
  function indexarClientes() {
    E.cliPorBasico = new Map(); E.cliPorCnpj = new Map();
    E.clientes.forEach((c) => {
      const b = c.cnpj.slice(0, 8);
      if (!E.cliPorBasico.has(b)) E.cliPorBasico.set(b, []);
      E.cliPorBasico.get(b).push(c); E.cliPorCnpj.set(c.cnpj, c);
      c.nomeVer = c.nome_fantasia || titulo(c.razao_social);
      c.busca = sem([c.razao_social, c.nome_fantasia, c.cnpj, fmtCnpj(c.cnpj), c.municipio, c.bairro, c.email, c.telefone,
        ...c.contatos.flatMap((k) => [k.nome, k.cargo, k.email, k.telefone])].join(" "));
    });
  }
  function obrasDoCliente(c) {
    const k = E.construtoras.get(c.cnpj.slice(0, 8)), m = new Map((k ? k.lista : []).map((o) => [o.cno, o]));
    E.cliObra.forEach((x, cno) => { if (x.cliente_id === c.id && E.obras.has(cno)) m.set(cno, E.obras.get(cno)); });
    return [...m.values()];
  }
  const soDigitos = (s) => String(s || "").replace(/\D/g, "");
  const linkWhats = (tel) => { let d = soDigitos(tel); if (d.length < 10) return ""; if (d.length <= 11) d = "55" + d; return `https://wa.me/${d}`; };
  function enderecoCliente(c) {
    const l1 = [c.logradouro, c.numero].filter(Boolean).join(", ") + (c.complemento ? ` - ${c.complemento}` : "");
    const cid = [c.municipio, c.uf].filter(Boolean).join("/");
    return [l1, c.bairro, cid, c.cep ? "CEP " + c.cep.slice(0, 5) + "-" + c.cep.slice(5) : ""].filter(Boolean).join(" · ");
  }
  function filtrosClientes() { return (E.filtros.clientes = E.filtros.clientes || { busca: "", tipo: "", dono: "", ordem: "nome" }); }
  function listaClientes() {
    const f = filtrosClientes(), q = sem(f.busca).trim();
    const l = [...E.clientes.values()].filter((c) => (!f.tipo || c.tipo === f.tipo) && (!f.dono || c.dono_id === f.dono) && (!q || q.split(/\s+/).every((p) => c.busca.includes(p))));
    return l.sort(f.ordem === "recentes" ? (a, b) => String(b.criado_em).localeCompare(String(a.criado_em)) : (a, b) => a.nomeVer.localeCompare(b.nomeVer, "pt-BR"));
  }
  function renderClientes() {
    const f = filtrosClientes(), adm = ehAdmin(), todos = [...E.clientes.values()];
    const conta = (fn) => todos.reduce((m, c) => { const k = fn(c); m[k] = (m[k] || 0) + 1; return m; }, {});
    const porTipo = conta((c) => c.tipo), porDono = conta((c) => c.dono_id);
    $("conteudo").innerHTML = `
      ${E.clientesSemBanco ? `<div class="aviso erro">O cadastro de clientes está sendo instalado. Recarregue a página em alguns minutos.</div>` : ""}
      <section class="painel" aria-label="Filtros dos clientes">
        <div class="linha">
          <div class="campo largo"><label for="c-busca">Buscar</label><input id="c-busca" type="search" placeholder="Nome, CNPJ, cidade, contato…" value="${esc(f.busca)}" autocomplete="off"></div>
          <div class="campo"><label for="c-tipo">Tipo</label><select id="c-tipo"><option value="">Todos</option>${TIPOS_CLIENTE.map(([v, n]) => `<option value="${v}" ${f.tipo === v ? "selected" : ""}>${n} (${porTipo[v] || 0})</option>`).join("")}</select></div>
          ${adm ? `<div class="campo"><label for="c-dono">Responsável</label><select id="c-dono"><option value="">Todos</option>${E.perfis.filter((p) => porDono[p.id] || p.ativo).map((p) => `<option value="${esc(p.id)}" ${f.dono === p.id ? "selected" : ""}>${esc(p.nome || p.email)} (${porDono[p.id] || 0})</option>`).join("")}</select></div>` : ""}
          <div class="campo"><label for="c-ordem">Ordenar por</label><select id="c-ordem"><option value="nome" ${f.ordem === "nome" ? "selected" : ""}>Nome</option><option value="recentes" ${f.ordem === "recentes" ? "selected" : ""}>Cadastro mais recente</option></select></div>
        </div>
      </section>
      <div class="titulo-acao"><p class="resumo" id="c-qtd"></p>
        <button class="btn primario" type="button" data-add-cliente ${E.clientesSemBanco ? "disabled" : ""}>Adicionar cliente</button></div>
      <div id="grade"></div>
      <div class="explica">
        <b>Como funciona</b>
        <p>Cliente é sempre uma empresa com <b>CNPJ</b>; CPF não é aceito. Cada CNPJ só pode ser cliente uma vez na empresa.</p>
        <p>Quem cadastra o cliente fica como <b>responsável</b> por ele. ${adm ? "Como diretor, você vê todos os clientes da empresa e pode passar um cliente para outra pessoa da equipe." : "Você vê só os seus clientes. Para passar um cliente para outra pessoa, fale com o diretor."}</p>
      </div>`;
    aplicarClientes();
  }
  function aplicarClientes() {
    const l = listaClientes(), adm = ehAdmin(), tot = E.clientes.size;
    $("c-qtd").innerHTML = `<b class="num">${nf.format(l.length)}</b> ${l.length === 1 ? "cliente" : "clientes"}${l.length !== tot ? ` de ${nf.format(tot)}` : ""}`;
    if (!tot) { $("grade").innerHTML = `<div class="painel vazio-marcas">Nenhum cliente ainda. Toque em <b>Adicionar cliente</b> para começar, ou abra uma construtora e toque em <b>Cadastrar como cliente</b>.</div>`; return; }
    if (!l.length) { $("grade").innerHTML = `<div class="painel vazio-marcas">Nenhum cliente com esses filtros.</div>`; return; }
    $("grade").innerHTML = `<div class="tabela"><table class="t-clientes">
      <thead><tr><th>Cliente</th><th>Tipo</th><th>Cidade</th><th>Contato</th><th class="n" title="Obras desta empresa no radar">Obras</th>${adm ? "<th>Responsável</th>" : ""}</tr></thead>
      <tbody>${l.map((c) => {
        const k = c.contatos[0], n = obrasDoCliente(c).length;
        return `<tr class="linha-cli" data-cliente="${c.id}" tabindex="0" role="button" aria-label="Abrir ${esc(c.nomeVer)}">
          <th scope="row"><span class="cli-nome">${esc(c.nomeVer)}</span><small>${c.nome_fantasia ? esc(titulo(c.razao_social)) + " · " : ""}<span class="mono">${esc(fmtCnpj(c.cnpj))}</span></small></th>
          <td data-rot="Tipo"><span class="tag-tipo">${esc(nomeTipo(c.tipo))}</span></td>
          <td data-rot="Cidade">${c.municipio ? esc(titulo(c.municipio)) + (c.uf ? " · " + esc(c.uf) : "") : `<span class="fraco">—</span>`}</td>
          <td data-rot="Contato">${k ? `${esc(k.nome)}${k.cargo ? ` <span class="fraco">· ${esc(k.cargo)}</span>` : ""}${c.contatos.length > 1 ? ` <span class="fraco">+${c.contatos.length - 1}</span>` : ""}${k.telefone ? `<small>${esc(k.telefone)}</small>` : ""}` : `<span class="fraco">sem contato</span>`}</td>
          <td class="n" data-rot="Obras no radar">${n ? nf.format(n) : `<span class="fraco">—</span>`}</td>
          ${adm ? `<td data-rot="Responsável">${esc(nomeDe(c.dono_id))}</td>` : ""}
        </tr>`;
      }).join("")}</tbody></table></div>`;
  }
  function abrirCliente(id) {
    const c = E.clientes.get(Number(id));
    if (!c) return;
    const adm = ehAdmin(), obras = [...obrasDoCliente(c)].sort(prioridade), end = enderecoCliente(c);
    const emp = E.empresas.get(c.cnpj.slice(0, 8));
    const pessoasAtivas = E.perfis.filter((p) => p.ativo);
    const dlg = $("detalhe");
    dlg.innerHTML = `
      <div class="cab-dialog"><h3>${esc(c.nomeVer)}</h3><button class="btn discreto" type="button" data-fechar aria-label="Fechar">${ico("fechar")}</button></div>
      <div class="conteudo cli-painel">
        <div class="resp">${c.nome_fantasia ? `<span class="nome">${esc(titulo(c.razao_social))}</span>` : ""}<span class="cnpj"><span class="mono">${esc(fmtCnpj(c.cnpj))}</span><button type="button" class="copiar" data-copiar="${esc(fmtCnpj(c.cnpj))}">Copiar CNPJ</button>${linkCnpja(c.cnpj)}</span></div>
        <div class="tipos"><span class="tag-tipo">${esc(nomeTipo(c.tipo))}</span><span class="fraco">Responsável: <b>${esc(nomeDe(c.dono_id))}</b></span></div>
        <div class="acoes-cli"><button class="btn" type="button" data-editar-cliente="${c.id}">Editar</button>
          ${adm ? `<button class="btn perigo" type="button" data-excluir-cliente="${c.id}">Excluir</button>` : ""}</div>
        <section><h4>Empresa</h4>
          <ul class="dados-cli">
            ${c.telefone ? `<li><a href="tel:${esc(soDigitos(c.telefone))}">${esc(c.telefone)}</a>${linkWhats(c.telefone) ? ` · <a href="${linkWhats(c.telefone)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}</li>` : ""}
            ${c.email ? `<li><a href="mailto:${esc(c.email)}">${esc(c.email)}</a></li>` : ""}
            ${end ? `<li>${esc(end)} · <a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(end)}" target="_blank" rel="noopener">Abrir no mapa</a></li>` : ""}
            ${!c.telefone && !c.email && !end ? `<li class="fraco">Sem telefone, e-mail ou endereço. Toque em Editar para completar.</li>` : ""}
          </ul></section>
        <section><h4>Contatos (${c.contatos.length})</h4>
          ${c.contatos.length ? `<ul class="contatos-cli">${c.contatos.map((k) => `<li><span><b>${esc(k.nome)}</b>${k.cargo ? ` <span class="fraco">· ${esc(k.cargo)}</span>` : ""}</span>
            <span class="meios">${k.telefone ? `<a href="tel:${esc(soDigitos(k.telefone))}">${esc(k.telefone)}</a>${linkWhats(k.telefone) ? `<a href="${linkWhats(k.telefone)}" target="_blank" rel="noopener">WhatsApp</a>` : ""}` : ""}${k.email ? `<a href="mailto:${esc(k.email)}">${esc(k.email)}</a>` : ""}</span></li>`).join("")}</ul>`
            : `<p class="fraco" style="margin:0">Nenhum contato. Toque em Editar para incluir.</p>`}</section>
        ${adm ? `<section><h4>Responsável</h4><div class="linha transferir">
          <div class="campo"><label for="cli-dono">Passar para</label><select id="cli-dono">${pessoasAtivas.map((p) => `<option value="${esc(p.id)}" ${p.id === c.dono_id ? "selected" : ""}>${esc(p.nome || p.email)}${p.id === c.dono_id ? " (atual)" : ""}</option>`).join("")}</select></div>
          <button class="btn" type="button" data-transferir-cliente="${c.id}">Transferir</button></div></section>` : ""}
        <section><h4>Obras desta empresa no radar (${obras.length})</h4>
          ${obras.length ? `<div class="obras-mini">${obras.map(linhaMini).join("")}</div>`
            : `<p class="fraco" style="margin:0">${emp && emp.obras_total ? `Nenhuma obra no radar agora. No CNO há ${nf.format(emp.obras_total)} obras desta empresa ${noEstado(true)}.` : "Nenhuma obra desta empresa no radar agora."}</p>`}</section>
        <p class="fraco" style="margin:0;font-size:13px">Cadastrado${c.criado_por ? ` por ${esc(nomeDe(c.criado_por))}` : ""} em ${new Date(c.criado_em).toLocaleDateString("pt-BR")}.</p>
      </div>`;
    dlg.dataset.cno = ""; dlg.dataset.voltar = ""; dlg.dataset.lista = ""; dlg.dataset.basico = ""; dlg.dataset.cliente = String(c.id);
    abrirPainel(dlg);
    marcarSelecionada(String(c.id), "cliente");
  }
  // ---- cadastro e edição
  let cliEditando = null, cliChecado = { cnpj: "", dono: null };
  const UF_OPCOES = () => Object.keys(ESTADOS).sort().map((u) => `<option value="${u}">${u}</option>`).join("");
  function linhaContato(k) {
    k = k || {};
    return `<div class="contato-linha" data-contato-id="${k.id || ""}">
      <div class="campo"><label>Nome</label><input type="text" class="k-nome" maxlength="120" value="${esc(k.nome || "")}" autocomplete="off"></div>
      <div class="campo"><label>Cargo</label><input type="text" class="k-cargo" maxlength="80" value="${esc(k.cargo || "")}" placeholder="Ex.: engenheiro, compras" autocomplete="off"></div>
      <div class="campo"><label>Telefone</label><input type="tel" class="k-telefone" maxlength="30" value="${esc(k.telefone || "")}" autocomplete="off"></div>
      <div class="campo"><label>E-mail</label><input type="email" class="k-email" maxlength="254" value="${esc(k.email || "")}" autocomplete="off"></div>
      <button type="button" class="btn discreto k-remover" data-remover-contato aria-label="Tirar este contato">${ico("fechar")}</button></div>`;
  }
  function abrirFormCliente(id, pre) {
    const c = id ? E.clientes.get(Number(id)) : null;
    cliEditando = c; cliChecado = { cnpj: "", dono: null };
    const v = c || { cnpj: "", razao_social: "", nome_fantasia: "", tipo: "construtora", email: "", telefone: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", uf: umEstado() || "", ...(pre || {}) };
    $("cli-titulo").textContent = c ? `Editar ${c.nomeVer}` : "Adicionar cliente";
    $("cli-cnpj").value = v.cnpj ? fmtCnpj(v.cnpj) : "";
    $("cli-razao").value = v.razao_social || ""; $("cli-fantasia").value = v.nome_fantasia || "";
    $("cli-tipo").innerHTML = TIPOS_CLIENTE.map(([t, n]) => `<option value="${t}" ${v.tipo === t ? "selected" : ""}>${n}</option>`).join("");
    $("cli-email").value = v.email || ""; $("cli-telefone").value = v.telefone || "";
    $("cli-cep").value = v.cep ? v.cep.slice(0, 5) + "-" + v.cep.slice(5) : "";
    ["logradouro", "numero", "complemento", "bairro"].forEach((k) => ($("cli-" + k).value = v[k] || ""));
    $("cli-municipio").value = v.municipio ? titulo(v.municipio) : "";
    $("cli-uf").innerHTML = `<option value="">—</option>${UF_OPCOES()}`; $("cli-uf").value = v.uf || "";
    $("cli-contatos").innerHTML = (c && c.contatos.length ? c.contatos : !c && pre && pre.contatos && pre.contatos.length ? pre.contatos : [null]).map(linhaContato).join("");
    const adm = ehAdmin();
    $("cli-dono-campo").hidden = !adm;
    if (adm) $("cli-dono").innerHTML = E.perfis.filter((p) => p.ativo || (c && p.id === c.dono_id)).map((p) => `<option value="${esc(p.id)}" ${(c ? c.dono_id : E.eu.id) === p.id ? "selected" : ""}>${esc(p.nome || p.email)}${p.id === E.eu.id ? " (você)" : ""}</option>`).join("");
    $("cli-erro").hidden = true; $("cli-aviso").hidden = true; $("cli-aviso").innerHTML = "";
    $("dlg-cliente").showModal(); $("dlg-cliente").scrollTop = 0;
    setTimeout(() => (c ? $("cli-razao") : $("cli-cnpj")).focus(), 50);
    if (v.cnpj) conferirCnpj();
  }
  // ao digitar o CNPJ: avisa se é CPF, se já é cliente e preenche a razão social pela base do CNO
  let tCnpj;
  async function conferirCnpj() {
    const cnpj = limparCnpj($("cli-cnpj").value), aviso = $("cli-aviso");
    const mostra = (h, tipo) => { aviso.innerHTML = h; aviso.className = "aviso " + (tipo || ""); aviso.hidden = !h; };
    cliChecado = { cnpj: "", dono: null };
    if (/^\d{11}$/.test(cnpj)) return mostra("Isso parece um CPF. Cliente precisa ser uma empresa com CNPJ.", "erro");
    if (cnpj.length < 14) return mostra("");
    if (!cnpjValido(cnpj)) return mostra("Confira o CNPJ: os dígitos finais não batem.", "erro");
    if (cliEditando && cliEditando.cnpj === cnpj) { cliChecado = { cnpj, dono: null }; return mostra(""); }
    const basico = cnpj.slice(0, 8);
    let emp = E.empresas.get(basico);
    try {
      const [{ data: ja }, r] = await Promise.all([E.sb.rpc("cliente_do_cnpj", { p_cnpj: cnpj }),
        emp ? Promise.resolve(null) : E.sb.from("empresas_resumo").select("cnpj_basico,nome,obras_total").eq("cnpj_basico", basico)]);
      if (limparCnpj($("cli-cnpj").value) !== cnpj) return; // mudou enquanto consultava
      if (r && r.data && r.data[0]) emp = r.data[0];
      const dono = Array.isArray(ja) && ja[0];
      cliChecado = { cnpj, dono: dono || null };
      if (dono) {
        const visivel = E.clientes.get(Number(dono.id));
        return mostra(visivel ? `Esse CNPJ já é cliente: <button type="button" class="link" data-abrir-cliente="${dono.id}">abrir ${esc(visivel.nomeVer)}</button>.`
          : `Esse CNPJ já é cliente da empresa, com ${esc(dono.dono_nome || "outra pessoa")} como responsável. Para passar para você, fale com o diretor.`, "erro");
      }
      if (emp && emp.nome) {
        if (!$("cli-razao").value.trim() && !/^CNPJ /.test(emp.nome)) $("cli-razao").value = titulo(emp.nome);
        return mostra(`Empresa encontrada na base do CNO${emp.obras_total ? `, com ${nf.format(emp.obras_total)} obra${emp.obras_total === 1 ? "" : "s"} ${noEstado(true)}` : ""}.`, "ok");
      }
      mostra("");
    } catch (e) { console.warn(e); }
  }
  // CEP: completa o endereço pelo ViaCEP (serviço público dos Correios), só nos campos vazios
  let ultimoCep = "";
  async function buscarCep() {
    const cep = soDigitos($("cli-cep").value);
    if (cep.length !== 8 || cep === ultimoCep) return;
    ultimoCep = cep;
    try {
      const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000);
      const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`, { signal: ctl.signal }); clearTimeout(t);
      const d = await r.json();
      if (!d || d.erro) return;
      const pode = (id, v) => { if (v && !$(id).value.trim()) $(id).value = v; };
      pode("cli-logradouro", d.logradouro); pode("cli-bairro", d.bairro); pode("cli-municipio", d.localidade);
      if (d.uf && !$("cli-uf").value) $("cli-uf").value = d.uf;
    } catch (e) { /* sem internet ou serviço fora: preenche à mão */ }
  }
  const EMAIL_OK = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  function lerCliente() {
    const val = (id) => $(id).value.trim().replace(/\s+/g, " ");
    const d = { cnpj: limparCnpj($("cli-cnpj").value), razao_social: val("cli-razao"), nome_fantasia: val("cli-fantasia") || null, tipo: $("cli-tipo").value,
      email: val("cli-email").toLowerCase() || null, telefone: val("cli-telefone") || null, cep: soDigitos($("cli-cep").value) || null,
      logradouro: val("cli-logradouro") || null, numero: val("cli-numero") || null, complemento: val("cli-complemento") || null,
      bairro: val("cli-bairro") || null, municipio: val("cli-municipio") || null, uf: $("cli-uf").value || null };
    if (ehAdmin()) d.dono_id = $("cli-dono").value;
    const contatos = [...document.querySelectorAll("#cli-contatos .contato-linha")].map((el) => ({
      id: el.dataset.contatoId ? Number(el.dataset.contatoId) : null,
      nome: el.querySelector(".k-nome").value.trim().replace(/\s+/g, " "), cargo: el.querySelector(".k-cargo").value.trim() || null,
      telefone: el.querySelector(".k-telefone").value.trim() || null, email: el.querySelector(".k-email").value.trim().toLowerCase() || null,
    })).filter((k) => k.id || k.nome || k.cargo || k.telefone || k.email);
    return { d, contatos };
  }
  function problemaCliente({ d, contatos }) {
    if (/^\d{11}$/.test(d.cnpj)) return "Cliente precisa ser uma empresa com CNPJ. CPF não é aceito.";
    if (!cnpjValido(d.cnpj)) return "Confira o CNPJ.";
    if (cliChecado.cnpj === d.cnpj && cliChecado.dono) return "Esse CNPJ já é cliente da empresa.";
    if (d.razao_social.length < 2) return "Escreva a razão social.";
    if (d.email && !EMAIL_OK.test(d.email)) return "Confira o e-mail da empresa.";
    if (d.cep && d.cep.length !== 8) return "O CEP tem 8 números.";
    for (const k of contatos) {
      if (!k.nome) return "Cada contato precisa de um nome (ou tire a linha vazia).";
      if (k.email && !EMAIL_OK.test(k.email)) return `Confira o e-mail de ${k.nome}.`;
    }
    return "";
  }
  function erroCliente(e) {
    const m = (e && e.message) || "";
    if (e && e.code === "23505") return "Esse CNPJ já é cliente da empresa.";
    if (e && e.code === "23503") return "Este cliente tem obras ligadas a ele. Troque o cliente dessas obras antes de excluir.";
    if (/respons/i.test(m)) return "O responsável precisa ser uma pessoa ativa da empresa.";
    if (/cnpj/i.test(m)) return "Confira o CNPJ.";
    if (e && (e.code === "42501" || /security|permission/i.test(m))) return "Você não pode mudar este cliente.";
    return "Não foi possível salvar o cliente. Tente de novo.";
  }
  async function salvarCliente() {
    const dados = lerCliente(), prob = problemaCliente(dados);
    const erro = (t) => { $("cli-erro").textContent = t; $("cli-erro").hidden = false; $("cli-erro").scrollIntoView({ block: "nearest" }); };
    if (prob) return erro(prob);
    const btn = $("cli-salvar"); btn.disabled = true; $("cli-erro").hidden = true;
    try {
      const { d, contatos } = dados, antes = cliEditando;
      const r = antes ? await E.sb.from("clientes").update(d).eq("id", antes.id).select("id")
        : await E.sb.from("clientes").insert(d).select("id");
      if (r.error || !r.data || !r.data.length) { if (r.error) console.error(r.error); return erro(erroCliente(r.error)); }
      const id = r.data[0].id;
      // contatos: tira os que saíram, atualiza os que mudaram, inclui os novos
      const ficam = new Set(contatos.filter((k) => k.id).map((k) => k.id));
      const sairam = antes ? antes.contatos.filter((k) => !ficam.has(k.id)).map((k) => k.id) : [];
      const passos = [];
      if (sairam.length) passos.push(E.sb.from("cliente_contatos").delete().in("id", sairam));
      contatos.filter((k) => k.id).forEach((k) => {
        const v = antes.contatos.find((x) => x.id === k.id);
        if (v && ["nome", "cargo", "telefone", "email"].some((c) => (v[c] || null) !== k[c]))
          passos.push(E.sb.from("cliente_contatos").update({ nome: k.nome, cargo: k.cargo, telefone: k.telefone, email: k.email }).eq("id", k.id));
      });
      const novos = contatos.filter((k) => !k.id).map((k) => ({ cliente_id: id, nome: k.nome, cargo: k.cargo, telefone: k.telefone, email: k.email }));
      if (novos.length) passos.push(E.sb.from("cliente_contatos").insert(novos));
      const res = await Promise.all(passos), falhou = res.find((x) => x && x.error);
      await carregarClientes();
      renderAbas();
      $("dlg-cliente").close();
      if (falhou) { console.error(falhou.error); toast("Cliente salvo, mas algum contato não foi salvo. Confira."); }
      else toast(antes ? "Cliente atualizado." : "Cliente cadastrado.");
      if (E.vista === "clientes") aplicarClientes();
      if (cliDepois) { const f = cliDepois; cliDepois = null; await carregarLigacoes(); return f(id); }
      abrirCliente(id);
    } catch (e) { console.error(e); erro(erroCliente(e)); } finally { btn.disabled = false; }
  }
  async function transferirCliente(id) {
    const c = E.clientes.get(Number(id)), novo = $("cli-dono") && $("cli-dono").value;
    if (!c || !novo || novo === c.dono_id) return toast("Escolha outra pessoa para transferir.");
    if (!confirm(`Passar ${c.nomeVer} de ${nomeDe(c.dono_id)} para ${nomeDe(novo)}? Os contatos vão junto.`)) return;
    const r = await E.sb.from("clientes").update({ dono_id: novo }).eq("id", c.id).select("id");
    if (r.error || !r.data || !r.data.length) { if (r.error) console.error(r.error); return toast(erroCliente(r.error)); }
    await carregarClientes();
    if (!E.negSemBanco || E.enc.length) await recarregarAtendimento();
    toast(`${c.nomeVer} agora é de ${nomeDe(novo)}. As obras dele que ${nomeDe(c.dono_id)} atendia e os negócios em aberto foram junto.`);
    if (E.vista === "clientes") aplicarClientes();
    abrirCliente(c.id);
  }
  async function excluirCliente(id) {
    const c = E.clientes.get(Number(id)); if (!c) return;
    if (!confirm(`Excluir o cliente ${c.nomeVer}? Os contatos dele também são apagados. Isso não pode ser desfeito.`)) return;
    const r = await E.sb.from("clientes").delete().eq("id", c.id).select("id");
    if (r.error || !r.data || !r.data.length) { if (r.error) console.error(r.error); return toast(erroCliente(r.error)); }
    await carregarClientes();
    renderAbas();
    $("detalhe").close();
    toast(`${c.nomeVer} excluído.`);
    if (E.vista === "clientes") aplicarClientes();
  }
  // construtora → cliente: usa o CNPJ da matriz (…/0001) quando houver
  function cnpjDaConstrutora(basico) {
    const e = E.empresas.get(basico) || {}, l = (e.cnpjs || []).map(limparCnpj).filter(cnpjValido);
    return l.find((c) => c.slice(8, 12) === "0001") || l[0] || "";
  }
  function botaoClienteDaConstrutora(basico, nome) {
    if (E.clientesSemBanco) return "";
    const cli = (E.cliPorBasico.get(basico) || [])[0];
    if (cli) return `<button class="btn" type="button" data-abrir-cliente="${cli.id}">Ver cliente: ${esc(cli.nomeVer)}</button>`;
    return `<button class="btn" type="button" data-novo-cliente="${esc(basico)}" data-nome="${esc(nome)}">Cadastrar como cliente</button>`;
  }

  // ------------------------------------------------------------ marcas (só o diretor)
  const CORES_MARCA = [["#c2621c", "Cobre"], ["#6250d6", "Violeta"], ["#0e9384", "Verde-água"], ["#2d5c9c", "Aço"],
    ["#b4235a", "Vinho"], ["#5a7d1a", "Oliva"], ["#8a5a00", "Mostarda"], ["#0b6fb8", "Azul"], ["#7a4b2a", "Marrom"], ["#4b5563", "Grafite"]];
  const faseDe = (p) => FASES.find((f) => p < f[0])[1];
  const pctTxt = (v) => nf.format(v) + "%";
  function faseTxt(ini, fim) {
    const a = faseDe(ini), b = faseDe(Math.max(ini, fim - 0.1));
    return a === b ? a : `${a} até ${b}`;
  }
  // barra de 0% a 120% do prazo, com as fases e a janela da marca
  function barraJanela(ini, fim, cor, comFases) {
    const pos = (v) => ((Math.min(v, 120) / 120) * 100).toFixed(2) + "%";
    const cortes = [0, 15, 45, 70, 95, 115];
    const fases = comFases ? cortes.slice(0, -1).map((c, i) => `<span class="fase-seg" style="left:${pos(c)};width:calc(${pos(cortes[i + 1])} - ${pos(c)})">${esc(FASES[i][1])}</span>`).join("") : "";
    return `<div class="barra-janela${comFases ? " com-fases" : ""}" aria-hidden="true">${fases}<i class="trilho-j"></i>
      <i class="janela-j" style="left:${pos(ini)};width:calc(${pos(fim)} - ${pos(ini)});--c:${cor}"></i><i class="fim-j" style="left:${pos(100)}"></i></div>`;
  }
  const naJanelaAgora = (ini, fim) => [...E.obras.values()].filter((o) => o.recorte && o.pct != null && o.pct >= ini && o.pct < fim).length;
  function renderMarcas() {
    const linhas = E.marcas.map((m) => `<tr class="${m.ativa ? "" : "inativa"}">
        <th scope="row"><span class="marca-nome"><span class="dot" style="background:${esc(m.cor)}"></span>${esc(m.nome)}</span>${m.descricao ? `<small>${esc(m.descricao)}</small>` : ""}</th>
        <td class="col-janela"><div class="janela-txt"><b>${pctTxt(m.fase_ini)} a ${pctTxt(m.fase_fim)}</b> do prazo · ${esc(faseTxt(m.fase_ini, m.fase_fim))}</div>${barraJanela(m.fase_ini, m.fase_fim, m.cor)}</td>
        <td class="n" data-rot="Comissão">${m.comissao_pct == null ? `<span class="fraco">—</span>` : pctTxt(m.comissao_pct)}</td>
        <td class="n" data-rot="Obras na janela agora">${m.ativa ? nf.format(naJanelaAgora(m.fase_ini, m.fase_fim)) : `<span class="fraco">—</span>`}</td>
        <td class="col-ativa"><label class="toggle"><input type="checkbox" data-marca-ativa="${m.id}" ${m.ativa ? "checked" : ""} ${E.marcasSemBanco ? "disabled" : ""}> ativa</label></td>
        <td class="col-editar"><button type="button" class="btn discreto" data-editar-marca="${m.id}" ${E.marcasSemBanco ? "disabled" : ""}>Editar</button></td>
      </tr>`).join("");
    $("conteudo").innerHTML = `
      ${E.marcasSemBanco ? `<div class="aviso erro">O cadastro de marcas está sendo instalado. Por enquanto aparecem as marcas de antes, sem edição. Recarregue a página em alguns minutos.</div>` : ""}
      <div class="titulo-acao"><h2 class="titulo-sec">Marcas da empresa</h2>
        <button class="btn primario" type="button" data-add-marca ${E.marcasSemBanco ? "disabled" : ""}>Adicionar marca</button></div>
      ${E.marcas.length ? `<div class="tabela"><table class="t-marcas">
        <thead><tr><th>Marca</th><th>Janela de compra na obra</th><th class="n">Comissão</th><th class="n">Obras na janela agora</th><th>Situação</th><th><span class="sr">Ações</span></th></tr></thead>
        <tbody>${linhas}</tbody></table></div>`
        : `<div class="painel vazio-marcas">Nenhuma marca cadastrada. Toque em <b>Adicionar marca</b> para começar.</div>`}
      <div class="explica">
        <b>Como funciona</b>
        <p>A <b>janela de compra</b> é o trecho da obra em que a marca costuma ser comprada, em % do prazo: 0% é o início e 100% é o fim previsto. Uma obra aparece com a marca quando está dentro da janela dela, nas listas, nas fichas e na Demanda do Insights.</p>
        <p>Antes das marcas, de 0% a 30% do prazo, toda obra passa pela fase de <b>Apresentação / especificação</b>, que é igual para todas as empresas.</p>
        <p>A <b>comissão</b> é opcional e vai servir para calcular a comissão prevista e a realizada quando os negócios e pedidos chegarem. Desmarcar <b>ativa</b> tira a marca das obras e do Insights sem apagar o cadastro.</p>
      </div>`;
  }
  let marcaEditando = null;
  function abrirMarca(id) {
    const m = id ? E.marcas.find((x) => String(x.id) === String(id)) : null;
    marcaEditando = m;
    $("marca-titulo").textContent = m ? `Editar ${m.nome}` : "Adicionar marca";
    $("marca-nome").value = m ? m.nome : "";
    $("marca-desc").value = m ? m.descricao || "" : "";
    $("marca-ini").value = m ? m.fase_ini : 30;
    $("marca-fim").value = m ? m.fase_fim : 60;
    $("marca-comissao").value = m && m.comissao_pct != null ? String(m.comissao_pct).replace(".", ",") : "";
    const usadas = new Set(E.marcas.filter((x) => x !== m).map((x) => x.cor));
    const cor = m ? m.cor : (CORES_MARCA.find(([c]) => !usadas.has(c)) || CORES_MARCA[0])[0];
    $("marca-cores").innerHTML = CORES_MARCA.map(([c, n]) => `<label class="cor" title="${n}"><input type="radio" name="marca-cor" value="${c}" ${c === cor ? "checked" : ""} aria-label="${n}"><span style="background:${c}"></span></label>`).join("")
      + (CORES_MARCA.some(([c]) => c === cor) ? "" : `<label class="cor" title="Cor atual"><input type="radio" name="marca-cor" value="${esc(cor)}" checked aria-label="Cor atual"><span style="background:${esc(cor)}"></span></label>`);
    $("marca-erro").hidden = true;
    $("marca-excluir").hidden = !m;
    previaMarca();
    $("dlg-marca").showModal();
    setTimeout(() => $("marca-nome").focus(), 50);
  }
  const numero = (v) => (String(v).trim() === "" ? null : Number(String(v).replace(",", ".")));
  function lerMarca() {
    const cor = (document.querySelector('input[name="marca-cor"]:checked') || {}).value || CORES_MARCA[0][0];
    return { nome: $("marca-nome").value.trim().replace(/\s+/g, " "), descricao: $("marca-desc").value.trim() || null, cor,
      fase_ini: numero($("marca-ini").value), fase_fim: numero($("marca-fim").value), comissao_pct: numero($("marca-comissao").value) };
  }
  function problemaMarca(d) {
    if (!d.nome) return "Escreva o nome da marca.";
    if (d.fase_ini == null || d.fase_fim == null || Number.isNaN(d.fase_ini) || Number.isNaN(d.fase_fim)) return "Preencha o começo e o fim da janela de compra.";
    if (d.fase_ini < 0 || d.fase_fim > 120) return "A janela vai de 0% a 120% do prazo da obra.";
    if (d.fase_ini >= d.fase_fim) return "O fim da janela precisa ser depois do começo.";
    if (d.comissao_pct != null && (Number.isNaN(d.comissao_pct) || d.comissao_pct < 0 || d.comissao_pct > 100)) return "A comissão vai de 0% a 100%.";
    const outra = E.marcas.find((x) => x !== marcaEditando && sem(x.nome) === sem(d.nome));
    if (outra) return "Já existe uma marca com esse nome.";
    return "";
  }
  function previaMarca() {
    const d = lerMarca(), ok = !problemaMarca({ ...d, nome: d.nome || "x" });
    $("marca-previa").innerHTML = ok
      ? `${barraJanela(d.fase_ini, d.fase_fim, d.cor, true)}<p class="ajuda-campo"><b>${esc(faseTxt(d.fase_ini, d.fase_fim))}</b>. Hoje, ${nf.format(naJanelaAgora(d.fase_ini, d.fase_fim))} obras do radar estão nessa janela.</p>`
      : `<p class="ajuda-campo">Em % do prazo da obra: 0% é o início e 100% é o fim previsto.</p>`;
  }
  async function recarregarMarcas() {
    const { data, error } = await E.sb.from("marcas").select(MARCA_COLS).order("fase_ini");
    if (error) throw error;
    definirMarcas(data);
    E.obras.forEach((o) => { o.janelas = o.pct == null ? [] : JANELAS.filter((j) => o.pct >= j.ini && o.pct < j.fim); });
    E.construtoras.forEach((c) => resumirConstrutora(c));
    I.celulas = new Map();
    renderAbas();
  }
  const erroMarca = (e) => (e && e.code === "23505" ? "Já existe uma marca com esse nome."
    : e && e.code === "23503" ? "Esta marca tem negócios. Para tirá-la das obras, desmarque “ativa” em vez de excluir."
    : e && (e.code === "42501" || /security|permission/i.test(e.message || "")) ? "Só o diretor da empresa pode mudar as marcas."
    : "Não foi possível salvar a marca. Tente de novo.");
  async function salvarMarca() {
    const d = lerMarca(), prob = problemaMarca(d);
    const erro = (t) => { $("marca-erro").textContent = t; $("marca-erro").hidden = false; };
    if (prob) return erro(prob);
    const btn = $("marca-salvar"); btn.disabled = true; $("marca-erro").hidden = true;
    try {
      const r = marcaEditando
        ? await E.sb.from("marcas").update(d).eq("id", marcaEditando.id).select("id")
        : await E.sb.from("marcas").insert({ ...d, ativa: true }).select("id");
      if (r.error || !r.data || !r.data.length) { if (r.error) console.error(r.error); return erro(erroMarca(r.error)); }
      await recarregarMarcas();
      $("dlg-marca").close();
      toast(marcaEditando ? `${d.nome} atualizada.` : `${d.nome} cadastrada.`);
      renderMarcas();
    } catch (e) { console.error(e); erro(erroMarca(e)); } finally { btn.disabled = false; }
  }
  async function alternarMarca(id, ativa) {
    const m = E.marcas.find((x) => String(x.id) === String(id)); if (!m) return;
    const r = await E.sb.from("marcas").update({ ativa }).eq("id", m.id).select("id");
    if (r.error || !r.data || !r.data.length) { if (r.error) console.error(r.error); toast(erroMarca(r.error)); return renderMarcas(); }
    await recarregarMarcas();
    toast(ativa ? `${m.nome} voltou para as obras.` : `${m.nome} saiu das obras e do Insights.`);
    renderMarcas();
  }
  async function excluirMarca() {
    const m = marcaEditando; if (!m) return;
    if (!confirm(`Excluir a marca ${m.nome}? Ela sai das obras e do Insights. Para só esconder, desmarque "ativa".`)) return;
    const r = await E.sb.from("marcas").delete().eq("id", m.id).select("id");
    if (r.error || !r.data || !r.data.length) { if (r.error && r.error.code !== "23503") console.error(r.error); return toast(erroMarca(r.error)); }
    await recarregarMarcas();
    $("dlg-marca").close();
    toast(`${m.nome} excluída.`);
    renderMarcas();
  }
  function renderEquipe() {
    const linhas = E.perfis.map((p) => {
      const obras = new Set(E.enc.filter((e) => e.vendedor_id === p.id).map((e) => e.cno));
      const nNeg = E.negocios.filter((n) => n.responsavel_id === p.id && negAberto(n)).length;
      const resumo = E.negSemBanco || !nNeg ? "" : `${nf.format(nNeg)} em aberto`;
      const euMesmo = p.id === E.eu.id, travado = euMesmo || (p.plataforma && !E.eu.plataforma);
      const area = E.areaConta || [];
      const estados = p.plataforma ? `<span class="fraco">Todos os estados da base</span>`
        : area.length < 2 ? `<span>${esc(area.map(nomeEstado).join(", ") || "—")}</span>`
        : `<div class="ufs-pessoa" role="group" aria-label="Estados que ${esc(p.nome || p.email)} vê">${area.map((u) => {
            const on = !p.ufs || p.ufs.includes(u);
            return `<button type="button" class="chip-uf" data-uf-pessoa="${esc(p.id)}" data-uf="${u}" aria-pressed="${on}" ${travado ? "disabled" : ""} title="${esc(nomeEstado(u))}">${u}</button>`;
          }).join("")}</div>`;
      const senha = !euMesmo && !p.plataforma && p.papel === "representante" && p.ativo
        ? `<button class="btn discreto" type="button" data-nova-senha="${esc(p.id)}">Nova senha</button>` : `<span style="color:var(--muted)">—</span>`;
      return `<tr>
        <td><b>${esc(p.nome || "—")}</b>${p.plataforma ? ' <span class="tag-plataforma">admin da plataforma</span>' : ""}<br><span style="color:var(--muted);font-size:14px">${esc(p.email || "")}</span></td>
        <td><select data-papel="${esc(p.id)}" ${travado ? "disabled" : ""} aria-label="Papel de ${esc(p.nome || p.email)}">
          <option value="representante" ${p.papel === "representante" ? "selected" : ""}>Representante</option>
          <option value="diretor" ${p.papel === "diretor" ? "selected" : ""}>Diretor</option></select></td>
        <td><label class="toggle"><input type="checkbox" data-ativo="${esc(p.id)}" ${p.ativo ? "checked" : ""} ${travado ? "disabled" : ""}> ativo</label></td>
        <td>${estados}</td>
        <td class="n">${obras.size}</td>
        <td>${resumo || '<span style="color:var(--muted)">—</span>'}</td>
        <td>${senha}</td>
      </tr>`;
    }).join("");
    // admin da plataforma: estados da base que a empresa usa
    const base = E.eu.plataforma ? E.ufs : [];
    const estadosEmpresa = base.length > 1 ? `
      <section class="painel estados-empresa" aria-label="Estados da empresa">
        <div class="linha">
          <div class="campo"><span class="rotulo">Estados da empresa</span>
            <div class="ufs-pessoa" role="group" aria-label="Estados da empresa">${base.map((u) => `<button type="button" class="chip-uf" data-uf-empresa="${u}" aria-pressed="${(E.areaConta || []).includes(u)}">${esc(nomeEstado(u))}</button>`).join("")}</div></div>
          <p class="ajuda-campo">Só você, como admin da plataforma, muda isto. A equipe vê os estados marcados aqui; em cada pessoa você escolhe quais ela vê. Você vê sempre todos os estados da base. Para trazer um estado novo para a base, fale com o suporte.</p>
        </div>
      </section>` : "";
    $("conteudo").innerHTML = `
      ${painelEquipe()}
      ${estadosEmpresa}
      <div class="titulo-acao"><h2 class="titulo-sec">Pessoas e acessos</h2>
        <button class="btn primario" type="button" data-add-pessoa>Adicionar pessoa</button></div>
      <div class="tabela"><table>
        <thead><tr><th>Pessoa</th><th>Papel</th><th>Acesso</th><th>Estados</th><th class="n">Obras</th><th>Negócios</th><th>Senha</th></tr></thead>
        <tbody>${linhas}</tbody></table></div>
      <div class="explica">
        <b>Como dar acesso a alguém</b>
        <ol>
          <li>Toque em <b>Adicionar pessoa</b> e preencha nome, e-mail e papel.</li>
          <li>O sistema cria uma <b>senha provisória</b>. Envie o acesso para a pessoa pelo WhatsApp ou copiando a mensagem.</li>
          <li>No primeiro acesso, ela cria a própria senha.</li>
          <li>Se um representante perder a senha, toque em <b>Nova senha</b> na linha dele.</li>
        </ol>
        ${(E.areaConta || []).length > 1 ? `<p><b>Estados</b>: cada pessoa vê só as obras dos estados marcados na linha dela. Só é possível encaminhar uma obra para quem vê o estado dela.</p>` : ""}
        <p>Desmarcar <b>ativo</b> bloqueia o acesso sem apagar o histórico. <b>Diretor</b> vê todas as obras da área da empresa, encaminha e cuida da equipe; <b>representante</b> vê só as obras encaminhadas a ele. Cada obra fica com uma pessoa só.</p>
      </div>`;
  }
  // estados de uma pessoa (todos marcados = todos os estados da empresa, também os que entrarem depois)
  async function trocarUfPessoa(id, uf) {
    const p = E.perfis.find((x) => x.id === id), area = E.areaConta || [];
    if (!p) return;
    const atual = new Set((p.ufs || area).filter((u) => area.includes(u)));
    atual.has(uf) ? atual.delete(uf) : atual.add(uf);
    if (!atual.size) return toast("A pessoa precisa ver pelo menos um estado.");
    const ufs = area.every((u) => atual.has(u)) ? null : [...atual].sort();
    await alterarPerfil(id, { ufs });
    renderEquipe();
  }
  // estados da empresa (só o admin da plataforma)
  async function trocarUfEmpresa(uf) {
    const area = E.areaConta || [], tem = area.includes(uf);
    if (tem && area.length === 1) return toast("A empresa precisa ter pelo menos um estado.");
    if (tem && !confirm(`Tirar ${nomeEstado(uf)} da empresa? A equipe deixa de ver as obras ${doEstado(uf)}. Você continua vendo, como admin da plataforma.`)) return renderEquipe();
    const r = tem
      ? await E.sb.from("conta_areas").delete().eq("conta_id", E.eu.conta_id).eq("uf", uf).is("cod_municipio", null).select("uf")
      : await E.sb.from("conta_areas").insert({ conta_id: E.eu.conta_id, uf }).select("uf");
    if (r.error || !r.data || !r.data.length) { if (r.error) console.error(r.error); toast("Não foi possível mudar os estados da empresa."); return renderEquipe(); }
    E.areaConta = tem ? area.filter((u) => u !== uf) : [...area, uf].sort();
    // quem ficaria sem nenhum estado passa a ver todos os da empresa
    const sobra = E.perfis.filter((p) => !p.plataforma && p.ufs && !p.ufs.some((u) => E.areaConta.includes(u)));
    for (const p of sobra) await alterarPerfil(p.id, { ufs: null });
    toast(tem ? `${nomeEstado(uf)} saiu da empresa.` : `${nomeEstado(uf)} entrou na empresa. Agora escolha quem vê.`);
    renderEquipe();
  }
  async function alterarPerfil(id, mudanca) {
    const { data, error } = await E.sb.from("perfis").update(mudanca).eq("id", id).select("id");
    if (error) { falha(error, "Não foi possível alterar"); return renderEquipe(); }
    if (!data || !data.length) { toast("Sem permissão para alterar esta pessoa."); return renderEquipe(); }
    Object.assign(E.perfis.find((p) => p.id === id), mudanca);
    toast("Equipe atualizada");
  }

  // cadastro de pessoas e senha provisória (pelo Worker, que guarda a chave secreta do Supabase)
  async function chamarApi(caminho, corpo) {
    const { data } = await E.sb.auth.getSession();
    const token = data && data.session && data.session.access_token;
    if (!token) throw new Error("Sua sessão expirou. Entre de novo no sistema.");
    let r;
    try {
      r = await fetch(caminho, { method: "POST", headers: { "content-type": "application/json", authorization: "Bearer " + token }, body: JSON.stringify(corpo) });
    } catch (e) { throw new Error("Sem conexão com o servidor. Confira a internet e tente de novo."); }
    let d = null;
    try { d = await r.json(); } catch (e) { /* sem corpo */ }
    if (!r.ok) throw new Error((d && d.erro) || `Não foi possível concluir (erro ${r.status}).`);
    return d;
  }
  async function recarregarPerfis() {
    try { E.perfis = await paginar(() => E.sb.from("perfis").select(PERFIL_COLS).order("nome")); } catch (e) { console.error(e); }
  }
  function abrirPessoa() {
    ["pessoa-nome", "pessoa-email"].forEach((i) => ($(i).value = ""));
    $("pessoa-papel").value = "representante"; $("pessoa-erro").hidden = true;
    $("pessoa-titulo").textContent = "Adicionar pessoa";
    $("pessoa-campos").hidden = false; $("pessoa-pronto").hidden = true; $("pessoa-pronto").innerHTML = "";
    $("pessoa-conta-campo").hidden = true;
    $("dlg-pessoa").showModal();
    setTimeout(() => $("pessoa-nome").focus(), 50);
    // admin da plataforma: pode cadastrar o diretor de outra empresa
    if (E.eu.plataforma) {
      E.sb.from("contas").select("id,nome,situacao").order("id").then(({ data }) => {
        const ativas = (data || []).filter((c) => c.situacao === "ativa");
        if (ativas.length < 2) return;
        $("pessoa-conta").innerHTML = ativas.map((c) => `<option value="${c.id}" ${c.id === E.eu.conta_id ? "selected" : ""}>${esc(c.nome)}${c.id === E.eu.conta_id ? " (a sua)" : ""}</option>`).join("");
        $("pessoa-conta-campo").hidden = false;
      });
    }
  }
  async function criarPessoa() {
    const nome = $("pessoa-nome").value.trim(), email = $("pessoa-email").value.trim(), papel = $("pessoa-papel").value;
    const conta = !$("pessoa-conta-campo").hidden && $("pessoa-conta").value ? Number($("pessoa-conta").value) : null;
    const erro = (t) => { $("pessoa-erro").textContent = t; $("pessoa-erro").hidden = false; };
    if (nome.length < 2) return erro("Escreva o nome da pessoa.");
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return erro("Confira o e-mail.");
    const btn = $("pessoa-criar"); btn.disabled = true; btn.textContent = "Criando acesso…"; $("pessoa-erro").hidden = true;
    try {
      const d = await chamarApi("/api/equipe/pessoas", conta && conta !== E.eu.conta_id ? { nome, email, papel, conta_id: conta } : { nome, email, papel });
      mostrarAcesso(d, "criado");
      await recarregarPerfis();
      if (E.vista === "equipe") renderEquipe();
    } catch (e) { erro(e.message); }
    finally { btn.disabled = false; btn.textContent = "Criar acesso com senha provisória"; }
  }
  async function novaSenha(id) {
    const p = E.perfis.find((x) => x.id === id); if (!p) return;
    if (!confirm(`Gerar uma senha provisória nova para ${p.nome || p.email}? A senha atual deixa de funcionar.`)) return;
    try {
      const d = await chamarApi("/api/equipe/senha", { id });
      $("pessoa-erro").hidden = true; $("pessoa-campos").hidden = true;
      $("dlg-pessoa").showModal();
      mostrarAcesso({ ...d, nome: p.nome || d.nome, email: p.email || d.email }, "senha");
    } catch (e) { toast(e.message); }
  }
  function mostrarAcesso(d, tipo) {
    const primeiro = String(d.nome || "").trim().split(/\s+/)[0];
    const texto = `Olá${primeiro ? ", " + primeiro : ""}! ${tipo === "criado" ? "Seu acesso ao radar de obras está pronto." : "Esta é a sua senha provisória nova do radar de obras."}\n\n`
      + `Endereço: ${location.origin}\nE-mail: ${d.email}\nSenha provisória: ${d.senha}\n\nNo primeiro acesso, o sistema pede para você criar a sua senha.`;
    $("pessoa-titulo").textContent = tipo === "criado" ? "Acesso criado" : "Senha provisória nova";
    $("pessoa-pronto").innerHTML = `
      <p>${tipo === "criado" ? (d.empresa ? `<b>${esc(d.nome)}</b> já faz parte da empresa <b>${esc(d.empresa)}</b>.` : `<b>${esc(d.nome)}</b> já faz parte da equipe.`) : `A senha antiga de <b>${esc(d.nome)}</b> deixou de funcionar.`} Envie o acesso para a pessoa:</p>
      <div class="acesso-caixa">
        <div><span>Endereço</span><b>${esc(location.origin)}</b></div>
        <div><span>E-mail</span><b>${esc(d.email)}</b></div>
        <div><span>Senha provisória</span><b class="mono senha-prov">${esc(d.senha)}</b></div>
      </div>
      <div class="linha"><a class="btn primario" href="https://wa.me/?text=${encodeURIComponent(texto)}" target="_blank" rel="noopener noreferrer">Enviar pelo WhatsApp</a>
        <button class="btn" type="button" data-copiar="${esc(texto)}">Copiar mensagem</button></div>
      <p class="fraco">A senha aparece só agora. Se ela se perder, gere outra em “Nova senha”, na linha da pessoa.</p>
      <button class="btn discreto" type="submit" value="ok">Concluir</button>`;
    $("pessoa-campos").hidden = true; $("pessoa-pronto").hidden = false;
  }
  $("pessoa-criar").addEventListener("click", criarPessoa);
  $("marca-salvar").addEventListener("click", salvarMarca);
  $("cli-salvar").addEventListener("click", salvarCliente);
  $("dlg-cliente").addEventListener("close", () => { if (cliDepois) { const f = cliDepois; cliDepois = null; f(null); } });
  $("dlg-pescar").addEventListener("click", (ev) => {
    if (ev.target.closest("#pescar-ok")) return confirmarPescar();
    const cad = ev.target.closest("[data-pescar-cadastrar]"), novo = ev.target.closest("[data-pescar-novo]");
    if (cad || novo) {
      const { cno, modo } = pescarCtx;
      cliDepois = (id) => abrirPescar(cno, modo, id);
      return abrirFormCliente(null, cad ? { cnpj: cad.dataset.pescarCadastrar, razao_social: cad.dataset.nome || "", tipo: "construtora" } : null);
    }
  });
  $("dlg-pescar").addEventListener("change", (ev) => {
    if (ev.target.name === "pescar-cli") $("pescar-outro").value = "";
    if (ev.target.id === "pescar-outro" && ev.target.value) document.querySelectorAll('input[name="pescar-cli"]').forEach((r) => (r.checked = false));
    $("pescar-erro").hidden = true;
  });
  $("rua-salvar").addEventListener("click", salvarRua);
  $("impcli-ok").addEventListener("click", confirmarImpClientes);
  $("form-rua").addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.matches("input")) ev.preventDefault(); });
  $("form-rua").addEventListener("input", (ev) => {
    $("rua-erro").hidden = true;
    if (ev.target.id === "rua-cep") setTimeout(buscarCepRua, 200);
    if (ev.target.id === "rua-municipio") avisoRepetida();
  });
  $("form-rua").addEventListener("change", (ev) => {
    if (ev.target.id === "rua-fase") { $("rua-inicio-campo").hidden = ev.target.value !== "data"; }
    if (ev.target.id === "rua-cliente") avisoRepetida();
  });
  $("form-rua").addEventListener("click", (ev) => {
    if (ev.target.closest("[data-rua-novo-cliente]")) { cliDepois = (id) => { preencherClientesRua(id); avisoRepetida(); }; return abrirFormCliente(null); }
    const ab = ev.target.closest("[data-abrir-do-rua]"); if (ab) { $("dlg-rua").close(); return abrirDetalhe(ab.dataset.abrirDoRua); }
  });
  $("cli-cnpj").addEventListener("input", () => { clearTimeout(tCnpj); tCnpj = setTimeout(conferirCnpj, 250); });
  $("cli-cep").addEventListener("input", () => { clearTimeout(tCnpj); setTimeout(buscarCep, 200); });
  $("form-cliente").addEventListener("input", (ev) => { if (ev.target.id !== "cli-cnpj") $("cli-erro").hidden = true; });
  $("form-cliente").addEventListener("click", (ev) => {
    if (ev.target.closest("[data-add-contato]")) { $("cli-contatos").insertAdjacentHTML("beforeend", linhaContato()); const l = $("cli-contatos").lastElementChild; l.querySelector(".k-nome").focus(); return; }
    const rc = ev.target.closest("[data-remover-contato]"); if (rc) { rc.closest(".contato-linha").remove(); return; }
    const ac = ev.target.closest("[data-abrir-cliente]"); if (ac) { $("dlg-cliente").close(); abrirCliente(ac.dataset.abrirCliente); }
  });
  $("form-cliente").addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.matches("input")) ev.preventDefault(); });
  $("marca-excluir").addEventListener("click", excluirMarca);
  $("form-marca").addEventListener("input", () => { $("marca-erro").hidden = true; previaMarca(); });
  $("form-marca").addEventListener("change", previaMarca);
  $("form-marca").addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.matches("input:not([type=radio])")) { ev.preventDefault(); salvarMarca(); } });
  $("form-pessoa").addEventListener("keydown", (ev) => { if (ev.key === "Enter" && ev.target.matches("#pessoa-nome, #pessoa-email")) { ev.preventDefault(); criarPessoa(); } });
  $("dlg-pessoa").addEventListener("click", (ev) => { const c = ev.target.closest("[data-copiar]"); if (c) copiar(c); });
  $("dlg-pessoa").addEventListener("close", () => { $("pessoa-pronto").innerHTML = ""; });

  // ------------------------------------------------------------ importação de construtoras (em teste, só admin)
  // O admin envia uma planilha de construtoras (como vem da fábrica) e cada CNPJ é cruzado com as obras
  // ativas no CNO. Prioridade: Alta = tem obra nova (cadastrada há até 6 meses) em andamento;
  // Média = tem obra do radar em andamento; Baixa = só obras ativas no fim ou fora do radar.
  // Pontos (para ordenar dentro da prioridade): cada obra do radar vale pela novidade do cadastro
  // (até 3 meses 5 · até 6 meses 3 · até 1 ano 2 · até 2 anos 1 · mais 0,5), vezes 1 em andamento,
  // 0,6 na finalização e 0,2 se provavelmente concluída.
  const IMP = { lista: null, atual: null, itens: [], res: [], filtrada: [], mostradas: 0, previa: null, carregando: false, f: null };
  const IMP_NOVA_DIAS = 180;
  const IMP_PRIO = { alta: "Alta", media: "Média", baixa: "Baixa", sem: "Sem obra ativa" };
  const IMP_ORDEM = { alta: 0, media: 1, baixa: 2, sem: 3 };
  const IMP_COLUNAS = [
    ["cnpj", /^cnpj/], ["nome", /^(nome|razao|cliente|empresa|construtor)/], ["cidade", /^(cidade|municipio)/],
    ["situacao", /^situa/], ["ultimo_fat", /^ult\w* fat|^faturamento/], ["representante", /^represent/],
    ["telefone", /^(telefone|fone|celular|tel)\b/], ["contato", /^contato/], ["cep", /^cep\b/], ["codigo", /^cod(igo)?\b/],
  ];
  const IMP_ROTULO = { cnpj: "CNPJ", nome: "Nome", cidade: "Cidade", situacao: "Situação", ultimo_fat: "Último faturamento",
    representante: "Representante", telefone: "Telefone", contato: "Contato", cep: "CEP", codigo: "Código" };
  const impFiltros = () => ({ busca: "", cidade: "", situacao: "", rep: "", prio: "", soNova: false, cli: "" });
  const cliDaLinha = (x) => E.cliPorCnpj.get(x.it.cnpj) || null;
  // estado pelo CEP (faixas dos Correios), para o cadastro de um cliente da planilha
  function ufDoCep(cep) {
    if (!/^\d{8}$/.test(cep || "")) return "";
    const n = Number(cep.slice(0, 5)), F = [[1000, 19999, "SP"], [20000, 28999, "RJ"], [29000, 29999, "ES"], [30000, 39999, "MG"], [40000, 48999, "BA"], [49000, 49999, "SE"],
      [50000, 56999, "PE"], [57000, 57999, "AL"], [58000, 58999, "PB"], [59000, 59999, "RN"], [60000, 63999, "CE"], [64000, 64999, "PI"], [65000, 65999, "MA"],
      [66000, 68899, "PA"], [68900, 68999, "AP"], [69300, 69399, "RR"], [69900, 69999, "AC"], [69000, 69899, "AM"], [70000, 72799, "DF"], [73000, 73699, "DF"],
      [72800, 72999, "GO"], [73700, 76799, "GO"], [76800, 76999, "RO"], [77000, 77999, "TO"], [78000, 78899, "MT"], [79000, 79999, "MS"], [80000, 87999, "PR"],
      [88000, 89999, "SC"], [90000, 99999, "RS"]];
    return (F.find(([a, b]) => n >= a && n <= b) || [])[2] || "";
  }
  const emBlocosImp = (lista, n) => Array.from({ length: Math.ceil(lista.length / n) }, (_, i) => lista.slice(i * n, i * n + n));
  const normCab = (s) => sem(String(s ?? "")).replace(/[^a-z0-9]+/g, " ").trim();
  const chaveSit = (s) => sem(s || "").trim();

  function dataDaPlanilha(v) {
    if (v instanceof Date && !isNaN(v)) return v.toISOString().slice(0, 10);
    const s = String(v ?? "").trim(), m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
    if (m) return `${m[3].length === 2 ? "20" + m[3] : m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
    return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null;
  }
  // linhas da planilha → construtoras (só CNPJs válidos, sem repetir)
  function lerConstrutoras(linhas) {
    // linha de títulos: entre as 30 primeiras, a que tem uma coluna CNPJ e mais colunas conhecidas
    let iCab = -1, melhor = 0;
    linhas.slice(0, 30).forEach((r, i) => {
      const hs = (r || []).map(normCab).filter((h) => h && h.length <= 40);
      if (!hs.some((h) => /^cnpj\b/.test(h))) return;
      const n = IMP_COLUNAS.filter(([, re]) => hs.some((h) => re.test(h))).length;
      if (n > melhor) { melhor = n; iCab = i; }
    });
    if (iCab < 0) throw new Error("Não achei a coluna CNPJ. A linha de títulos da tabela precisa ter uma coluna chamada “CNPJ”.");
    const mapa = {}, extras = [];
    linhas[iCab].forEach((x, j) => {
      const h = normCab(x);
      if (!h) return;
      const k = IMP_COLUNAS.find(([campo, re]) => !(campo in mapa) && re.test(h));
      if (k) mapa[k[0]] = j; else extras.push([String(x).trim(), j]);
    });
    const val = (v) => (v instanceof Date ? v.toISOString().slice(0, 10) : v);
    const itens = [], invalidos = [], vistos = new Set();
    let repetidos = 0;
    for (let i = iCab + 1; i < linhas.length; i++) {
      const r = linhas[i] || [];
      if (!r.some((x) => x !== null && x !== "")) continue;
      const bruto = r[mapa.cnpj];
      let c = String(bruto ?? "").replace(/\D/g, "");
      if (typeof bruto === "number" && c.length >= 12 && c.length < 14) c = c.padStart(14, "0"); // Excel tira os zeros da frente
      if (!c) continue;
      if (!cnpjValido(c)) { invalidos.push(i + 1); continue; }
      if (vistos.has(c)) { repetidos++; continue; }
      vistos.add(c);
      const txt = (campo) => { const v = mapa[campo] == null ? null : r[mapa[campo]]; return v == null || v === "" ? null : String(val(v)).trim() || null; };
      const ex = {};
      extras.forEach(([nome, j]) => { const v = r[j]; if (v != null && v !== "") ex[nome] = val(v); });
      itens.push({ linha: i + 1, cnpj: c, nome: txt("nome"), cidade: txt("cidade"), situacao: txt("situacao"),
        ultimo_fat: mapa.ultimo_fat == null ? null : dataDaPlanilha(r[mapa.ultimo_fat]), representante: txt("representante"),
        telefone: txt("telefone"), contato: txt("contato"), cep: txt("cep"), codigo: txt("codigo"), extras: Object.keys(ex).length ? ex : null });
    }
    return { itens, invalidos, repetidos, colunas: Object.keys(mapa), extras: extras.map((e) => e[0]) };
  }

  function pontuarImp(it, obras, emp) {
    const lst = obras.map((x) => {
      const ini = x.data_inicio ? new Date(x.data_inicio + "T00:00:00") : null;
      const meses = ini ? Math.max(0, (HOJE - ini) / 86400000 / 30.44) : null;
      const pct = meses == null ? null : (100 * meses) / (Number(x.prazo_meses) || 12);
      const dias = x.data_registro ? Math.round((HOJE - new Date(x.data_registro + "T00:00:00")) / 86400000) : null;
      return { ...x, o: x.no_radar ? E.obras.get(x.cno) : null, pct, dias, fase: pct == null ? "Sem data de início" : FASES.find((f) => pct < f[0])[1] };
    }).sort((a, b) => (b.no_radar - a.no_radar) || (a.dias ?? 1e9) - (b.dias ?? 1e9));
    const radar = lst.filter((x) => x.no_radar), fora = lst.length - radar.length;
    const andamento = radar.filter((x) => x.pct == null || x.pct < 115);
    const novas = andamento.filter((x) => x.dias != null && x.dias <= IMP_NOVA_DIAS);
    const rec = (d) => (d == null ? 0.5 : d <= 90 ? 5 : d <= 180 ? 3 : d <= 365 ? 2 : d <= 730 ? 1 : 0.5);
    const etapa = (p) => (p == null ? 1 : p >= 115 ? 0.2 : p >= 95 ? 0.6 : 1);
    const pontos = Math.round(radar.reduce((s, x) => s + rec(x.dias) * etapa(x.pct), 0) * 10) / 10;
    const prio = novas.length ? "alta" : andamento.length ? "media" : lst.length ? "baixa" : "sem";
    const recente = lst.filter((x) => x.data_registro).sort((a, b) => b.data_registro.localeCompare(a.data_registro))[0] || null;
    const pl = (n, s, p) => `${nf.format(n)} ${n === 1 ? s : p}`;
    let motivo;
    if (prio === "alta") motivo = `${pl(novas.length, "obra nova", "obras novas")} em andamento (cadastro nos últimos 6 meses)` +
      (andamento.length > novas.length ? ` · mais ${pl(andamento.length - novas.length, "em andamento", "em andamento")}` : "");
    else if (prio === "media") motivo = `${pl(andamento.length, "obra em andamento", "obras em andamento")}, nenhuma cadastrada nos últimos 6 meses`;
    else if (prio === "baixa") motivo = [radar.length ? `${pl(radar.length, "obra ativa", "obras ativas")} já no fim ou provavelmente concluída${radar.length === 1 ? "" : "s"}` : "",
      fora ? `${pl(fora, "obra ativa", "obras ativas")} fora do radar (sem área, antes de 2023 ou infraestrutura)` : ""].filter(Boolean).join(" · ");
    else motivo = emp && emp.obras_total ? `nenhuma obra ativa · ${pl(emp.obras_total, "obra", "obras")} no histórico ${doEstado()}${emp.ultima_obra ? `, a última iniciada em ${emp.ultima_obra.slice(0, 4)}` : ""}`
      : `nenhuma obra registrada ${noEstado()} com esse CNPJ`;
    const viaRaiz = lst.length > 0 && lst.every((x) => x.via_raiz);
    const nome = it.nome || (emp && emp.nome) || "CNPJ " + fmtCnpj(it.cnpj);
    return { it, emp, obras: lst, radar: radar.length, fora, andamento: andamento.length, novas: novas.length, pontos, prio, recente, motivo, viaRaiz,
      nome: titulo(nome), sit: it.situacao ? titulo(it.situacao) : "", chaveSit: chaveSit(it.situacao),
      busca: sem([nome, it.cnpj, fmtCnpj(it.cnpj), it.cidade, it.codigo, it.contato, it.representante, emp && emp.nome].join(" ")) };
  }

  async function carregarImportacoes() {
    const { data, error } = await E.sb.from("importacoes").select("id,nome,criado_em,linhas").order("criado_em", { ascending: false });
    if (error) throw error;
    IMP.lista = data || [];
  }
  async function abrirImportacao(id) {
    IMP.atual = id; IMP.res = []; IMP.f = impFiltros(); IMP.carregando = true;
    desenharImportacao();
    try {
      const itens = await paginar(() => E.sb.from("importacao_itens")
        .select("linha,cnpj,nome,cidade,situacao,ultimo_fat,representante,telefone,contato,cep,codigo,extras").eq("importacao_id", id).order("linha"));
      const cnpjs = itens.map((x) => x.cnpj), porCnpj = new Map();
      for (const bloco of emBlocosImp(cnpjs, 400)) {
        (await rpcTudo("obras_ativas_dos_cnpjs", { p_cnpjs: bloco })).forEach((x) => {
          if (!porCnpj.has(x.cnpj)) porCnpj.set(x.cnpj, []);
          porCnpj.get(x.cnpj).push(x);
        });
      }
      const hist = new Map();
      const partes = await Promise.all(emBlocosImp([...new Set(cnpjs.map((c) => c.slice(0, 8)))], 150)
        .map((b) => E.sb.from("empresas_resumo").select("cnpj_basico,nome,obras_total,primeira_obra,ultima_obra").in("cnpj_basico", b)));
      for (const { data, error } of partes) { if (error) throw error; (data || []).forEach((e) => hist.set(e.cnpj_basico, e)); }
      if (IMP.atual !== id) return;
      IMP.itens = itens;
      IMP.res = itens.map((it) => pontuarImp(it, porCnpj.get(it.cnpj) || [], hist.get(it.cnpj.slice(0, 8))));
    } catch (e) {
      falha(e, "Não foi possível abrir a importação");
    } finally {
      if (IMP.atual === id) { IMP.carregando = false; desenharImportacao(); }
    }
  }

  async function renderImportacao() {
    const c = $("conteudo");
    if (IMP.lista == null) {
      c.innerHTML = `<p class="vazio">Carregando as importações…</p>`;
      try { await carregarImportacoes(); } catch (e) {
        c.innerHTML = `<p class="vazio">A área de importação ainda está sendo preparada no banco. Volte em alguns minutos e recarregue a página.</p>`;
        return console.warn("importação indisponível", e);
      }
      if (E.vista !== "importacao") return;
      if (IMP.atual == null && IMP.lista.length) return abrirImportacao(IMP.lista[0].id);
    }
    desenharImportacao();
  }
  function desenharImportacao() {
    if (E.vista !== "importacao") return;
    const lista = IMP.lista || [];
    const opcoes = lista.length
      ? lista.map((x) => `<option value="${x.id}" ${x.id === IMP.atual ? "selected" : ""}>${esc(x.nome)} · ${dataBR(x.criado_em)} · ${nf.format(x.linhas)} construtoras</option>`).join("")
      : `<option value="">Nenhuma importação ainda</option>`;
    $("conteudo").innerHTML = `
      <section class="painel imp-barra" aria-label="Importações">
        <div class="linha">
          <div class="campo largo"><label for="imp-sel">Importação</label><select id="imp-sel" ${lista.length ? "" : "disabled"}>${opcoes}</select></div>
          <div class="imp-acoes">
            <button type="button" class="btn primario" id="imp-enviar">${ico("importar")}Enviar planilha</button>
            ${IMP.atual != null ? `<button type="button" class="btn" id="imp-excluir">Excluir</button>` : ""}
          </div>
        </div>
        <input type="file" id="imp-arquivo" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" hidden>
        <p class="dica-imp">Planilha <b>.xlsx</b> com uma coluna <b>CNPJ</b>. Também são lidas, se existirem: nome, cidade, situação, último faturamento,
          representante, telefone, contato, CEP e código. As outras colunas ficam guardadas como vieram.</p>
      </section>
      <div id="imp-previa">${previaImp()}</div>
      <div id="imp-corpo">${IMP.carregando ? `<p class="vazio">Cruzando os CNPJs com as obras…</p>` : IMP.atual == null
        ? (lista.length || IMP.previa ? "" : `<p class="vazio">Envie uma planilha de construtoras para ver quais têm obras novas e merecem contato primeiro.</p>`)
        : corpoImp()}</div>`;
    if (IMP.atual != null && !IMP.carregando) aplicarImp();
  }
  function previaImp() {
    const p = IMP.previa;
    if (!p) return "";
    if (p.erro) return `<section class="painel previa"><div class="aviso erro">${esc(p.erro)}</div><div class="acoes-previa"><button type="button" class="btn" id="imp-cancelar">Fechar</button></div></section>`;
    const amostra = (l) => l.slice(0, 8).join(", ") + (l.length > 8 ? "…" : "");
    return `<section class="painel previa" aria-label="Conferir a planilha">
      <h3>Conferir antes de salvar</h3>
      <p><b>${esc(p.nome)}</b>: ${nf.format(p.itens.length)} construtora${p.itens.length === 1 ? "" : "s"} com CNPJ válido${p.invalidos.length
        ? ` · ${nf.format(p.invalidos.length)} com CNPJ inválido, que ficam de fora (linha${p.invalidos.length === 1 ? "" : "s"} ${amostra(p.invalidos)})` : ""}${p.repetidos
        ? ` · ${nf.format(p.repetidos)} CNPJ${p.repetidos === 1 ? "" : "s"} repetido${p.repetidos === 1 ? "" : "s"} (fica a primeira linha)` : ""}.</p>
      <p class="colunas-imp">Colunas lidas: ${p.colunas.map((k) => `<span class="papel">${esc(IMP_ROTULO[k])}</span>`).join(" ")}${p.extras.length
        ? `<br><span class="fraco">Guardadas como vieram: ${esc(p.extras.join(", "))}</span>` : ""}</p>
      <div class="acoes-previa">
        <button type="button" class="btn primario" id="imp-salvar" ${p.itens.length ? "" : "disabled"}>Salvar e cruzar com as obras</button>
        <button type="button" class="btn" id="imp-cancelar">Cancelar</button>
      </div>
    </section>`;
  }
  function corpoImp() {
    const r = IMP.res, f = IMP.f;
    const conta = (fn) => r.filter(fn).length;
    const inat = (x) => /^inativ/.test(x.chaveSit);
    const opt = (pares, sel) => pares.map(([v, rot, n]) => `<option value="${esc(v)}" ${v === sel ? "selected" : ""}>${esc(rot)} (${nf.format(n)})</option>`).join("");
    const agrupar = (fn, fmt) => {
      const m = new Map();
      r.forEach((x) => { const k = fn(x); if (k) m.set(k, { rot: fmt(x), n: (m.get(k)?.n || 0) + 1 }); });
      return [...m].sort((a, b) => b[1].n - a[1].n || a[1].rot.localeCompare(b[1].rot)).map(([k, v]) => [k, v.rot, v.n]);
    };
    const cidades = agrupar((x) => sem(x.it.cidade || ""), (x) => titulo(x.it.cidade || ""));
    const sits = agrupar((x) => x.chaveSit, (x) => x.sit);
    const reps = agrupar((x) => sem(x.it.representante || ""), (x) => titulo(x.it.representante || ""));
    const jaCli = conta((x) => cliDaLinha(x));
    const kpi = (k, rot, n, sub) => `<button type="button" class="kpi" data-imp-kpi="${k}"><span class="rot">${rot}</span><b>${nf.format(n)}</b><span class="sub">${sub}</span></button>`;
    return `
      <div class="kpis">
        ${kpi("todas", "Construtoras na lista", r.length, `${nf.format(conta((x) => x.obras.length))} com obra ativa`)}
        ${kpi("alta", "Prioridade alta", conta((x) => x.prio === "alta"), "obra nova em andamento")}
        ${kpi("media", "Prioridade média", conta((x) => x.prio === "media"), "obra em andamento, sem obra nova")}
        ${kpi("inativas", "Inativas com obra nova", conta((x) => inat(x) && x.prio === "alta"), "clientes parados com obra começando")}
      </div>
      <section class="painel" aria-label="Filtros">
        <div class="linha">
          <div class="campo largo"><label for="imp-busca">Buscar</label><input id="imp-busca" type="search" value="${esc(f.busca)}" placeholder="Nome, CNPJ, cidade, código…" autocomplete="off"></div>
          <div class="campo"><label for="imp-prio">Prioridade</label><select id="imp-prio"><option value="">Todas</option>${Object.entries(IMP_PRIO)
            .map(([k, v]) => `<option value="${k}" ${f.prio === k ? "selected" : ""}>${v} (${nf.format(conta((x) => x.prio === k))})</option>`).join("")}</select></div>
          <div class="campo"><label for="imp-cidade">Cidade</label><select id="imp-cidade"><option value="">Todas</option>${opt(cidades, f.cidade)}</select></div>
          ${sits.length ? `<div class="campo"><label for="imp-sit">Situação na lista</label><select id="imp-sit"><option value="">Todas</option>${opt(sits, f.situacao)}</select></div>` : ""}
          ${reps.length ? `<div class="campo"><label for="imp-rep">Representante</label><select id="imp-rep"><option value="">Todos</option>${opt(reps, f.rep)}</select></div>` : ""}
          <div class="campo"><label for="imp-cli">Cliente</label><select id="imp-cli"><option value="">Todas</option>${opt([["sim", "Já são clientes", jaCli], ["nao", "Ainda não são", r.length - jaCli]], f.cli)}</select></div>
        </div>
        <label class="toggle"><input type="checkbox" id="imp-sonova" ${f.soNova ? "checked" : ""}> Só com obra nova (cadastro nos últimos 6 meses)</label>
      </section>
      <div class="resumo">
        <span><strong id="qtd">0</strong> <span id="qtd-rot">construtoras</span> <small class="hoje-rot">${rotAtualizacao()}</small></span>
        <div class="resumo-acoes"><button type="button" class="btn primario" id="imp-clientes">Cadastrar como clientes</button>
        <button type="button" class="btn" id="imp-baixar">Baixar resultado (CSV)</button></div>
      </div>
      <div class="lista" id="grade"></div>
      <button class="btn mais" id="mais" type="button" hidden>Mostrar mais</button>`;
  }
  function aplicarImp() {
    const f = IMP.f, q = sem(f.busca.trim());
    IMP.filtrada = IMP.res.filter((x) => (!q || x.busca.includes(q)) && (!f.prio || x.prio === f.prio) && (!f.cidade || sem(x.it.cidade || "") === f.cidade) &&
      (!f.situacao || x.chaveSit === f.situacao) && (!f.rep || sem(x.it.representante || "") === f.rep) && (!f.soNova || x.novas > 0) &&
      (!f.cli || (f.cli === "sim") === !!cliDaLinha(x)))
      .sort((a, b) => IMP_ORDEM[a.prio] - IMP_ORDEM[b.prio] || b.pontos - a.pontos || b.radar - a.radar || b.obras.length - a.obras.length || a.nome.localeCompare(b.nome));
    $("qtd").textContent = nf.format(IMP.filtrada.length);
    $("qtd-rot").textContent = IMP.filtrada.length === 1 ? "construtora" : "construtoras";
    const faltam = IMP.filtrada.filter((x) => !cliDaLinha(x)).length, bc = $("imp-clientes");
    bc.disabled = !faltam || E.clientesSemBanco;
    bc.textContent = faltam ? `Cadastrar ${nf.format(faltam)} como cliente${faltam === 1 ? "" : "s"}` : "Todas já são clientes";
    IMP.mostradas = 0;
    $("grade").innerHTML = IMP.filtrada.length
      ? `<div class="cab-imp" aria-hidden="true"><span>Prioridade</span><span>Construtora</span><span>Na lista</span><span>Obras ativas</span><span>Cadastro mais recente</span></div>`
      : `<p class="vazio">Nenhuma construtora com esses filtros.</p>`;
    desenharMaisImp();
  }
  function desenharMaisImp() {
    const lote = IMP.filtrada.slice(IMP.mostradas, IMP.mostradas + LOTE_LISTA);
    $("grade").insertAdjacentHTML("beforeend", lote.map(linhaImp).join(""));
    IMP.mostradas += lote.length;
    const falta = IMP.filtrada.length - IMP.mostradas;
    $("mais").hidden = falta <= 0;
    $("mais").textContent = `Mostrar mais ${nf.format(Math.min(LOTE_LISTA, falta))} de ${nf.format(falta)}`;
  }
  function linhaImp(x) {
    const it = x.it, r = x.recente;
    const obras = x.obras.length
      ? `<span><b class="num">${nf.format(x.novas)}</b> nova${x.novas === 1 ? "" : "s"} · <b class="num">${nf.format(x.andamento)}</b> em andamento</span><small>${nf.format(x.obras.length)} ativa${x.obras.length === 1 ? "" : "s"} no total${x.viaRaiz ? " · pela matriz/filial" : ""}</small>`
      : `<span class="fraco">nenhuma</span>`;
    return `<div class="linha-imp" data-imp="${it.linha}" tabindex="0" role="button" aria-expanded="false" aria-label="Ver as obras de ${esc(x.nome)}">
      <div class="c-prio"><span class="prio prio-${x.prio}">${IMP_PRIO[x.prio]}</span>${x.pontos ? `<small>${nf.format(x.pontos)} pts</small>` : ""}</div>
      <div class="c-nome"><span class="t">${esc(x.nome)}${(() => { const k = cliDaLinha(x); return k ? ` <span class="tag-cli">cliente${k.dono_id !== E.eu.id ? " de " + esc(nomeDe(k.dono_id)) : ""}</span>` : ""; })()}</span><span class="s mono">${fmtCnpj(it.cnpj)}${it.cidade ? " · " + esc(titulo(it.cidade)) : ""}</span></div>
      <div class="c-lista">${x.sit ? `<span><span class="rot-imp">Na lista: </span>${esc(x.sit)}</span>` : `<span class="fraco">—</span>`}${it.ultimo_fat ? `<small>últ. faturamento ${dataBR(it.ultimo_fat)}</small>` : ""}</div>
      <div class="c-obras">${obras}</div>
      <div class="c-rec">${r ? `<span><span class="rot-imp">Obra mais recente cadastrada em </span>${dataBR(r.data_registro)}</span><small>${esc(titulo(r.nome || ""))} · ${esc(titulo(r.municipio || ""))}</small>` : `<span class="fraco">—</span>`}</div>
    </div>`;
  }
  function obraImp(y) {
    if (y.o) return linhaMini(y.o);
    return `<div class="obra-fora">
      <span class="topo-mini"><span class="mun">${esc(titulo(y.municipio || ""))}</span><span class="tipo-mini">${ico(ICONE[y.destinacao] || "predio")}${esc(TIPO_CURTO[y.destinacao] || y.destinacao || "—")}</span><b>${y.area_principal ? nf.format(Math.round(y.area_principal)) + " m²" : "–"}</b></span>
      <span class="t">${esc(titulo(y.nome || ""))}</span>
      <span class="rodape-mini"><span>${y.no_radar ? esc(y.fase) : "fora do radar"}</span><span class="fraco">· cadastro ${dataBR(y.data_registro)}</span></span></div>`;
  }
  function detalheImp(x) {
    const it = x.it;
    const tel = it.telefone ? String(it.telefone).replace(/\D/g, "").replace(/^0+/, "") : "";
    const info = [["Contato", esc(it.contato)], ["Telefone", it.telefone ? (tel.length >= 10 ? `<a href="tel:+55${tel}">${esc(it.telefone)}</a>` : esc(it.telefone)) : ""],
      ["Representante", esc(titulo(it.representante || ""))], ["Código", esc(it.codigo)], ["CEP", esc(it.cep)],
      ...Object.entries(it.extras || {}).map(([k, v]) => [esc(k), esc(v)])].filter(([, v]) => v);
    return `<div class="det-imp" data-det-imp="${it.linha}">
      <p class="motivo-imp"><span class="prio prio-${x.prio}">${IMP_PRIO[x.prio]}</span> ${esc(x.motivo)}${x.viaRaiz ? ". As obras são de outro CNPJ da mesma empresa (matriz ou filial)" : ""}.</p>
      ${info.length ? `<dl class="info-imp">${info.map(([k, v]) => `<div><dt>${k}</dt><dd>${v}</dd></div>`).join("")}</dl>` : ""}
      <div class="acoes-imp">${(() => { const k = cliDaLinha(x); return k ? `<button type="button" class="btn" data-abrir-cliente="${k.id}">Ver cliente</button>`
        : E.clientesSemBanco ? "" : `<button type="button" class="btn" data-imp-cliente="${it.linha}">Cadastrar como cliente</button>`; })()}${linkCnpja(it.cnpj)}</div>
      ${x.obras.length ? `<div class="obras-imp">${x.obras.slice(0, 12).map(obraImp).join("")}</div>${x.obras.length > 12
        ? `<button type="button" class="btn" data-imp-todas="${it.linha}">Mostrar as outras ${nf.format(x.obras.length - 12)} obras</button>` : ""}` : ""}
    </div>`;
  }
  function alternarDetalheImp(el) {
    const aberto = el.getAttribute("aria-expanded") === "true";
    const prox = el.nextElementSibling;
    if (prox && prox.classList.contains("det-imp")) prox.remove();
    el.setAttribute("aria-expanded", String(!aberto));
    el.classList.toggle("aberta", !aberto);
    if (aberto) return;
    const x = IMP.filtrada.find((y) => String(y.it.linha) === el.dataset.imp);
    if (x) el.insertAdjacentHTML("afterend", detalheImp(x));
  }
  async function escolherArquivo(arq) {
    if (!arq) return;
    try {
      if (!/\.xlsx$/i.test(arq.name)) throw new Error("Envie a planilha no formato .xlsx (no Excel: Arquivo → Salvar como → Pasta de Trabalho do Excel).");
      const lido = lerConstrutoras(await lerPlanilha(await arq.arrayBuffer()));
      IMP.previa = { nome: arq.name, ...lido };
      if (!lido.itens.length) IMP.previa.erro = "Nenhuma linha da planilha tem um CNPJ válido.";
    } catch (e) {
      IMP.previa = { nome: arq.name, erro: e.message || String(e) };
    }
    $("imp-previa").innerHTML = previaImp();
    $("imp-previa").scrollIntoView({ block: "nearest" });
  }
  async function salvarImportacao() {
    const p = IMP.previa;
    if (!p || !p.itens || !p.itens.length) return;
    const b = $("imp-salvar"); b.disabled = true; b.textContent = "Salvando…";
    const { data, error } = await E.sb.from("importacoes").insert({ nome: p.nome, linhas: p.itens.length }).select("id").single();
    if (error) { b.disabled = false; b.textContent = "Salvar e cruzar com as obras"; return falha(error, "Não foi possível salvar a importação"); }
    for (const bloco of emBlocosImp(p.itens, 500)) {
      const { error: e2 } = await E.sb.from("importacao_itens").insert(bloco.map((x) => ({ importacao_id: data.id, ...x })));
      if (e2) {
        await E.sb.from("importacoes").delete().eq("id", data.id);
        b.disabled = false; b.textContent = "Salvar e cruzar com as obras";
        return falha(e2, "Não foi possível salvar a planilha");
      }
    }
    IMP.previa = null;
    await carregarImportacoes();
    toast("Importação salva");
    await abrirImportacao(data.id);
  }
  async function excluirImportacao() {
    const atual = (IMP.lista || []).find((x) => x.id === IMP.atual);
    if (!atual || !confirm(`Excluir a importação “${atual.nome}”? A planilha guardada será apagada.`)) return;
    const { error } = await E.sb.from("importacoes").delete().eq("id", atual.id);
    if (error) return falha(error, "Não foi possível excluir");
    IMP.atual = null; IMP.res = [];
    await carregarImportacoes();
    toast("Importação excluída");
    if (IMP.lista.length) return abrirImportacao(IMP.lista[0].id);
    desenharImportacao();
  }
  // um cliente a partir de uma linha da planilha (abre o cadastro já preenchido)
  function clienteDaLinhaImp(linha) {
    const x = IMP.res.find((y) => String(y.it.linha) === String(linha)); if (!x) return;
    const it = x.it, cep = String(it.cep || "").replace(/\D/g, ""), nomeCno = x.emp && x.emp.nome && !/^CNPJ /i.test(x.emp.nome) ? x.emp.nome : "";
    cliDepois = () => { if (E.vista === "importacao") aplicarImp(); };
    abrirFormCliente(null, { cnpj: it.cnpj, razao_social: it.nome || nomeCno, tipo: "construtora", telefone: String(it.telefone || "").slice(0, 30),
      cep: cep.length === 8 ? cep : "", municipio: it.cidade || "", uf: ufDoCep(cep), contatos: it.contato ? [{ nome: String(it.contato).slice(0, 120) }] : null });
  }
  function abrirImpClientes() {
    const novos = IMP.filtrada.filter((x) => !cliDaLinha(x)), ja = IMP.filtrada.length - novos.length;
    if (!novos.length) return;
    const filtrou = IMP.filtrada.length !== IMP.res.length;
    $("impcli-texto").innerHTML = `<b>${nf.format(novos.length)} construtora${novos.length === 1 ? "" : "s"}</b> ${filtrou ? "da lista filtrada" : "da planilha"} vão virar clientes da empresa${ja
      ? `. ${nf.format(ja)} já ${ja === 1 ? "é cliente e fica" : "são clientes e ficam"} como está${ja === 1 ? "" : "o"}` : ""}.`;
    $("impcli-dono").innerHTML = E.perfis.filter((p) => p.ativo).map((p) => `<option value="${esc(p.id)}" ${p.id === E.eu.id ? "selected" : ""}>${esc(p.nome || p.email)}</option>`).join("");
    $("impcli-erro").hidden = true;
    $("dlg-impcli").showModal();
  }
  async function confirmarImpClientes() {
    const novos = IMP.filtrada.filter((x) => !cliDaLinha(x)), btn = $("impcli-ok");
    btn.disabled = true; btn.textContent = "Cadastrando…";
    const { data, error } = await E.sb.rpc("importar_clientes", { p_importacao: IMP.atual, p_linhas: novos.map((x) => x.it.linha), p_dono: $("impcli-dono").value || null });
    btn.disabled = false; btn.textContent = "Cadastrar clientes";
    if (error) { if (error.code !== "P0001") console.error(error); $("impcli-erro").textContent = msgBanco(error, "Não foi possível cadastrar. Tente de novo."); $("impcli-erro").hidden = false; return; }
    const r = (Array.isArray(data) ? data[0] : data) || { criados: 0, ja_eram: 0, sem_nome: 0 };
    $("dlg-impcli").close();
    await carregarClientes(); await carregarLigacoes(); renderAbas();
    if (E.vista === "importacao") desenharImportacao();
    toast(`${nf.format(r.criados)} cliente${r.criados === 1 ? " cadastrado" : "s cadastrados"}${r.sem_nome ? `. ${nf.format(r.sem_nome)} sem nome na planilha nem no CNO ficaram de fora` : ""}.`);
  }
  function baixarResultadoImp() {
    const cab = ["Prioridade", "Pontos", "Construtora", "CNPJ", "Cidade", "Situação na lista", "Último faturamento", "Representante", "Telefone", "Contato",
      "Código", "Obras novas (6 meses)", "Em andamento", "Ativas no total", "Cadastro mais recente", "Obra mais recente", "Motivo"];
    const cel = (v) => { let s = String(v ?? ""); if (/^[=+\-@]/.test(s)) s = "'" + s; return /[;"\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
    const linhas = IMP.filtrada.map((x) => [IMP_PRIO[x.prio], nf.format(x.pontos), x.nome, fmtCnpj(x.it.cnpj), titulo(x.it.cidade || ""), x.sit,
      x.it.ultimo_fat ? dataBR(x.it.ultimo_fat) : "", x.it.representante, x.it.telefone, x.it.contato, x.it.codigo, x.novas, x.andamento, x.obras.length,
      x.recente ? dataBR(x.recente.data_registro) : "", x.recente ? titulo(x.recente.nome || "") + " · " + titulo(x.recente.municipio || "") : "", x.motivo]);
    const csv = "\ufeff" + [cab, ...linhas].map((l) => l.map(cel).join(";")).join("\r\n");
    const atual = (IMP.lista || []).find((x) => x.id === IMP.atual);
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    a.download = `${(atual ? atual.nome : "importacao").replace(/\.xlsx$/i, "")} - prioridades.csv`;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  }
  // cliques e mudanças da área de importação; devolve true quando tratou o evento
  function cliqueImportacao(t) {
    if (t.closest("#imp-enviar")) { $("imp-arquivo").value = ""; $("imp-arquivo").click(); return true; }
    if (t.closest("#imp-salvar")) { salvarImportacao(); return true; }
    if (t.closest("#imp-cancelar")) { IMP.previa = null; $("imp-previa").innerHTML = ""; if (IMP.atual == null) desenharImportacao(); return true; }
    if (t.closest("#imp-excluir")) { excluirImportacao(); return true; }
    if (t.closest("#imp-baixar")) { baixarResultadoImp(); return true; }
    if (t.closest("#imp-clientes")) { abrirImpClientes(); return true; }
    const ic = t.closest("[data-imp-cliente]"); if (ic) { clienteDaLinhaImp(ic.dataset.impCliente); return true; }
    const ac = t.closest("[data-abrir-cliente]"); if (ac) { abrirCliente(ac.dataset.abrirCliente); return true; }
    if (t.id === "mais") { desenharMaisImp(); return true; }
    const k = t.closest("[data-imp-kpi]");
    if (k) {
      const f = (IMP.f = impFiltros()), v = k.dataset.impKpi;
      if (v === "alta" || v === "media") f.prio = v;
      if (v === "inativas") { f.prio = "alta"; f.situacao = (IMP.res.find((x) => /^inativ/.test(x.chaveSit)) || {}).chaveSit || ""; }
      desenharImportacao(); return true;
    }
    const ao = t.closest("[data-abrir-obra]"); if (ao) { abrirDetalhe(ao.dataset.abrirObra); return true; }
    const todas = t.closest("[data-imp-todas]");
    if (todas) {
      const x = IMP.filtrada.find((y) => String(y.it.linha) === todas.dataset.impTodas);
      if (x) todas.previousElementSibling.insertAdjacentHTML("beforeend", x.obras.slice(12).map(obraImp).join(""));
      todas.remove(); return true;
    }
    if (t.closest(".det-imp")) return true;
    const lin = t.closest(".linha-imp"); if (lin) { alternarDetalheImp(lin); return true; }
    return false;
  }
  function mudouImportacao(t) {
    if (t.id === "imp-arquivo") return escolherArquivo(t.files && t.files[0]);
    if (t.id === "imp-sel") return abrirImportacao(Number(t.value));
    const mapa = { "imp-prio": "prio", "imp-cidade": "cidade", "imp-sit": "situacao", "imp-rep": "rep", "imp-cli": "cli" };
    if (mapa[t.id]) { IMP.f[mapa[t.id]] = t.value; return aplicarImp(); }
    if (t.id === "imp-sonova") { IMP.f.soNova = t.checked; return aplicarImp(); }
  }

  // ------------------------------------------------------------ eventos da área principal
  const conteudo = $("conteudo");
  let tBusca;
  conteudo.addEventListener("input", (ev) => {
    if (ev.target.id === "c-busca") { filtrosClientes().busca = ev.target.value; clearTimeout(tBusca); tBusca = setTimeout(aplicarClientes, 180); return; }
    if (ev.target.id === "n-busca") { filtrosNeg().busca = ev.target.value; clearTimeout(tBusca); tBusca = setTimeout(aplicarNegocios, 180); return; }
    if (ev.target.id === "imp-busca") { IMP.f.busca = ev.target.value; clearTimeout(tBusca); tBusca = setTimeout(aplicarImp, 180); return; }
    if (ev.target.id === "f-busca") { E.filtros[E.vista].busca = ev.target.value; clearTimeout(tBusca); tBusca = setTimeout(E.vista === "construtoras" ? aplicarConstrutoras : aplicar, 180); }
  });
  conteudo.addEventListener("change", (ev) => {
    const t = ev.target, f = E.filtros[E.vista];
    const mapa = { "f-mun": "mun", "f-dest": "dest", "f-enc": "enc", "f-ordem": "ordem", "f-papel": "papel", "f-area": "area", "f-origem": "origem" };
    if (E.vista === "insights") return mudouInsights(t);
    if (E.vista === "importacao") return mudouImportacao(t);
    if (E.vista === "negocios") { const k = { "n-marca": "marca", "n-resp": "resp", "n-prev": "prev", "n-uf": "uf" }[t.id]; if (k) { filtrosNeg()[k] = t.value; aplicarNegocios(); } return; }
    if (E.vista === "clientes") { const fc = filtrosClientes(), k = { "c-tipo": "tipo", "c-dono": "dono", "c-ordem": "ordem" }[t.id]; if (k) { fc[k] = t.value; aplicarClientes(); } return; }
    if (t.id === "f-salvas") { f.salvas = t.checked; return E.vista === "construtoras" ? aplicarConstrutoras() : aplicar(); }
    if (t.id === "f-uf") { f.uf = t.value; f.mun = ""; return renderVista(); }
    if (mapa[t.id] && E.vista === "construtoras") { f[mapa[t.id]] = t.value; return aplicarConstrutoras(); }
    if (mapa[t.id]) { f[mapa[t.id]] = t.value; return aplicar(); }
    if (t.dataset.encaminhar && t.value) return encaminhar(t.dataset.encaminhar, t.value);
    if (t.dataset.proxima !== undefined && t.matches("[data-proxima]")) return salvarAcomp(t.dataset.proxima, { proxima_acao: t.value || null });
    if (t.dataset.papel) return alterarPerfil(t.dataset.papel, { papel: t.value });
    if (t.dataset.ativo) return alterarPerfil(t.dataset.ativo, { ativo: t.checked });
    if (t.dataset.marcaAtiva) return alternarMarca(t.dataset.marcaAtiva, t.checked);
  });
  conteudo.addEventListener("click", (ev) => {
    const t = ev.target;
    if (t.closest("[data-tirar-especial]")) { E.filtros[E.vista].especial = ""; return aplicar(); }
    if (E.vista === "insights" && cliqueInsights(t)) return;
    if (E.vista === "importacao" && cliqueImportacao(t)) return;
    if (E.vista === "negocios") {
      if (t.closest("[data-sem-negocio]")) return abrirListaObras("Obras em atendimento sem negócio", "Abra a obra e toque em “+ Novo negócio” para cada marca.", obrasSemNegocio());
      if (t.closest("[data-etapas]")) return abrirEtapas();
      const cn = t.closest(".card-n");
      if (cn) { if (!t.closest("[data-alca]") && Date.now() - ARR.solto > 350) abrirNegocio({ id: Number(cn.dataset.negocio) }); return; }
    }
    const chipJ = t.closest("[data-filtro-janela]"); if (chipJ) { E.filtros[E.vista].janela = chipJ.dataset.filtroJanela; return aplicar(); }
    const chipS = t.closest("[data-filtro-status]"); if (chipS) { E.filtros[E.vista].status = chipS.dataset.filtroStatus; return aplicar(); }
    const det = t.closest("[data-detalhe]"); if (det) return abrirDetalhe(det.dataset.detalhe);
    const est = t.closest("[data-estrela]"); if (est) return alternarSalva(est.dataset.estrela);
    if (t.closest("[data-tirar-sojanela]")) { E.filtros.construtoras.soJanela = false; return aplicarConstrutoras(); }
    const chipC = t.closest("[data-filtro-salvas]"); if (chipC) { E.filtros.construtoras.salvas = chipC.dataset.filtroSalvas === "1"; return aplicarConstrutoras(); }
    const emp = t.closest(".linha-emp"); if (emp && !t.closest("select, button, a, input, label")) return abrirEmpresa(emp.dataset.basico);
    const rem = t.closest("[data-remover]"); if (rem) return remover(rem.dataset.remover, rem.dataset.vendedor);
    const cop = t.closest("[data-copiar]"); if (cop) return copiar(cop);
    if (t.closest("[data-add-pessoa]")) return abrirPessoa();
    if (t.closest("[data-add-marca]")) return abrirMarca(null);
    if (t.closest("[data-add-cliente]")) return abrirFormCliente(null);
    const lc = t.closest(".linha-cli"); if (lc && !t.closest("a, button")) return abrirCliente(lc.dataset.cliente);
    const em = t.closest("[data-editar-marca]"); if (em && !em.disabled) return abrirMarca(em.dataset.editarMarca);
    const up = t.closest("[data-uf-pessoa]"); if (up && !up.disabled) return trocarUfPessoa(up.dataset.ufPessoa, up.dataset.uf);
    const ue = t.closest("[data-uf-empresa]"); if (ue) return trocarUfEmpresa(ue.dataset.ufEmpresa);
    const ns = t.closest("[data-nova-senha]"); if (ns) return novaSenha(ns.dataset.novaSenha);
    if (t.id === "mais") return E.vista === "construtoras" ? desenharMaisEmpresas() : desenharMais();
    const modo = t.closest("[data-modo]");
    if (modo) { E.modo = modo.dataset.modo; gravarModo(E.modo); return renderVista(); }
    const ord = t.closest("[data-ordenar]");
    if (ord) { E.filtros[E.vista].ordem = ord.dataset.ordenar; const s = $("f-ordem"); if (s) s.value = ord.dataset.ordenar; return E.vista === "construtoras" ? aplicarConstrutoras() : aplicar(); }
    const pe = t.closest("[data-pescar]"); if (pe) return abrirPescar(pe.dataset.pescar, "pescar");
    if (t.closest("[data-nova-rua]")) return abrirRua(null);
    const lin = t.closest(".linha-obra");
    if (lin && !t.closest("select, button, a, input, label")) return abrirDetalhe(lin.dataset.cno);
    const eq = t.closest("[data-eq]"); if (eq && E.eqGrupos) { const g = E.eqGrupos.get(eq.dataset.eq); if (g) return abrirListaObras(g.titulo, g.sub, g.obras); }
    const eqn = t.closest("[data-eq-neg]");
    if (eqn) {
      const fn = filtrosNeg(); Object.assign(fn, { resp: eqn.dataset.eqNeg, busca: "", marca: "", prev: "", uf: "" });
      E.negFoco = Number(eqn.dataset.etapaFoco) || null; location.hash = "#negocios"; return;
    }
  });
  conteudo.addEventListener("keydown", (ev) => {
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList && ev.target.classList.contains("card-n")) { ev.preventDefault(); return abrirNegocio({ id: Number(ev.target.dataset.negocio) }); }
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList && ev.target.classList.contains("linha-obra")) { ev.preventDefault(); abrirDetalhe(ev.target.dataset.cno); }
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList && ev.target.classList.contains("linha-cli")) { ev.preventDefault(); abrirCliente(ev.target.dataset.cliente); }
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList && ev.target.classList.contains("linha-emp")) { ev.preventDefault(); abrirEmpresa(ev.target.dataset.basico); }
    if ((ev.key === "Enter" || ev.key === " ") && ev.target.classList && ev.target.classList.contains("linha-imp")) { ev.preventDefault(); alternarDetalheImp(ev.target); }
  });
  // encaminhar e tirar também pelo painel de detalhes
  $("detalhe").addEventListener("change", async (ev) => {
    const t = ev.target;
    if (t.dataset.encaminhar && t.value) { await encaminhar(t.dataset.encaminhar, t.value); reabrir(); }
  });
  $("detalhe").addEventListener("click", async (ev) => {
    const r = ev.target.closest("[data-remover]");
    if (r) { await remover(r.dataset.remover, r.dataset.vendedor); return reabrir(); }
    const an = ev.target.closest("[data-abrir-negocio]"); if (an) return abrirNegocio({ id: Number(an.dataset.abrirNegocio) });
    const nn = ev.target.closest("[data-novo-negocio]"); if (nn) return abrirNegocio({ cno: nn.dataset.novoNegocio });
    const ab = ev.target.closest("[data-abrir-empresa]"); if (ab) return abrirEmpresa(ab.dataset.abrirEmpresa);
    const ao = ev.target.closest("[data-abrir-obra]"); if (ao && !ev.target.closest("select, input")) return abrirDetalhe(ao.dataset.abrirObra, ao.dataset.voltarLista ? "lista" : $("detalhe").dataset.basico || null);
    if (ev.target.closest("[data-voltar-lista]") && I.ultimaLista) { const l = I.ultimaLista; return abrirListaObras(l.titulo, l.sub, l.obras, l.dataDe); }
    const es = ev.target.closest("[data-estrela]"); if (es) return alternarSalva(es.dataset.estrela);
    const ac = ev.target.closest("[data-abrir-cliente]"); if (ac) return abrirCliente(ac.dataset.abrirCliente);
    const pe = ev.target.closest("[data-pescar]"); if (pe) return abrirPescar(pe.dataset.pescar, "pescar");
    const co = ev.target.closest("[data-cliente-obra]"); if (co) return abrirPescar(co.dataset.clienteObra, "cliente");
    const dv = ev.target.closest("[data-devolver]"); if (dv) return devolverObra(dv.dataset.devolver);
    const er = ev.target.closest("[data-editar-rua]"); if (er) return abrirRua(er.dataset.editarRua);
    const xr = ev.target.closest("[data-apagar-rua]"); if (xr) return apagarRua(xr.dataset.apagarRua);
    const jr = ev.target.closest("[data-juntar]"); if (jr) return juntarRua(jr.dataset.juntar, jr.dataset.com);
    const nc = ev.target.closest("[data-novo-cliente]");
    if (nc) return abrirFormCliente(null, { cnpj: cnpjDaConstrutora(nc.dataset.novoCliente), razao_social: /^CNPJ /.test(nc.dataset.nome || "") ? "" : titulo(nc.dataset.nome || ""), tipo: "construtora" });
    const ec = ev.target.closest("[data-editar-cliente]"); if (ec) return abrirFormCliente(ec.dataset.editarCliente);
    const tc = ev.target.closest("[data-transferir-cliente]"); if (tc) return transferirCliente(tc.dataset.transferirCliente);
    const xc = ev.target.closest("[data-excluir-cliente]"); if (xc) return excluirCliente(xc.dataset.excluirCliente);
  });
  // próxima ação também pode ser alterada dentro do painel de detalhes
  $("detalhe").addEventListener("change", (ev) => {
    const t = ev.target;
    if (t.matches("[data-proxima]")) salvarAcomp(t.dataset.proxima, { proxima_acao: t.value || null });
  });
  $("detalhe").addEventListener("close", () => {
    document.body.classList.remove("com-painel");
    const cno = $("detalhe").dataset.cno;
    if (cno) atualizarFicha(cno);
    const bas = $("detalhe").dataset.basico;
    if (bas) atualizarLinhaEmpresa(bas);
    marcarSelecionada(null);
  });
  document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && $("detalhe").open && !$("detalhe").matches(":modal")) $("detalhe").close(); });
  // ao virar o tablet com o painel aberto, troca entre lado a lado e sobreposto
  TELA_LARGA.addEventListener("change", () => { const d = $("detalhe"); if (d.open) { const c = d.dataset.cno, b = d.dataset.basico, v = d.dataset.voltar; d.close(); if (c) abrirDetalhe(c, v || null); else if (b) abrirEmpresa(b); } });
  window.addEventListener("resize", medirTopo);
  $("detalhe").addEventListener("click", (ev) => { const c = ev.target.closest("[data-copiar]"); if (c) copiar(c); });

  iniciar().catch((e) => { console.error(e); msg("Erro ao iniciar: " + (e.message || e)); });
})();
