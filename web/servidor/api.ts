/**
 * API de participação do Plenário Paralelo (Cloudflare Pages Functions + D1).
 *
 * Privacidade (ADR-4): o banco guarda só um HMAC do e-mail verificado, nunca o e-mail, o nome ou o id do Google.
 * Votos individuais não saem daqui: a divisão do placar só aparece com 10 votos ou mais na proposição.
 * Segurança: cookie de sessão HttpOnly/Secure/SameSite=Lax; POST só com JSON e Origin do próprio site;
 * Turnstile no pedido de link por e-mail; links de uso único que expiram em 15 minutos.
 */
import { CONSULTA_DIAS, detectarPicos, semODia, type VotosDia } from "./pico.ts";
import { EIXOS } from "../src/sim/eixos.ts";
import { descartavel } from "./descartaveis.ts";
import { VERSAO_MATRIZES } from "../src/sim/matrizes.ts";
import { VERSAO_CONHECIMENTO } from "../src/sim/conhecimento.ts";
import { AREAS } from "../src/sim/areas.ts";
import { endpointValido, MAX_INSCRICOES, validarInscricao, validarPreferencias } from "./notificacoes.ts";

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
  /** Chave pública VAPID dos avisos de quem segue parlamentares (a privada fica só na rodada diária). */
  VAPID_PUBLIC_KEY?: string;
  /** Caminho do abertas.json publicado com o site. */
  ABERTAS_URL?: string;
}

export const MINIMO_PLACAR = 10;
const COOKIE = "__Host-sessao";
const COOKIE_ESTADO = "__Host-oauth";
const DIAS_SESSAO = 30;
const MINUTOS_LINK = 15;
const LINKS_POR_HORA = 3;
/** Contas novas por IP em 24 horas (ADR-8). Folgado porque operadoras móveis põem muita gente atrás do mesmo IP. */
export const CONTAS_POR_IP_DIA = 5;
const VOTOS = ["sim", "nao", "abstencao"] as const;
/** Versão do teste de eixos; se as afirmações mudarem, sobe e quem tem perfil antigo refaz. */
export const VERSAO_TESTE = 1;
export const OPCOES_PERFIL = {
  uf: ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"],
  faixa_etaria: ["16_29", "30_44", "45_59", "60_mais"],
  escolaridade: ["ate_fundamental", "medio", "superior"],
  renda: ["ate_meio", "meio_a_1", "1_a_2", "2_a_5", "mais_5", "nao_sei"],
} as const;
/** Área de atuação ou formação (src/sim/areas.ts e config/tecnocracia.yaml). Opcional: perfis antigos não têm. */
export const AREAS_PERFIL = AREAS.map(([id]) => id);
type CampoPerfil = keyof typeof OPCOES_PERFIL;
export const FAIXAS_RACIOCINIO = ["inicial", "intermediaria", "avancada"] as const;

type Rede = typeof fetch;
interface Contexto { req: Request; url: URL; env: Ambiente; rede: Rede; agora: Date }

/**
 * As rotas da API, numa tabela (método, caminho, função). O VVPost lê esta tabela do código e confere contra o
 * catálogo (connectors/plenario-api.connector.vvpost.json): rota nova sem documentação vira aviso no lint.
 */
const ROTAS: [string, string, (c: Contexto) => Response | Promise<Response>][] = [
  ["GET", "/api/config", (c) => json(config(c.env))],
  ["GET", "/api/eu", (c) => eu(c.req, c.env, c.agora)],
  ["GET", "/api/meus-dados", (c) => meusDados(c.req, c.env, c.agora)],
  ["GET", "/api/entrar/google", (c) => googleIr(c.url, c.env)],
  ["GET", "/api/entrar/google/volta", (c) => googleVolta(c.req, c.url, c.env, c.rede, c.agora)],
  ["POST", "/api/entrar/email", (c) => emailPedir(c.req, c.url, c.env, c.rede, c.agora)],
  ["GET", "/api/entrar/email/volta", (c) => emailVolta(c.req, c.url, c.env, c.agora)],
  ["POST", "/api/sair", (c) => sair(c.req, c.env)],
  ["POST", "/api/votar", (c) => votar(c.req, c.url, c.env, c.rede, c.agora)],
  ["POST", "/api/perfil", (c) => gravarPerfil(c.req, c.env, c.agora)],
  ["POST", "/api/apagar", (c) => apagar(c.req, c.env, c.agora)],
  ["GET", "/api/placar", (c) => placar(c.env)],
  ["GET", "/api/seguindo", (c) => lerSeguindo(c.req, c.env, c.agora)],
  ["POST", "/api/seguindo", (c) => gravarSeguindo(c.req, c.env, c.agora)],
  ["POST", "/api/notificacoes", (c) => inscreverPush(c.req, c.env, c.agora)],
  ["POST", "/api/notificacoes/cancelar", (c) => cancelarPush(c.req, c.env)],
];

