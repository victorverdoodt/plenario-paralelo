// Testes da API com um D1 de mentira sobre node:sqlite e a rede simulada.
// Rodar: npm run test:api
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tratar, identidadeEmail, VERSAO_TESTE, type Ambiente, type Banco, type Stmt } from "./api.ts";
import { EIXOS } from "../src/sim/eixos.ts";
import { VERSAO_MATRIZES } from "../src/sim/matrizes.ts";
import { VERSAO_CONHECIMENTO } from "../src/sim/conhecimento.ts";

const PERFIL = {
  consentimento: true, uf: "BA", faixa_etaria: "30_44", escolaridade: "medio", renda: "1_a_2", versao_teste: VERSAO_TESTE,
  raciocinio: "intermediaria", versao_matrizes: VERSAO_MATRIZES, conhecimento: "avancada", versao_conhecimento: VERSAO_CONHECIMENTO,
  eixos: Object.fromEntries(EIXOS.map((e) => [e.id, e.faixas[1]])),
};

function banco(): Banco {
  const db = new DatabaseSync(":memory:");
  for (const m of ["0001_inicial.sql", "0002_perfis.sql", "0003_raciocinio.sql", "0004_conhecimento.sql", "0005_area.sql"]) db.exec(readFileSync(new URL("../migrations/" + m, import.meta.url), "utf8"));
  return {
    prepare(sql: string): Stmt {
      let args: unknown[] = [];
      const st: Stmt = {
        bind(...v: unknown[]) { args = v; return st; },
        async first<T>() { return (db.prepare(sql).get(...(args as never[])) ?? null) as T | null; },
        async all<T>() { return { results: db.prepare(sql).all(...(args as never[])) as T[] }; },
        async run() { return db.prepare(sql).run(...(args as never[])); },
      };
      return st;
    },
  };
}

const ORIGEM = "https://plenario.test";
const abertasJson = [{ id: "PL-1-2026", estado: "aberta" }, { id: "PL-2-2025", estado: "encerrada" }];

function ambiente(): Ambiente {
  return {
    DB: banco(), SEGREDO_HASH: "segredo-teste",
    GOOGLE_CLIENT_ID: "cliente", GOOGLE_CLIENT_SECRET: "x",
    TURNSTILE_SITE_KEY: "chave", TURNSTILE_SECRET: "ts", EMAIL_API_TOKEN: "tok", EMAIL_FROM: "voto@plenario.test", CF_ACCOUNT_ID: "conta",
    ASSETS: { fetch: async () => new Response(JSON.stringify(abertasJson)) },
  };
}

const emails: { to: string; text: string }[] = [];
const rede = (async (u: string | URL | Request, init?: RequestInit) => {
  const url = String(u);
  if (url.includes("turnstile")) return Response.json({ success: !String(init?.body).includes("response=ruim") });
  if (url.includes("email/sending")) { emails.push(JSON.parse(String(init!.body))); return Response.json({ success: true }); }
  if (url.includes("oauth2.googleapis.com/token")) {
    const carga = btoa(JSON.stringify({ iss: "https://accounts.google.com", aud: "cliente", exp: 4e9, email: "Pessoa@Exemplo.com", email_verified: true }))
      .replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
    return Response.json({ id_token: `x.${carga}.y` });
  }
  throw new Error("rede inesperada: " + url);
}) as typeof fetch;

const post = (rota: string, corpo: unknown, cookie = "") => new Request(ORIGEM + rota, {
  method: "POST", body: JSON.stringify(corpo),
  headers: { "Content-Type": "application/json", Origin: ORIGEM, ...(cookie ? { Cookie: cookie } : {}) },
});
const get = (rota: string, cookie = "") => new Request(ORIGEM + rota, { headers: cookie ? { Cookie: cookie } : {} });
const sessao = (r: Response) => r.headers.getSetCookie().find((c) => c.startsWith("__Host-sessao="))!.split(";")[0];

