/**
 * API de participação do Plenário Paralelo (Cloudflare Pages Functions + D1).
 *
 * Privacidade (ADR-4): o banco guarda só um HMAC do e-mail verificado, nunca o e-mail, o nome ou o id do Google.
 * Votos individuais não saem daqui: a divisão do placar só aparece com 10 votos ou mais na proposição.
 * Segurança: cookie de sessão HttpOnly/Secure/SameSite=Lax; POST só com JSON e Origin do próprio site;
 * Turnstile no pedido de link por e-mail; links de uso único que expiram em 15 minutos.
 */

export interface Stmt {
  bind(...valores: unknown[]): Stmt;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  run(): Promise<unknown>;
}
export interface Banco { prepare(sql: string): Stmt }

export interface Ambiente {
  DB: Banco;
  ASSETS?: { fetch(req: Request | string): Promise<Response> };
  SEGREDO_HASH?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  TURNSTILE_SECRET?: string;
  EMAIL_API_TOKEN?: string;
  EMAIL_FROM?: string;
  CF_ACCOUNT_ID?: string;
  /** Caminho do abertas.json publicado com o site. */
  ABERTAS_URL?: string;
}

export const MINIMO_PLACAR = 10;
const COOKIE = "__Host-sessao";
const COOKIE_ESTADO = "__Host-oauth";
const DIAS_SESSAO = 30;
const MINUTOS_LINK = 15;
const LINKS_POR_HORA = 3;
const VOTOS = ["sim", "nao", "abstencao"] as const;

type Rede = typeof fetch;

export async function tratar(req: Request, env: Ambiente, rede: Rede = fetch, agora = new Date()): Promise<Response> {
  const url = new URL(req.url);
  const rota = url.pathname.replace(/^\/api/, "").replace(/\/$/, "") || "/";
  try {
    if (req.method === "POST" && !origemValida(req, url)) return json({ erro: "origem inválida" }, 403);
    switch (`${req.method} ${rota}`) {
      case "GET /config": return json(config(env));
      case "GET /eu": return await eu(req, env, agora);
      case "GET /entrar/google": return await googleIr(url, env);
      case "GET /entrar/google/volta": return await googleVolta(req, url, env, rede, agora);
      case "POST /entrar/email": return await emailPedir(req, url, env, rede, agora);
      case "GET /entrar/email/volta": return await emailVolta(url, env, agora);
      case "POST /sair": return await sair(req, env);
      case "POST /votar": return await votar(req, url, env, rede, agora);
      case "GET /placar": return await placar(env);
      default: return json({ erro: "rota não encontrada" }, 404);
    }
  } catch (e) {
    if (e instanceof ErroHttp) return json({ erro: e.message }, e.status);
    console.error(e);
    return json({ erro: "erro interno" }, 500);
  }
}

class ErroHttp extends Error {
  status: number;
  constructor(status: number, msg: string) { super(msg); this.status = status; }
}

function config(env: Ambiente) {
  return {
    google: Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET && env.SEGREDO_HASH),
    email: Boolean(env.EMAIL_API_TOKEN && env.EMAIL_FROM && env.CF_ACCOUNT_ID && env.SEGREDO_HASH && env.TURNSTILE_SECRET),
    turnstile: env.TURNSTILE_SITE_KEY ?? null,
    minimoPlacar: MINIMO_PLACAR,
  };
}

// ---------- sessão ----------

async function usuarioDaSessao(req: Request, env: Ambiente, agora: Date): Promise<string | null> {
  const token = lerCookie(req, COOKIE);
  if (!token) return null;
  const s = await env.DB.prepare("SELECT usuario_id, expira_em FROM sessoes WHERE token_hash = ?")
    .bind(await sha256(token)).first<{ usuario_id: string; expira_em: string }>();
  if (!s || s.expira_em < agora.toISOString()) return null;
  return s.usuario_id;
}

