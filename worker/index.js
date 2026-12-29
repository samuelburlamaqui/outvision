// Atende o que não é arquivo estático:
// - /config.js: entrega as chaves PÚBLICAS do Supabase, lidas das variáveis do Worker
//   (Settings > Variables and Secrets: SUPABASE_URL e SUPABASE_ANON_KEY);
// - /api/equipe/...: o diretor cadastra pessoas da empresa e gera senha provisória. Usa a chave
//   SECRETA do Supabase (segredo SUPABASE_SERVICE_KEY, guardado só no Cloudflare; nunca vai para o navegador);
// - qualquer outro endereço: devolve a página inicial do site.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === "/config.js") {
      const cfg = env.SUPABASE_URL && env.SUPABASE_ANON_KEY
        ? { supabaseUrl: baseSupabase(env), supabaseKey: String(env.SUPABASE_ANON_KEY).trim() }
        : null;
      return new Response(`window.RADAR_CONFIG = ${JSON.stringify(cfg)};\n`, {
        headers: { "content-type": "application/javascript; charset=utf-8", "cache-control": "no-store" },
      });
    }
    if (url.pathname.startsWith("/api/")) {
      try {
        return await api(request, env, url.pathname);
      } catch (e) {
        return json(502, { erro: "O servidor de login não respondeu. Tente de novo em instantes." });
      }
    }
    return env.ASSETS.fetch(new Request(new URL("/", url), request));
  },
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const EMAIL = /^[^\s@]{1,64}@[^\s@]{1,255}\.[^\s@]{2,}$/;

