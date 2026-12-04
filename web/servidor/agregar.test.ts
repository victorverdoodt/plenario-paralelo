// Rodar: npm run test:api
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { agregar, CONSULTA, type CelulaD1 } from "./agregar.ts";

const c = (voto: string, n: number, extra: Partial<CelulaD1> = {}): CelulaD1 => ({
  proposicao: "PL-1-2026", voto, uf: "BA", renda: "1_a_2", faixa_etaria: "30_44", escolaridade: "medio", raciocinio: "intermediaria", n, ...extra,
});

test("nenhum grupo publicado tem menos de 10 pessoas, exceto a sobra só com o voto", () => {
  const saida = agregar([
    c("sim", 12), c("sim", 3, { uf: "SP" }), c("sim", 4, { uf: "SP", faixa_etaria: "16_29" }), c("sim", 5, { uf: "RS" }),
    c("nao", 2), c("nao", 9, { escolaridade: "superior" }),
  ]);
  const votos = saida["PL-1-2026"];
  for (const g of votos) {
    if (Object.keys(g.atributos).length || Object.keys(g.scores).length) assert.ok(g.quantidade >= 10, JSON.stringify(g));
  }
  const soma = (v: string) => votos.filter((g) => g.voto === v).reduce((s, g) => s + g.quantidade, 0);
  assert.equal(soma("sim"), 24); // nenhum voto se perde
  assert.equal(soma("nao"), 11);
  // a célula grande sai inteira, com região, quintil e score
  assert.ok(votos.some((g) => g.quantidade === 12 && g.atributos.regiao === "NE" && g.atributos.renda_quintil === "q3" && g.scores.score_raciocinio === 0.625));
  // SP (3 + 4) e RS (5) nunca chegam a 10 sozinhas: sobram só com o voto, somadas
  assert.ok(votos.some((g) => g.voto === "sim" && g.quantidade === 12 && Object.keys(g.atributos).length === 0));
});

test("proposição com menos de 10 votos não sai", () => {
  assert.deepEqual(agregar([c("sim", 5), c("nao", 4)]), {});
});

test("sem identificador e sem faixas cruas", () => {
  const s = JSON.stringify(agregar([c("sim", 30, { renda: "nao_sei" })]));
  assert.ok(!/usuario|uf"|nao_sei|BA/.test(s), s);
});

test("a consulta roda no esquema das migrações e só devolve contagens", () => {
  const db = new DatabaseSync(":memory:");
  for (const m of ["0001_inicial.sql", "0002_perfis.sql", "0003_raciocinio.sql", "0004_conhecimento.sql"]) db.exec(readFileSync(new URL("../migrations/" + m, import.meta.url), "utf8"));
  db.exec("INSERT INTO usuarios VALUES ('u1','h1','google','2026-01-01'), ('u2','h2','google','2026-01-01')");
  db.exec(`INSERT INTO perfis (usuario_id, uf, faixa_etaria, escolaridade, renda, eixos, versao_teste, raciocinio, versao_matrizes, consentimento_em, atualizado_em)
    VALUES ('u1','BA','30_44','medio','1_a_2','{}',1,'avancada',1,'x','x')`);
  db.exec("INSERT INTO votos VALUES ('u1','PL-1-2026','sim','x'), ('u2','PL-1-2026','sim','x')");
  const linhas = db.prepare(CONSULTA).all() as unknown as CelulaD1[];
  assert.equal(linhas.reduce((s, l) => s + l.n, 0), 2);
  assert.ok(linhas.every((l) => !("usuario_id" in l)));
});