async function eu(req: Request, env: Ambiente, agora: Date) {
  const id = await usuarioDaSessao(req, env, agora);
  if (!id) return json({ logado: false, votos: {} });
  const { results } = await env.DB.prepare("SELECT proposicao, voto FROM votos WHERE usuario_id = ?").bind(id)
    .all<{ proposicao: string; voto: string }>();
  return json({ logado: true, votos: Object.fromEntries(results.map((v) => [v.proposicao, v.voto])) });
}

async function entrar(env: Ambiente, identidade: string, metodo: string, agora: Date, destino: string): Promise<Response> {
  let u = await env.DB.prepare("SELECT id FROM usuarios WHERE identidade = ?").bind(identidade).first<{ id: string }>();
  if (!u) {
    u = { id: aleatorio(16) };
    await env.DB.prepare("INSERT INTO usuarios (id, identidade, metodo, criado_em) VALUES (?, ?, ?, ?)")
      .bind(u.id, identidade, metodo, agora.toISOString()).run();
  }
  const token = aleatorio(32);
  const expira = new Date(agora.getTime() + DIAS_SESSAO * 864e5);
  await env.DB.prepare("INSERT INTO sessoes (token_hash, usuario_id, expira_em) VALUES (?, ?, ?)")
    .bind(await sha256(token), u.id, expira.toISOString()).run();
  await env.DB.prepare("DELETE FROM sessoes WHERE expira_em < ?").bind(agora.toISOString()).run();
  const h = new Headers({ Location: destino });
  h.append("Set-Cookie", cookie(COOKIE, token, DIAS_SESSAO * 86400));
  h.append("Set-Cookie", cookie(COOKIE_ESTADO, "", 0));
  return new Response(null, { status: 302, headers: h });
}

async function sair(req: Request, env: Ambiente) {
  const token = lerCookie(req, COOKIE);
  if (token) await env.DB.prepare("DELETE FROM sessoes WHERE token_hash = ?").bind(await sha256(token)).run();
  return json({ ok: true }, 200, { "Set-Cookie": cookie(COOKIE, "", 0) });
}

// ---------- Google (OpenID Connect, fluxo de código) ----------

async function googleIr(url: URL, env: Ambiente) {
  if (!config(env).google) throw new ErroHttp(503, "login com Google ainda não configurado");
  const estado = aleatorio(16);
  const p = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: `${url.origin}/api/entrar/google/volta`,
    response_type: "code", scope: "openid email", state: estado, prompt: "select_account",
  });
  return new Response(null, {
    status: 302,
    headers: { Location: `https://accounts.google.com/o/oauth2/v2/auth?${p}`, "Set-Cookie": cookie(COOKIE_ESTADO, estado, 600) },
  });
}

async function googleVolta(req: Request, url: URL, env: Ambiente, rede: Rede, agora: Date) {
  if (!config(env).google) throw new ErroHttp(503, "login com Google ainda não configurado");
  const estado = url.searchParams.get("state");
  const codigo = url.searchParams.get("code");
  if (!estado || !codigo || estado !== lerCookie(req, COOKIE_ESTADO)) throw new ErroHttp(400, "login expirado; tente de novo");
  const r = await rede("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code: codigo, client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!,
      redirect_uri: `${url.origin}/api/entrar/google/volta`, grant_type: "authorization_code",
    }),
  });
  if (!r.ok) throw new ErroHttp(502, "o Google recusou o login");
  const { id_token } = (await r.json()) as { id_token?: string };
  // O id_token veio direto do Google por TLS, então a assinatura não precisa ser conferida (OIDC Core 3.1.3.7);
  // ainda assim confere emissor, audiência, validade e e-mail verificado.
  const c = lerJwt(id_token ?? "");
  if (!["https://accounts.google.com", "accounts.google.com"].includes(String(c.iss))
      || c.aud !== env.GOOGLE_CLIENT_ID || Number(c.exp) * 1000 < agora.getTime()
      || c.email_verified !== true || typeof c.email !== "string")
    throw new ErroHttp(400, "conta do Google sem e-mail verificado");
  return entrar(env, await identidadeEmail(env, c.email), "google", agora, "/?entrou=1");
}