function baseSupabase(env) {
  return String(env.SUPABASE_URL || "").trim().replace(/\/(rest|auth)\/v1\/?$/, "").replace(/\/+$/, "");
}
function json(status, obj) {
  return new Response(JSON.stringify(obj), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
}

// senha provisória: 12 caracteres sem os que confundem (0/O, 1/l/I), com maiúscula, minúscula e número
function senhaProvisoria() {
  const M = "ABCDEFGHJKMNPQRSTUVWXYZ", m = "abcdefghijkmnpqrstuvwxyz", N = "23456789", T = M + m + N;
  const sorteio = (n) => { const v = new Uint32Array(n); crypto.getRandomValues(v); return [...v]; };
  for (;;) {
    const c = sorteio(12).map((x) => T[x % T.length]).join("");
    if (/[A-Z]/.test(c) && /[a-z]/.test(c) && /[0-9]/.test(c)) return c.match(/.{4}/g).join("-");
  }
}

async function api(request, env, caminho) {
  if (request.method !== "POST") return json(405, { erro: "Use POST." });
  const B = baseSupabase(env), publica = String(env.SUPABASE_ANON_KEY || "").trim(), secreta = String(env.SUPABASE_SERVICE_KEY || "").trim();
  if (!B || !publica || !secreta) {
    return json(503, { erro: "O cadastro de pessoas pelo site ainda não foi ativado: falta guardar a chave secreta do Supabase no Cloudflare." });
  }
  const token = (request.headers.get("authorization") || "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return json(401, { erro: "Entre de novo no sistema." });
  let corpo;
  try { corpo = await request.json(); } catch (e) { return json(400, { erro: "Pedido inválido." }); }
  if (!corpo || typeof corpo !== "object") return json(400, { erro: "Pedido inválido." });

  const comChave = { apikey: secreta, authorization: `Bearer ${secreta}`, "content-type": "application/json" };
  const sb = async (metodo, rota, corpoReq, cab) => {
    const r = await fetch(B + rota, { method: metodo, headers: cab || comChave, body: corpoReq === undefined ? undefined : JSON.stringify(corpoReq) });
    let dados = null;
    try { dados = await r.json(); } catch (e) { /* sem corpo */ }
    return { ok: r.ok, status: r.status, dados };
  };

  // quem está pedindo (com o login da própria pessoa: o banco confere conta, papel e se está ativa)
  const eu = await sb("POST", "/rest/v1/rpc/meu_acesso", {}, { apikey: publica, authorization: `Bearer ${token}`, "content-type": "application/json" });
  if (eu.status === 401 || eu.status === 403) return json(401, { erro: "Sua sessão expirou. Entre de novo no sistema." });
  if (!eu.ok) return json(502, { erro: "Não foi possível conferir o seu acesso. Tente de novo." });
  const quem = Array.isArray(eu.dados) ? eu.dados[0] : null;
  if (!quem || quem.papel !== "diretor") return json(403, { erro: "Só o diretor da empresa pode cadastrar pessoas e gerar senhas." });

  const vincular = (id, conta, papel, nome) => sb("POST", "/rest/v1/rpc/vincular_pessoa", { p_id: id, p_conta: conta, p_papel: papel, p_nome: nome });
  const perfilPor = async (campo, valor) => {
    const r = await sb("GET", `/rest/v1/perfis?${campo}=eq.${encodeURIComponent(valor)}&select=id,conta_id,papel,plataforma,nome,email`);
    return r.ok && Array.isArray(r.dados) ? r.dados[0] || null : undefined;
  };

  // ---- cadastrar pessoa
  if (caminho === "/api/equipe/pessoas") {
    const nome = String(corpo.nome || "").trim().replace(/\s+/g, " ");
    const email = String(corpo.email || "").trim().toLowerCase();
    const papel = corpo.papel === "diretor" ? "diretor" : "representante";
    if (nome.length < 2 || nome.length > 120) return json(400, { erro: "Escreva o nome da pessoa (de 2 a 120 letras)." });
    if (!EMAIL.test(email) || email.length > 254) return json(400, { erro: "Confira o e-mail." });
    // a empresa: a do diretor; só o admin da plataforma pode cadastrar em outra empresa
    let conta = quem.conta_id, contaNome = null;
    if (corpo.conta_id !== undefined && corpo.conta_id !== null && String(corpo.conta_id) !== String(quem.conta_id)) {
      if (!quem.plataforma) return json(403, { erro: "Você só pode cadastrar pessoas na sua empresa." });
      if (!/^\d{1,12}$/.test(String(corpo.conta_id))) return json(400, { erro: "Empresa inválida." });
      const c = await sb("GET", `/rest/v1/contas?id=eq.${String(corpo.conta_id)}&select=id,nome,situacao`);
      const ct = c.ok && Array.isArray(c.dados) ? c.dados[0] : undefined;
      if (ct === undefined && !c.ok) return json(502, { erro: "Não foi possível conferir a empresa. Tente de novo." });
      if (!ct) return json(404, { erro: "Empresa não encontrada." });
      if (ct.situacao !== "ativa") return json(409, { erro: "Esta empresa está suspensa." });
      conta = ct.id; contaNome = ct.nome;
    }
    const senha = senhaProvisoria();
    const criado = await sb("POST", "/auth/v1/admin/users", {
      email, password: senha, email_confirm: true,
      user_metadata: { nome, trocar_senha: true }, app_metadata: { conta_id: conta, papel },
    });
    let id = criado.ok && criado.dados ? criado.dados.id || (criado.dados.user && criado.dados.user.id) : null;
    if (!criado.ok) {
      const txt = JSON.stringify(criado.dados || {});
      if (!(criado.status === 422 || criado.status === 400) || !/exist|already|registered/i.test(txt)) {
        return json(502, { erro: "O Supabase não aceitou o cadastro. Tente de novo." });
      }
      // e-mail já tem login: se estiver sem empresa (criado por fora do site), passa a ser desta equipe
      const ja = await perfilPor("email", email);
      if (ja === undefined) return json(502, { erro: "Não foi possível conferir o e-mail. Tente de novo." });
      if (!ja) return json(409, { erro: "Este e-mail já tem login, mas não foi possível cadastrá-lo. Fale com o suporte." });
      if (ja.conta_id === conta) return json(409, { erro: "Esta pessoa já está na equipe. Se ela perdeu a senha, use “Nova senha” na linha dela." });
      if (ja.conta_id !== null || ja.plataforma) return json(409, { erro: "Este e-mail já tem acesso ao radar de obras. Use outro e-mail." });
      const r = await sb("PUT", `/auth/v1/admin/users/${ja.id}`, { password: senha, email_confirm: true, user_metadata: { nome, trocar_senha: true } });
      if (!r.ok) return json(502, { erro: "Não foi possível criar a senha provisória. Tente de novo." });
      id = ja.id;
    }
    if (!id || !UUID.test(id)) return json(502, { erro: "O Supabase não devolveu o login criado. Recarregue a página para conferir." });
    const v = await vincular(id, conta, papel, nome);
    if (!v.ok || v.dados !== true) return json(502, { erro: "O login foi criado, mas não entrou na equipe. Tente cadastrar de novo." });
    return json(201, contaNome ? { id, nome, email, papel, senha, empresa: contaNome } : { id, nome, email, papel, senha });
  }

  // ---- gerar nova senha provisória para um representante da equipe
  if (caminho === "/api/equipe/senha") {
    const id = String(corpo.id || "");
    if (!UUID.test(id)) return json(400, { erro: "Pessoa inválida." });
    if (id === quem.id) return json(400, { erro: "Para trocar a sua senha, use “Trocar senha” no seu nome." });
    const alvo = await perfilPor("id", id);
    if (alvo === undefined) return json(502, { erro: "Não foi possível conferir a pessoa. Tente de novo." });
    if (!alvo || alvo.conta_id !== quem.conta_id) return json(404, { erro: "Esta pessoa não está na sua equipe." });
    if (alvo.plataforma || alvo.papel !== "representante") return json(403, { erro: "Só é possível gerar senha nova para representantes." });
    const senha = senhaProvisoria();
    const r = await sb("PUT", `/auth/v1/admin/users/${id}`, { password: senha, user_metadata: { trocar_senha: true } });
    if (!r.ok) return json(502, { erro: "Não foi possível gerar a senha. Tente de novo." });
    return json(200, { id, nome: alvo.nome, email: alvo.email, senha });
  }

  return json(404, { erro: "Endereço desconhecido." });
}