test("link por e-mail entra, vota, troca o voto e o banco não guarda o e-mail", async () => {
  const env = ambiente();
  emails.length = 0;
  assert.equal((await tratar(post("/api/entrar/email", { email: "x@yopmail.com", turnstile: "ok" }), env, rede)).status, 400); // descartável (ADR-8)
  assert.equal((await tratar(post("/api/entrar/email", { email: "a@b.com", turnstile: "ruim" }), env, rede)).status, 400);
  assert.equal((await tratar(post("/api/entrar/email", { email: "a@b.com", turnstile: "ok" }), env, rede)).status, 200);
  const link = emails[0].text.match(/https:\S+/)![0];
  const r = await tratar(get(link.replace(ORIGEM, "")), env, rede);
  assert.equal(r.status, 302);
  const c = sessao(r);
  assert.equal((await tratar(get(link.replace(ORIGEM, "")), env, rede)).headers.get("Location"), "/?entrou=expirado"); // uso único

  // Sem perfil, o voto é recusado e a API diz o que falta.
  const semPerfil = await tratar(post("/api/votar", { proposicao: "PL-1-2026", voto: "sim" }, c), env, rede);
  assert.equal(semPerfil.status, 403);
  assert.deepEqual((await semPerfil.json()).falta, ["consentimento", "dados", "teste"]);
  assert.equal((await tratar(post("/api/perfil", { ...PERFIL, consentimento: false }, c), env, rede)).status, 400);
  assert.equal((await tratar(post("/api/perfil", { ...PERFIL, uf: "XX" }, c), env, rede)).status, 400);
  assert.equal((await tratar(post("/api/perfil", { ...PERFIL, eixos: { ...PERFIL.eixos, economica: "0.42" } }, c), env, rede)).status, 400);
  assert.equal((await tratar(post("/api/perfil", { ...PERFIL, raciocinio: 9 }, c), env, rede)).status, 400); // só a faixa, nunca acertos
  assert.equal((await tratar(post("/api/perfil", { ...PERFIL, versao_matrizes: 0 }, c), env, rede)).status, 400);
  assert.equal((await tratar(post("/api/perfil", { ...PERFIL, area: "astronauta" }, c), env, rede)).status, 400); // só a lista fechada
  // Perfil mínimo (ADR-9): sem matrizes nem conhecimento já libera o voto, e eles aparecem como extras.
  const minimo = { ...PERFIL, raciocinio: undefined, versao_matrizes: undefined, conhecimento: undefined, versao_conhecimento: undefined };
  const rMin = await (await tratar(post("/api/perfil", minimo, c), env, rede)).json();
  assert.deepEqual([rMin.perfil.completo, rMin.perfil.extras], [true, ["matrizes", "conhecimento"]]);
  assert.equal((await tratar(post("/api/votar", { proposicao: "PL-1-2026", voto: "sim" }, c), env, rede)).status, 200);
  assert.equal((await tratar(post("/api/perfil", PERFIL, c), env, rede)).status, 200); // sem área (perfil antigo) ainda vale
  // Atualizar os dados sem mandar os testes não apaga as faixas guardadas.
  await tratar(post("/api/perfil", minimo, c), env, rede);
  assert.deepEqual({ ...(await env.DB.prepare("SELECT raciocinio, conhecimento FROM perfis").first()) }, { raciocinio: "intermediaria", conhecimento: "avancada" });
  assert.equal((await tratar(post("/api/perfil", { ...PERFIL, area: "saude" }, c), env, rede)).status, 200);
  assert.equal((await env.DB.prepare("SELECT area FROM perfis").first<{ area: string }>())!.area, "saude");

  assert.equal((await tratar(post("/api/votar", { proposicao: "PL-1-2026", voto: "sim" }, c), env, rede)).status, 200);
  assert.equal((await tratar(post("/api/votar", { proposicao: "PL-1-2026", voto: "nao" }, c), env, rede)).status, 200);
  assert.equal((await tratar(post("/api/votar", { proposicao: "PL-2-2025", voto: "sim" }, c), env, rede)).status, 409);
  assert.equal((await tratar(post("/api/votar", { proposicao: "PL-1-2026", voto: "talvez" }, c), env, rede)).status, 400);
  const eu = await (await tratar(get("/api/eu", c), env, rede)).json();
  assert.deepEqual(eu, { logado: true, votos: { "PL-1-2026": "nao" }, perfil: { completo: true, falta: [], extras: [], versaoTeste: VERSAO_TESTE, versaoMatrizes: VERSAO_MATRIZES, versaoConhecimento: VERSAO_CONHECIMENTO } });
  // A pessoa vê tudo o que está guardado dela (LGPD), sem o e-mail nem a identidade.
  assert.equal((await tratar(get("/api/meus-dados"), env, rede)).status, 401);
  const md = await (await tratar(get("/api/meus-dados", c), env, rede)).json();
  assert.equal(md.conta.metodo, "email");
  assert.deepEqual([md.perfil.uf, md.perfil.area, md.perfil.raciocinio, md.perfil.eixos.economica], ["BA", "saude", "intermediaria", PERFIL.eixos.economica]);
  assert.deepEqual(md.votos.map((v: { proposicao: string; voto: string }) => [v.proposicao, v.voto]), [["PL-1-2026", "nao"]]);
  assert.ok(!JSON.stringify(md).includes("a@b.com") && !("identidade" in md.conta));
  // O perfil guarda só faixas.
  const p = await env.DB.prepare("SELECT eixos FROM perfis").first<{ eixos: string }>();
  assert.ok(Object.values(JSON.parse(p!.eixos)).every((f) => typeof f === "string" && !/\d/.test(f as string)));

  const linhas = await env.DB.prepare("SELECT * FROM usuarios").all();
  assert.ok(!JSON.stringify(linhas).includes("a@b.com"));
  assert.equal((linhas.results[0] as { identidade: string }).identidade, await identidadeEmail(env, "A@B.com "));

  // Apagar leva perfil e votos; com conta=true, a conta também.
  assert.equal((await tratar(post("/api/apagar", {}, c), env, rede)).status, 200);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM votos").first<{ n: number }>())!.n, 0);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM perfis").first<{ n: number }>())!.n, 0);
  assert.equal((await tratar(post("/api/apagar", { conta: true }, c), env, rede)).status, 200);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios").first<{ n: number }>())!.n, 0);
});