// ---------- link por e-mail ----------

async function emailPedir(req: Request, url: URL, env: Ambiente, rede: Rede, agora: Date) {
  if (!config(env).email) throw new ErroHttp(503, "login por e-mail ainda não configurado");
  const corpo = await lerJson<{ email?: string; turnstile?: string }>(req);
  const email = (corpo.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email)) throw new ErroHttp(400, "e-mail inválido");

  const ts = await rede("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET!, response: corpo.turnstile ?? "", remoteip: req.headers.get("CF-Connecting-IP") ?? "" }),
  });
  if (!ts.ok || !((await ts.json()) as { success?: boolean }).success) throw new ErroHttp(400, "confirmação anti-robô falhou");

  const identidade = await identidadeEmail(env, email);
  const umaHora = new Date(agora.getTime() - 3600e3).toISOString();
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM links_email WHERE identidade = ? AND criado_em > ?")
    .bind(identidade, umaHora).first<{ n: number }>();
  if ((n?.n ?? 0) >= LINKS_POR_HORA) throw new ErroHttp(429, "muitos pedidos; espere uma hora");

  const token = aleatorio(32);
  await env.DB.prepare("INSERT INTO links_email (token_hash, identidade, expira_em, usado, criado_em) VALUES (?, ?, ?, 0, ?)")
    .bind(await sha256(token), identidade, new Date(agora.getTime() + MINUTOS_LINK * 60e3).toISOString(), agora.toISOString()).run();
  await env.DB.prepare("DELETE FROM links_email WHERE criado_em < ?").bind(new Date(agora.getTime() - 864e5).toISOString()).run();

  const link = `${url.origin}/api/entrar/email/volta?t=${token}`;
  const envio = await rede(`https://api.cloudflare.com/client/v4/accounts/${env.CF_ACCOUNT_ID}/email/sending/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${env.EMAIL_API_TOKEN}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      to: email, from: env.EMAIL_FROM, subject: "Seu link para entrar no Plenário Paralelo",
      text: `Para entrar, abra este link nos próximos ${MINUTOS_LINK} minutos:\n\n${link}\n\nSe não foi você que pediu, ignore este e-mail.`,
      html: `<p>Para entrar no Plenário Paralelo, clique no link abaixo nos próximos ${MINUTOS_LINK} minutos:</p>` +
            `<p><a href="${link}">Entrar no Plenário Paralelo</a></p><p>Se não foi você que pediu, ignore este e-mail.</p>`,
    }),
  });
  if (!envio.ok) throw new ErroHttp(502, "não foi possível enviar o e-mail agora");
  // O e-mail usado só existe na memória desta requisição: no banco fica o HMAC.
  return json({ ok: true });
}

async function emailVolta(url: URL, env: Ambiente, agora: Date) {
  const token = url.searchParams.get("t") ?? "";
  const h = await sha256(token);
  const l = await env.DB.prepare("SELECT identidade, expira_em, usado FROM links_email WHERE token_hash = ?").bind(h)
    .first<{ identidade: string; expira_em: string; usado: number }>();
  if (!l || l.usado || l.expira_em < agora.toISOString())
    return new Response(null, { status: 302, headers: { Location: "/?entrou=expirado" } });
  await env.DB.prepare("UPDATE links_email SET usado = 1 WHERE token_hash = ?").bind(h).run();
  return entrar(env, l.identidade, "email", agora, "/?entrou=1");
}

// ---------- votos ----------

interface Aberta { id: string; estado: string }

async function abertas(req: Request, url: URL, env: Ambiente, rede: Rede): Promise<Aberta[]> {
  const alvo = new URL(env.ABERTAS_URL ?? "/resultados/abertas.json", url.origin).toString();
  const r = env.ASSETS ? await env.ASSETS.fetch(alvo) : await rede(alvo);
  if (!r.ok) throw new ErroHttp(503, "lista de proposições em votação indisponível");
  return (await r.json()) as Aberta[];
}

async function votar(req: Request, url: URL, env: Ambiente, rede: Rede, agora: Date) {
  const id = await usuarioDaSessao(req, env, agora);
  if (!id) throw new ErroHttp(401, "entre para votar");
  const { proposicao, voto } = await lerJson<{ proposicao?: string; voto?: string }>(req);
  if (!proposicao || !VOTOS.includes(voto as (typeof VOTOS)[number])) throw new ErroHttp(400, "voto inválido");
  const a = (await abertas(req, url, env, rede)).find((x) => x.id === proposicao);
  if (!a || a.estado !== "aberta") throw new ErroHttp(409, "esta proposição não está em votação");
  await env.DB.prepare(
    "INSERT INTO votos (usuario_id, proposicao, voto, atualizado_em) VALUES (?, ?, ?, ?) " +
    "ON CONFLICT (usuario_id, proposicao) DO UPDATE SET voto = excluded.voto, atualizado_em = excluded.atualizado_em")
    .bind(id, proposicao, voto, agora.toISOString()).run();
  return json({ ok: true, voto });
}

/**
 * Placar público. Com MINIMO_PLACAR votos ou mais na proposição, sai a divisão sim/não/abstenção; abaixo disso,
 * só a quantidade de votos (para o site dizer quantos faltam), nunca como votaram. "participantes" conta as
 * pessoas que já votaram em alguma proposição, para o aviso de base pequena.
 */
async function placar(env: Ambiente) {
  const { results } = await env.DB.prepare(
    "SELECT proposicao, SUM(voto = 'sim') AS sim, SUM(voto = 'nao') AS nao, SUM(voto = 'abstencao') AS abstencao, COUNT(*) AS total " +
    "FROM votos GROUP BY proposicao")
    .all<{ proposicao: string; sim: number; nao: number; abstencao: number; total: number }>();
  const pessoas = await env.DB.prepare("SELECT COUNT(DISTINCT usuario_id) AS n FROM votos").first<{ n: number }>();
  const proposicoes = Object.fromEntries(results.map((r) => [r.proposicao, r.total >= MINIMO_PLACAR
    ? { sim: r.sim, nao: r.nao, abstencao: r.abstencao, total: r.total }
    : { total: r.total }]));
  return json({ minimo: MINIMO_PLACAR, participantes: pessoas?.n ?? 0, proposicoes }, 200, { "Cache-Control": "public, max-age=60" });
}

// ---------- utilidades ----------

function origemValida(req: Request, url: URL) {
  return req.headers.get("Origin") === url.origin && (req.headers.get("Content-Type") ?? "").startsWith("application/json");
}

async function lerJson<T>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new ErroHttp(400, "corpo inválido"); }
}

function json(dados: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(dados), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

function cookie(nome: string, valor: string, maxAge: number) {
  return `${nome}=${valor}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}

function lerCookie(req: Request, nome: string): string | null {
  for (const p of (req.headers.get("Cookie") ?? "").split(";")) {
    const [k, ...v] = p.trim().split("=");
    if (k === nome) return v.join("=") || null;
  }
  return null;
}

function aleatorio(bytes: number) {
  const b = crypto.getRandomValues(new Uint8Array(bytes));
  return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
}

async function sha256(s: string) {
  const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function identidadeEmail(env: Ambiente, email: string) {
  if (!env.SEGREDO_HASH) throw new ErroHttp(503, "servidor sem SEGREDO_HASH");
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.SEGREDO_HASH), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("email:" + email.trim().toLowerCase()));
  return [...new Uint8Array(s)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

function lerJwt(t: string): Record<string, unknown> {
  const p = t.split(".")[1];
  if (!p) throw new ErroHttp(400, "resposta do Google inválida");
  const b64 = p.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(p.length / 4) * 4, "=");
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0))));
}