export async function tratar(req: Request, env: Ambiente, rede: Rede = fetch, agora = new Date()): Promise<Response> {
  const url = new URL(req.url);
  const caminho = url.pathname.replace(/\/$/, "") || "/";
  try {
    if (req.method === "POST" && !origemValida(req, url)) return json({ erro: "origem inválida" }, 403);
    const achada = ROTAS.find(([metodo, rota]) => metodo === req.method && rota === caminho);
    if (!achada) return json({ erro: "rota não encontrada" }, 404);
    return await achada[2]({ req, url, env, rede, agora });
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
    push: env.VAPID_PUBLIC_KEY || null,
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
  if (!id) return json({ logado: false, votos: {}, perfil: null });
  const { results } = await env.DB.prepare("SELECT proposicao, voto FROM votos WHERE usuario_id = ?").bind(id)
    .all<{ proposicao: string; voto: string }>();
  return json({ logado: true, votos: Object.fromEntries(results.map((v) => [v.proposicao, v.voto])), perfil: await situacaoPerfil(env, id) });
}

async function entrar(req: Request, env: Ambiente, identidade: string, metodo: string, agora: Date, destino: string): Promise<Response> {
  let u = await env.DB.prepare("SELECT id FROM usuarios WHERE identidade = ?").bind(identidade).first<{ id: string }>();
  if (!u) {
    if (!(await contaNovaPermitida(req, env, agora))) return new Response(null, { status: 302, headers: { Location: "/?entrou=limite" } });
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

/**
 * Limite de contas novas por IP (ADR-8): conta e registra um HMAC do IP com o dia como sal. Sem IP (testes, rede
 * local) não limita. Nunca guarda o IP nem liga o registro à conta criada.
 */
async function contaNovaPermitida(req: Request, env: Ambiente, agora: Date): Promise<boolean> {
  const ip = req.headers.get("CF-Connecting-IP");
  if (!ip || !env.SEGREDO_HASH) return true;
  const ipHash = await hmac(env.SEGREDO_HASH, `ip:${agora.toISOString().slice(0, 10)}:${ip}`);
  const ontem = new Date(agora.getTime() - 864e5).toISOString();
  try {
    await env.DB.prepare("DELETE FROM contas_por_ip WHERE criado_em < ?").bind(ontem).run();
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM contas_por_ip WHERE ip_hash = ?").bind(ipHash).first<{ n: number }>();
    if ((n?.n ?? 0) >= CONTAS_POR_IP_DIA) return false;
    await env.DB.prepare("INSERT INTO contas_por_ip (ip_hash, criado_em) VALUES (?, ?)").bind(ipHash, agora.toISOString()).run();
  } catch (e) {
    // Sem a tabela (migração 0006 ainda não aplicada), o login segue: o limite é uma barreira a mais, não a única.
    console.error("limite por IP indisponível", e);
  }
  return true;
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
  return entrar(req, env, await identidadeMigrada(env, c.email), "google", agora, "/?entrou=1");
}

// ---------- link por e-mail ----------

async function emailPedir(req: Request, url: URL, env: Ambiente, rede: Rede, agora: Date) {
  if (!config(env).email) throw new ErroHttp(503, "login por e-mail ainda não configurado");
  const corpo = await lerJson<{ email?: string; turnstile?: string }>(req);
  const email = (corpo.email ?? "").trim().toLowerCase();
  if (!/^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/.test(email)) throw new ErroHttp(400, "e-mail inválido");
  if (descartavel(email)) throw new ErroHttp(400, "e-mail temporário não vale aqui: use um endereço seu (ADR-8)");

  const ts = await rede("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ secret: env.TURNSTILE_SECRET!, response: corpo.turnstile ?? "", remoteip: req.headers.get("CF-Connecting-IP") ?? "" }),
  });
  if (!ts.ok || !((await ts.json()) as { success?: boolean }).success) throw new ErroHttp(400, "confirmação anti-robô falhou");

  const identidade = await identidadeMigrada(env, email);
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

async function emailVolta(req: Request, url: URL, env: Ambiente, agora: Date) {
  const token = url.searchParams.get("t") ?? "";
  const h = await sha256(token);
  // Confere e gasta o link num comando só: dois cliques ao mesmo tempo no mesmo link não abrem duas sessões.
  const l = await env.DB.prepare("UPDATE links_email SET usado = 1 WHERE token_hash = ? AND usado = 0 AND expira_em >= ? RETURNING identidade")
    .bind(h, agora.toISOString()).first<{ identidade: string }>();
  if (!l) return new Response(null, { status: 302, headers: { Location: "/?entrou=expirado" } });
  return entrar(req, env, l.identidade, "email", agora, "/?entrou=1");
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
  // A trava fica aqui, não só no botão: sem perfil mínimo (aceite, dados e teste de eixos na versão atual), o voto não entra.
  const situacao = await situacaoPerfil(env, id);
  if (situacao.falta.length) return json({ erro: "complete seu perfil para votar", falta: situacao.falta }, 403);
  if (!proposicao || !VOTOS.includes(voto as (typeof VOTOS)[number])) throw new ErroHttp(400, "voto inválido");
  const a = (await abertas(req, url, env, rede)).find((x) => x.id === proposicao);
  if (!a || a.estado !== "aberta") throw new ErroHttp(409, "esta proposição não está em votação");
  await env.DB.prepare(
    "INSERT INTO votos (usuario_id, proposicao, voto, atualizado_em) VALUES (?, ?, ?, ?) " +
    "ON CONFLICT (usuario_id, proposicao) DO UPDATE SET voto = excluded.voto, atualizado_em = excluded.atualizado_em")
    .bind(id, proposicao, voto, agora.toISOString()).run();
  return json({ ok: true, voto });
}

// ---------- perfil (ADR-9) ----------

/**
 * O que falta para votar: "consentimento", "dados" ou "teste" (eixos ausente ou em versão antiga). Matrizes e
 * conhecimento não travam o voto: vêm em "extras" quando faltam, e sem eles o voto entra nas sociedades
 * ponderadas com o peso mínimo (ADR-9).
 */
/**
 * Tudo o que o servidor guarda da pessoa logada (direito de acesso, LGPD art. 18): a conta sem a identidade (o HMAC
 * não identifica ninguém e não serve à pessoa), o perfil em faixas e os votos. Só para a própria sessão.
 */
async function meusDados(req: Request, env: Ambiente, agora: Date) {
  const id = await usuarioDaSessao(req, env, agora);
  if (!id) throw new ErroHttp(401, "entre para ver seus dados");
  const conta = await env.DB.prepare("SELECT metodo, criado_em FROM usuarios WHERE id = ?").bind(id).first<{ metodo: string; criado_em: string }>();
  const p = await env.DB.prepare("SELECT uf, faixa_etaria, escolaridade, renda, area, eixos, versao_teste, raciocinio, versao_matrizes, " +
    "conhecimento, versao_conhecimento, consentimento_em, atualizado_em FROM perfis WHERE usuario_id = ?").bind(id).first<Record<string, unknown>>();
  const { results } = await env.DB.prepare("SELECT proposicao, voto, atualizado_em FROM votos WHERE usuario_id = ? ORDER BY atualizado_em DESC")
    .bind(id).all<{ proposicao: string; voto: string; atualizado_em: string }>();
  const seg = await preferencias(env, id);
  const avisos = await env.DB.prepare("SELECT COUNT(*) AS n FROM inscricoes_push WHERE usuario_id = ?").bind(id).first<{ n: number }>();
  return json({
    conta: { metodo: conta?.metodo ?? null, criadoEm: conta?.criado_em ?? null },
    perfil: p ? { ...p, eixos: JSON.parse(String(p.eixos)) } : null,
    votos: results.map((v) => ({ proposicao: v.proposicao, voto: v.voto, atualizadoEm: v.atualizado_em })),
    seguindo: { parlamentares: seg.seguindo, tipos: seg.tipos, aparelhosComAvisos: avisos?.n ?? 0, atualizadoEm: seg.atualizadoEm },
  });
}

async function situacaoPerfil(env: Ambiente, id: string) {
  const p = await env.DB.prepare("SELECT versao_teste, raciocinio, versao_matrizes, conhecimento, versao_conhecimento FROM perfis WHERE usuario_id = ?").bind(id)
    .first<{ versao_teste: number; raciocinio: string | null; versao_matrizes: number | null; conhecimento: string | null; versao_conhecimento: number | null }>();
  const falta = !p ? ["consentimento", "dados", "teste"] : p.versao_teste < VERSAO_TESTE ? ["teste"] : [];
  const extras = [
    ...(!p?.raciocinio || (p.versao_matrizes ?? 0) < VERSAO_MATRIZES ? ["matrizes"] : []),
    ...(!p?.conhecimento || (p.versao_conhecimento ?? 0) < VERSAO_CONHECIMENTO ? ["conhecimento"] : []),
  ];
  return { completo: falta.length === 0, falta, extras, versaoTeste: VERSAO_TESTE, versaoMatrizes: VERSAO_MATRIZES, versaoConhecimento: VERSAO_CONHECIMENTO };
}

async function gravarPerfil(req: Request, env: Ambiente, agora: Date) {
  const id = await usuarioDaSessao(req, env, agora);
  if (!id) throw new ErroHttp(401, "entre para continuar");
  const b = await lerJson<Record<string, unknown>>(req);
  if (b.consentimento !== true) throw new ErroHttp(400, "sem o seu consentimento o perfil não é guardado");
  for (const campo of Object.keys(OPCOES_PERFIL) as CampoPerfil[])
    if (!(OPCOES_PERFIL[campo] as readonly string[]).includes(String(b[campo]))) throw new ErroHttp(400, `campo inválido: ${campo}`);
  if (b.versao_teste !== VERSAO_TESTE) throw new ErroHttp(400, "teste em versão antiga: refaça o teste");
  // Matrizes e conhecimento são opcionais; quando vêm, valem só na versão atual e numa faixa conhecida.
  const vazio = (v: unknown) => v === undefined || v === null || v === "";
  const raciocinio = vazio(b.raciocinio) ? null : String(b.raciocinio);
  if (raciocinio !== null) {
    if (b.versao_matrizes !== VERSAO_MATRIZES) throw new ErroHttp(400, "teste de matrizes em versão antiga: refaça o teste");
    if (!(FAIXAS_RACIOCINIO as readonly string[]).includes(raciocinio)) throw new ErroHttp(400, "faixa de raciocínio inválida");
  }
  const conhecimento = vazio(b.conhecimento) ? null : String(b.conhecimento);
  if (conhecimento !== null) {
    if (b.versao_conhecimento !== VERSAO_CONHECIMENTO) throw new ErroHttp(400, "teste de conhecimento em versão antiga: refaça o teste");
    if (!(FAIXAS_RACIOCINIO as readonly string[]).includes(conhecimento)) throw new ErroHttp(400, "faixa de conhecimento inválida");
  }
  const area = b.area === undefined || b.area === null || b.area === "" ? null : String(b.area);
  if (area !== null && !AREAS_PERFIL.includes(area)) throw new ErroHttp(400, "campo inválido: area");
  // Só a faixa de cada eixo (3 opções), nunca as respostas nem o score.
  const eixos = (b.eixos ?? {}) as Record<string, unknown>;
  const limpo: Record<string, string> = {};
  for (const e of EIXOS) {
    const f = String(eixos[e.id] ?? "");
    if (!(e.faixas as readonly string[]).includes(f)) throw new ErroHttp(400, `faixa inválida no eixo ${e.id}`);
    limpo[e.id] = f;
  }
  const t = agora.toISOString();
  await env.DB.prepare(
    "INSERT INTO perfis (usuario_id, uf, faixa_etaria, escolaridade, renda, eixos, versao_teste, raciocinio, versao_matrizes, conhecimento, versao_conhecimento, area, consentimento_em, atualizado_em) " +
    "VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (usuario_id) DO UPDATE SET uf = excluded.uf, faixa_etaria = excluded.faixa_etaria, area = excluded.area, " +
    "escolaridade = excluded.escolaridade, renda = excluded.renda, eixos = excluded.eixos, versao_teste = excluded.versao_teste, " +
    // Sem faixa nova, a que já estava guardada fica (quem atualiza os dados não perde os testes).
    "raciocinio = COALESCE(excluded.raciocinio, raciocinio), versao_matrizes = CASE WHEN excluded.raciocinio IS NULL THEN versao_matrizes ELSE excluded.versao_matrizes END, " +
    "conhecimento = COALESCE(excluded.conhecimento, conhecimento), versao_conhecimento = CASE WHEN excluded.conhecimento IS NULL THEN versao_conhecimento ELSE excluded.versao_conhecimento END, " +
    "consentimento_em = excluded.consentimento_em, atualizado_em = excluded.atualizado_em")
    .bind(id, b.uf, b.faixa_etaria, b.escolaridade, b.renda, JSON.stringify(limpo), VERSAO_TESTE, raciocinio, raciocinio === null ? null : VERSAO_MATRIZES, conhecimento, conhecimento === null ? null : VERSAO_CONHECIMENTO, area, t, t).run();
  return json({ ok: true, perfil: await situacaoPerfil(env, id) });
}

/** Apaga o perfil e os votos (e, com conta=true, a conta e as sessões). Não tem volta. */
async function apagar(req: Request, env: Ambiente, agora: Date) {
  const id = await usuarioDaSessao(req, env, agora);
  if (!id) throw new ErroHttp(401, "entre para continuar");
  const { conta } = await lerJson<{ conta?: boolean }>(req);
  await env.DB.prepare("DELETE FROM perfis WHERE usuario_id = ?").bind(id).run();
  await env.DB.prepare("DELETE FROM votos WHERE usuario_id = ?").bind(id).run();
  if (conta) {
    // quem a pessoa segue e os avisos ligados à conta vão junto com ela
    await env.DB.prepare("DELETE FROM seguindo_conta WHERE usuario_id = ?").bind(id).run();
    await env.DB.prepare("DELETE FROM inscricoes_push WHERE usuario_id = ?").bind(id).run();
    await env.DB.prepare("DELETE FROM sessoes WHERE usuario_id = ?").bind(id).run();
    await env.DB.prepare("DELETE FROM usuarios WHERE id = ?").bind(id).run();
    return json({ ok: true, conta: true }, 200, { "Set-Cookie": cookie(COOKIE, "", 0) });
  }
  return json({ ok: true, conta: false });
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
  // Pico anômalo (ADR-8): o placar sai também sem os votos do dia do pico.
  const hoje = new Date().toISOString().slice(0, 10);
  const desde = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const { results: dias } = await env.DB.prepare(CONSULTA_DIAS).bind(desde).all<VotosDia>();
  const picos = detectarPicos(dias, hoje);
  const proposicoes = Object.fromEntries(results.map((r) => {
    if (r.total < MINIMO_PLACAR) return [r.proposicao, { total: r.total }];
    const base = { sim: r.sim, nao: r.nao, abstencao: r.abstencao, total: r.total };
    const pico = picos.get(r.proposicao);
    if (!pico) return [r.proposicao, base];
    const fora = semODia(dias, r.proposicao, pico.dia);
    const sem = { sim: r.sim - fora.sim, nao: r.nao - fora.nao, abstencao: r.abstencao - fora.abstencao };
    return [r.proposicao, { ...base, pico: { ...pico, semPico: { ...sem, total: sem.sim + sem.nao + sem.abstencao } } }];
  }));
  return json({ minimo: MINIMO_PLACAR, participantes: pessoas?.n ?? 0, proposicoes }, 200, { "Cache-Control": "public, max-age=60" });
}

// ---------- quem a pessoa segue (deputados e senadores) ----------

async function preferencias(env: Ambiente, id: string) {
  const r = await env.DB.prepare("SELECT seguindo, tipos, vistos, atualizado_em FROM seguindo_conta WHERE usuario_id = ?").bind(id)
    .first<{ seguindo: string; tipos: string; vistos: string; atualizado_em: string }>();
  return {
    seguindo: r ? (JSON.parse(r.seguindo) as string[]) : [],
    tipos: r ? (JSON.parse(r.tipos) as string[]) : ["voto", "ausencia", "gasto"],
    vistos: r ? (JSON.parse(r.vistos) as Record<string, string>) : {},
    atualizadoEm: r?.atualizado_em ?? null,
  };
}

/** Quem a conta segue, os filtros e o que já foi lido: o mesmo em qualquer aparelho em que a pessoa entrar. */
async function lerSeguindo(req: Request, env: Ambiente, agora: Date) {
  const id = await usuarioDaSessao(req, env, agora);
  if (!id) throw new ErroHttp(401, "entre para seguir parlamentares em qualquer aparelho");
  return json(await preferencias(env, id));
}

/**
 * Grava a lista inteira (o site manda o estado, não a diferença). Os avisos no aparelho ligados à conta passam a usar
 * esta lista na próxima rodada, em todos os aparelhos.
 */
async function gravarSeguindo(req: Request, env: Ambiente, agora: Date) {
  const id = await usuarioDaSessao(req, env, agora);
  if (!id) throw new ErroHttp(401, "entre para seguir parlamentares em qualquer aparelho");
  const p = validarPreferencias(await lerJson(req));
  if (typeof p === "string") throw new ErroHttp(400, p);
  await env.DB.prepare(
    "INSERT INTO seguindo_conta (usuario_id, seguindo, tipos, vistos, atualizado_em) VALUES (?, ?, ?, ?, ?) " +
    "ON CONFLICT(usuario_id) DO UPDATE SET seguindo = excluded.seguindo, tipos = excluded.tipos, vistos = excluded.vistos, atualizado_em = excluded.atualizado_em")
    .bind(id, JSON.stringify(p.seguindo), JSON.stringify(p.tipos), JSON.stringify(p.vistos), agora.toISOString()).run();
  return json({ ok: true, seguindo: p.seguindo.length });
}

// ---------- avisos de quem segue parlamentares (web push) ----------

/**
 * Liga ou atualiza os avisos de um navegador: a inscrição do serviço de push e quem a pessoa segue. Com login, a
 * inscrição aponta para a conta e o envio usa a lista dela; sem login, guarda a lista que veio. Reenviar a mesma
 * inscrição só troca a lista, os tipos e o dono.
 */
async function inscreverPush(req: Request, env: Ambiente, agora: Date) {
  if (!env.VAPID_PUBLIC_KEY) throw new ErroHttp(503, "avisos ainda não configurados");
  const i = validarInscricao(await lerJson(req));
  if (typeof i === "string") throw new ErroHttp(400, i);
  const existe = await env.DB.prepare("SELECT 1 AS x FROM inscricoes_push WHERE endpoint = ?").bind(i.endpoint).first();
  if (!existe) {
    const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM inscricoes_push").first<{ n: number }>();
    if ((n?.n ?? 0) >= MAX_INSCRICOES) throw new ErroHttp(503, "limite de inscrições atingido; tente mais tarde");
  }
  const t = agora.toISOString();
  const usuario = await usuarioDaSessao(req, env, agora);
  await env.DB.prepare(
    "INSERT INTO inscricoes_push (endpoint, p256dh, auth, usuario_id, seguindo, tipos, criado_em, atualizado_em) VALUES (?, ?, ?, ?, ?, ?, ?, ?) " +
    "ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, usuario_id = excluded.usuario_id, " +
    "seguindo = excluded.seguindo, tipos = excluded.tipos, atualizado_em = excluded.atualizado_em")
    .bind(i.endpoint, i.p256dh, i.auth, usuario, JSON.stringify(i.seguindo), JSON.stringify(i.tipos), t, t).run();
  return json({ ok: true, seguindo: i.seguindo.length, conta: Boolean(usuario) });
}

/** Desliga os avisos: apaga a inscrição e a lista de quem a pessoa segue. Quem tem o endpoint é o próprio navegador. */
async function cancelarPush(req: Request, env: Ambiente) {
  const { endpoint } = await lerJson<{ endpoint?: unknown }>(req);
  if (!endpointValido(endpoint)) throw new ErroHttp(400, "inscrição de push inválida");
  await env.DB.prepare("DELETE FROM inscricoes_push WHERE endpoint = ?").bind(endpoint).run();
  return json({ ok: true });
}

// ---------- utilidades ----------

function origemValida(req: Request, url: URL) {
  return req.headers.get("Origin") === url.origin && (req.headers.get("Content-Type") ?? "").startsWith("application/json");
}

async function lerJson<T>(req: Request): Promise<T> {
  try { return (await req.json()) as T; } catch { throw new ErroHttp(400, "corpo inválido"); }
}

/** Cabeçalhos de segurança das respostas da API (as páginas estáticas recebem os mesmos em public/_headers). */
export const SEGURANCA = { "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "X-Frame-Options": "DENY" };

function json(dados: unknown, status = 200, extra: Record<string, string> = {}) {
  return new Response(JSON.stringify(dados), {
    status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...SEGURANCA, ...extra },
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

/** Provedores em que "+apelido" chega na mesma caixa. Em domínios fora da lista o "+" fica (pode ser outra pessoa). */
const COM_APELIDO = new Set(["gmail.com", "googlemail.com", "outlook.com", "outlook.com.br", "hotmail.com", "hotmail.com.br",
  "live.com", "msn.com", "icloud.com", "me.com", "mac.com", "proton.me", "protonmail.com", "pm.me", "fastmail.com"]);

/**
 * A mesma caixa de e-mail escrita de jeitos diferentes vira uma identidade só (ADR-8): minúsculas, sem "+apelido"
 * nos provedores que o aceitam e, no Gmail, sem pontos (googlemail.com é o mesmo Gmail).
 */
export function normalizarEmail(email: string): string {
  const e = email.trim().toLowerCase();
  const arroba = e.lastIndexOf("@");
  if (arroba < 1) return e;
  let local = e.slice(0, arroba);
  let dominio = e.slice(arroba + 1);
  if (dominio === "googlemail.com") dominio = "gmail.com";
  if (COM_APELIDO.has(dominio)) local = local.split("+")[0] || local;
  if (dominio === "gmail.com") local = local.replace(/\./g, "");
  return `${local}@${dominio}`;
}

async function hmac(segredo: string, texto: string) {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(segredo), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(texto));
  return [...new Uint8Array(s)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

export async function identidadeEmail(env: Ambiente, email: string) {
  if (!env.SEGREDO_HASH) throw new ErroHttp(503, "servidor sem SEGREDO_HASH");
  return hmac(env.SEGREDO_HASH, "email:" + normalizarEmail(email));
}

/**
 * Identidade normalizada, levando junto a conta de quem entrou antes da normalização com o e-mail escrito de outro
 * jeito (com ponto ou "+apelido"): se só existe a conta antiga, ela passa a usar a identidade nova e não perde nada.
 * Se já existem as duas, fica a normalizada. É seguro fazer antes do clique no link: as duas formas são a mesma caixa.
 */
async function identidadeMigrada(env: Ambiente, email: string) {
  const nova = await identidadeEmail(env, email);
  const antiga = await hmac(env.SEGREDO_HASH!, "email:" + email.trim().toLowerCase());
  if (antiga !== nova) {
    const jaTem = await env.DB.prepare("SELECT 1 AS x FROM usuarios WHERE identidade = ?").bind(nova).first();
    if (!jaTem) await env.DB.prepare("UPDATE usuarios SET identidade = ? WHERE identidade = ?").bind(nova, antiga).run();
  }
  return nova;
}

function lerJwt(t: string): Record<string, unknown> {
  const p = t.split(".")[1];
  if (!p) throw new ErroHttp(400, "resposta do Google inválida");
  const b64 = p.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(p.length / 4) * 4, "=");
  try { return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)))); }
  catch { throw new ErroHttp(400, "resposta do Google inválida"); }
}
