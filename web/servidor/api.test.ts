// Testes da API com um D1 de mentira sobre node:sqlite e a rede simulada.
// Rodar: npm run test:api
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tratar, identidadeEmail, normalizarEmail, CONTAS_POR_IP_DIA, VERSAO_TESTE, type Ambiente, type Banco, type Stmt } from "./api.ts";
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
  for (const m of ["0001_inicial.sql", "0002_perfis.sql", "0003_raciocinio.sql", "0004_conhecimento.sql", "0005_area.sql", "0006_contas_por_ip.sql", "0007_notificacoes.sql"]) db.exec(readFileSync(new URL("../migrations/" + m, import.meta.url), "utf8"));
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
  assert.deepEqual(await (await tratar(get("/api/config"), env, rede)).json(), { google: false, email: false, turnstile: null, minimoPlacar: 10, push: null });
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

test("o mesmo e-mail escrito de jeitos diferentes vira uma identidade só", () => {
  assert.equal(normalizarEmail(" Fu.Lano+votos@Gmail.com "), "fulano@gmail.com");
  assert.equal(normalizarEmail("f.u.lano@googlemail.com"), "fulano@gmail.com");
  assert.equal(normalizarEmail("fulano+x@hotmail.com"), "fulano@hotmail.com");
  assert.equal(normalizarEmail("fu.lano@hotmail.com"), "fu.lano@hotmail.com"); // ponto só some no Gmail
  assert.equal(normalizarEmail("fulano+x@empresa.com.br"), "fulano+x@empresa.com.br"); // fora da lista, "+" pode ser outra pessoa
});

test("apelido de e-mail cai na mesma conta, e conta antiga com apelido é levada para a identidade nova", async () => {
  const env = ambiente();
  emails.length = 0;
  // Conta criada antes da normalização, com o e-mail escrito com ponto e apelido.
  const antiga = await (async () => {
    const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("segredo-teste"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const s = await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("email:fu.lano+x@gmail.com"));
    return [...new Uint8Array(s)].map((x) => x.toString(16).padStart(2, "0")).join("");
  })();
  await env.DB.prepare("INSERT INTO usuarios (id, identidade, metodo, criado_em) VALUES ('velho', ?, 'email', '2026-12-01T00:00:00Z')").bind(antiga).run();

  for (const email of ["fu.lano+x@gmail.com", "fulano+outro@gmail.com", "FULANO@gmail.com"]) {
    assert.equal((await tratar(post("/api/entrar/email", { email, turnstile: "ok" }), env, rede)).status, 200);
    const link = emails.at(-1)!.text.match(/https:\S+/)![0].replace(ORIGEM, "");
    const c = sessao(await tratar(get(link), env, rede));
    const s = await env.DB.prepare("SELECT usuario_id FROM sessoes WHERE token_hash = (SELECT token_hash FROM sessoes ORDER BY rowid DESC LIMIT 1)").first<{ usuario_id: string }>();
    assert.equal(s!.usuario_id, "velho", email);
    assert.ok(c);
  }
  assert.equal(emails[0].to, "fu.lano+x@gmail.com"); // o e-mail vai para o endereço digitado
  const n = await env.DB.prepare("SELECT COUNT(*) AS n FROM usuarios").first<{ n: number }>();
  assert.equal(n!.n, 1);
});

test("limite de contas novas por IP em 24 horas, sem guardar o IP", async () => {
  const env = ambiente();
  emails.length = 0;
  const comIp = (r: Request, ip: string) => new Request(r, { headers: { ...Object.fromEntries(r.headers), "CF-Connecting-IP": ip } });
  const criar = async (email: string, ip: string) => {
    await tratar(post("/api/entrar/email", { email, turnstile: "ok" }), env, rede);
    const link = emails.at(-1)!.text.match(/https:\S+/)![0].replace(ORIGEM, "");
    return (await tratar(comIp(get(link), ip), env, rede)).headers.get("Location");
  };
  for (let i = 0; i < CONTAS_POR_IP_DIA; i++) assert.equal(await criar(`p${i}@b.com`, "203.0.113.7"), "/?entrou=1");
  assert.equal(await criar("demais@b.com", "203.0.113.7"), "/?entrou=limite");
  assert.equal(await criar("outra-rede@b.com", "198.51.100.2"), "/?entrou=1");
  assert.equal(await criar("p0@b.com", "203.0.113.7"), "/?entrou=1"); // quem já tem conta entra sempre
  const { results } = await env.DB.prepare("SELECT ip_hash FROM contas_por_ip").all<{ ip_hash: string }>();
  assert.ok(results.every((r) => !r.ip_hash.includes("203.0.113")));
});