test("Google e e-mail da mesma pessoa caem na mesma conta", async () => {
  const env = ambiente();
  const ir = await tratar(get("/api/entrar/google"), env, rede);
  const estado = new URL(ir.headers.get("Location")!).searchParams.get("state")!;
  const volta = await tratar(get(`/api/entrar/google/volta?state=${estado}&code=abc`, `__Host-oauth=${estado}`), env, rede);
  assert.equal(volta.status, 302);
  assert.equal((await tratar(get(`/api/entrar/google/volta?state=outro&code=abc`, `__Host-oauth=${estado}`), env, rede)).status, 400);
  const id = await identidadeEmail(env, "pessoa@exemplo.com");
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios WHERE identidade = ?").bind(id).first<{ n: number }>();
  assert.equal(n!.n, 1);
});

test("voto exige sessão e POST de outra origem é recusado", async () => {
  const env = ambiente();
  assert.equal((await tratar(post("/api/votar", { proposicao: "PL-1-2026", voto: "sim" }), env, rede)).status, 401);
  const r = new Request(ORIGEM + "/api/votar", { method: "POST", body: "{}", headers: { "Content-Type": "application/json", Origin: "https://mal.example" } });
  assert.equal((await tratar(r, env, rede)).status, 403);
});

test("a divisão do placar só aparece com 10 votos ou mais", async () => {
  const env = ambiente();
  const agora = new Date().toISOString();
  for (let i = 0; i < 9; i++) {
    await env.DB.prepare("INSERT INTO usuarios VALUES (?, ?, 'email', ?)").bind("u" + i, "h" + i, agora).run();
    await env.DB.prepare("INSERT INTO votos VALUES (?, 'PL-1-2026', ?, ?)").bind("u" + i, i % 3 ? "sim" : "nao", agora).run();
  }
  // Abaixo do mínimo, só a quantidade: nada de como votaram.
  assert.deepEqual(await (await tratar(get("/api/placar"), env, rede)).json(),
    { minimo: 10, participantes: 9, proposicoes: { "PL-1-2026": { total: 9 } } });
  await env.DB.prepare("INSERT INTO usuarios VALUES ('u9', 'h9', 'email', ?)").bind(agora).run();
  await env.DB.prepare("INSERT INTO votos VALUES ('u9', 'PL-1-2026', 'abstencao', ?)").bind(agora).run();
  assert.deepEqual(await (await tratar(get("/api/placar"), env, rede)).json(),
    { minimo: 10, participantes: 10, proposicoes: { "PL-1-2026": { sim: 6, nao: 3, abstencao: 1, total: 10 } } });
});

test("sem segredos configurados, o login avisa e o config mostra o que está ligado", async () => {
  const env: Ambiente = { DB: banco() };
  assert.deepEqual(await (await tratar(get("/api/config"), env, rede)).json(), { google: false, email: false, turnstile: null, minimoPlacar: 10 });
  assert.equal((await tratar(get("/api/entrar/google"), env, rede)).status, 503);
});

test("link por e-mail aberto duas vezes ao mesmo tempo abre uma sessão só", async () => {
  const env = ambiente();
  emails.length = 0;
  assert.equal((await tratar(post("/api/entrar/email", { email: "dupla@b.com", turnstile: "ok" }), env, rede)).status, 200);
  const link = emails[0].text.match(/https:\S+/)![0].replace(ORIGEM, "");
  const [a, b] = await Promise.all([tratar(get(link), env, rede), tratar(get(link), env, rede)]);
  const locais = [a, b].map((r) => r.headers.get("Location")).sort();
  assert.deepEqual(locais, ["/?entrou=1", "/?entrou=expirado"]);
});

test("respostas da API saem com cabeçalhos de segurança e sem CORS", async () => {
  const r = await tratar(get("/api/config"), ambiente(), rede);
  assert.equal(r.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(r.headers.get("X-Frame-Options"), "DENY");
  assert.equal(r.headers.get("Access-Control-Allow-Origin"), null);
});

test("POST de outra origem é recusado antes de tocar no banco", async () => {
  const req = new Request(ORIGEM + "/api/apagar", { method: "POST", body: "{}", headers: { "Content-Type": "application/json", Origin: "https://mal.example" } });
  assert.equal((await tratar(req, ambiente(), rede)).status, 403);
});

test("rotas da própria pessoa recusam sem sessão", async () => {
  const env = ambiente();
  assert.equal((await tratar(get("/api/meus-dados"), env, rede)).status, 401);
  assert.equal((await tratar(get("/api/meus-dados", "__Host-sessao=forjado"), env, rede)).status, 401);
  for (const rota of ["/api/votar", "/api/perfil", "/api/apagar"])
    assert.equal((await tratar(post(rota, {}), env, rede)).status, 401, rota);
});