test("avisos de quem segue parlamentares: inscrição sem conta, atualização, cancelamento e validação", async () => {
  const env = { ...ambiente(), VAPID_PUBLIC_KEY: "BPub" };
  const cfg = await (await tratar(get("/api/config"), env, rede)).json();
  assert.equal(cfg.push, "BPub");
  const inscricao = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", keys: { p256dh: "BKey_-1", auth: "aut0" } };
  const ok = await tratar(post("/api/notificacoes", { inscricao, seguindo: ["camara:204554", "senado:5672", "camara:204554"], tipos: ["voto", "gasto"] }), env, rede);
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).seguindo, 2);
  // a mesma inscrição de novo só troca a lista e os tipos
  await tratar(post("/api/notificacoes", { inscricao, seguindo: ["senado:5672"], tipos: ["ausencia"] }), env, rede);
  const linhas = await env.DB.prepare("SELECT seguindo, tipos, enviados FROM inscricoes_push").all<{ seguindo: string; tipos: string; enviados: string }>();
  assert.equal(linhas.results.length, 1);
  assert.deepEqual(JSON.parse(linhas.results[0].seguindo), ["senado:5672"]);
  assert.deepEqual(JSON.parse(linhas.results[0].tipos), ["ausencia"]);
  assert.equal(linhas.results[0].enviados, "{}");

  // só serviços de push conhecidos (o envio diário faz POST em cada endpoint) e ids de parlamentar válidos
  for (const corpo of [
    { inscricao: { ...inscricao, endpoint: "https://exemplo.com/push" }, seguindo: [], tipos: [] },
    { inscricao: { ...inscricao, endpoint: "http://fcm.googleapis.com/x" }, seguindo: [], tipos: [] },
    { inscricao, seguindo: ["camara:1; DROP"], tipos: [] },
    { inscricao, seguindo: [], tipos: ["email"] },
    { inscricao: { ...inscricao, keys: { p256dh: "<x>", auth: "a" } }, seguindo: [], tipos: [] },
  ]) assert.equal((await tratar(post("/api/notificacoes", corpo), env, rede)).status, 400, JSON.stringify(corpo));
  // POST de outro site é recusado, como as outras rotas
  const fora = new Request(ORIGEM + "/api/notificacoes", { method: "POST", body: "{}", headers: { "Content-Type": "application/json", Origin: "https://mal.example" } });
  assert.equal((await tratar(fora, env, rede)).status, 403);

  assert.equal((await tratar(post("/api/notificacoes/cancelar", { endpoint: inscricao.endpoint }), env, rede)).status, 200);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM inscricoes_push").first<{ n: number }>())!.n, 0);

  // sem a chave VAPID no servidor, os avisos ficam desligados
  const sem = ambiente();
  assert.equal((await (await tratar(get("/api/config"), sem, rede)).json()).push, null);
  assert.equal((await tratar(post("/api/notificacoes", { inscricao, seguindo: [], tipos: [] }), sem, rede)).status, 503);
});

test("quem a pessoa segue fica na conta, vale nos avisos de todos os aparelhos e some com a conta", async () => {
  const env = { ...ambiente(), VAPID_PUBLIC_KEY: "BPub" };
  assert.equal((await tratar(get("/api/seguindo"), env, rede)).status, 401);
  const ir = await tratar(get("/api/entrar/google"), env, rede);
  const estado = new URL(ir.headers.get("Location")!).searchParams.get("state")!;
  const c = sessao(await tratar(get(`/api/entrar/google/volta?state=${estado}&code=abc`, `__Host-oauth=${estado}`), env, rede));

  // conta nova: lista vazia, todos os tipos
  assert.deepEqual(await (await tratar(get("/api/seguindo", c), env, rede)).json(),
    { seguindo: [], tipos: ["voto", "ausencia", "gasto"], vistos: {}, atualizadoEm: null });
  const prefs = { seguindo: ["camara:204554", "senado:5672"], tipos: ["voto", "gasto"], vistos: { "voto:camara:2-1@camara:204554": "", "gasto:2026-12@senado:5672": "10.00" } };
  assert.equal((await tratar(post("/api/seguindo", prefs, c), env, rede)).status, 200);
  const lido = await (await tratar(get("/api/seguindo", c), env, rede)).json();
  assert.deepEqual([lido.seguindo, lido.tipos, lido.vistos], [prefs.seguindo, prefs.tipos, prefs.vistos]);
  for (const ruim of [{ ...prefs, seguindo: ["x:1"] }, { ...prefs, tipos: ["email"] }, { ...prefs, vistos: { "<script>": "" } }, { ...prefs, vistos: [] }])
    assert.equal((await tratar(post("/api/seguindo", ruim, c), env, rede)).status, 400, JSON.stringify(ruim));
  assert.equal((await tratar(post("/api/seguindo", prefs), env, rede)).status, 401);

  // avisos ligados com login apontam para a conta
  const inscricao = { endpoint: "https://fcm.googleapis.com/fcm/send/conta", keys: { p256dh: "BKey", auth: "aut0" } };
  const r = await (await tratar(post("/api/notificacoes", { inscricao, seguindo: prefs.seguindo, tipos: prefs.tipos }, c), env, rede)).json();
  assert.equal(r.conta, true);
  // o envio diário usa a lista da conta (a mesma consulta do scripts/enviar-notificacoes.ts)
  await tratar(post("/api/seguindo", { ...prefs, seguindo: ["camara:1"] }, c), env, rede);
  const envio = await env.DB.prepare("SELECT COALESCE(s.seguindo, i.seguindo) AS seguindo FROM inscricoes_push i LEFT JOIN seguindo_conta s ON s.usuario_id = i.usuario_id")
    .first<{ seguindo: string }>();
  assert.deepEqual(JSON.parse(envio!.seguindo), ["camara:1"]);

  const md = await (await tratar(get("/api/meus-dados", c), env, rede)).json();
  assert.deepEqual(md.seguindo.parlamentares, ["camara:1"]);
  assert.equal(md.seguindo.aparelhosComAvisos, 1);

  // apagar a conta leva a lista e os avisos dela
  assert.equal((await tratar(post("/api/apagar", { conta: true }, c), env, rede)).status, 200);
  for (const t of ["seguindo_conta", "inscricoes_push", "usuarios"])
    assert.equal((await env.DB.prepare(`SELECT COUNT(*) AS n FROM ${t}`).first<{ n: number }>())!.n, 0, t);
});
