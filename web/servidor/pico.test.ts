// Rodar: npm run test:api
import { test } from "node:test";
import assert from "node:assert/strict";
import { detectarPicos, semODia, type VotosDia } from "./pico.ts";

const dia = (d: number) => `2026-12-${String(d).padStart(2, "0")}`;

test("um dia com muito mais votos que o normal vira pico; o ritmo de sempre não", () => {
  const linhas: VotosDia[] = [];
  for (let d = 1; d <= 14; d++) linhas.push({ proposicao: "PL-1", dia: dia(d), voto: "sim", n: 4 }, { proposicao: "PL-2", dia: dia(d), voto: "nao", n: 4 });
  linhas.push({ proposicao: "PL-1", dia: dia(15), voto: "sim", n: 60 }, { proposicao: "PL-1", dia: dia(15), voto: "nao", n: 2 });
  linhas.push({ proposicao: "PL-2", dia: dia(15), voto: "nao", n: 9 });
  const picos = detectarPicos(linhas, dia(15));
  assert.equal(picos.get("PL-1")?.dia, dia(15));
  assert.equal(picos.get("PL-1")?.votos, 62);
  assert.ok(!picos.has("PL-2")); // 9 contra μ = 5: z ≈ 1,8
  assert.deepEqual(semODia(linhas, "PL-1", dia(15)), { sim: 60, nao: 2, abstencao: 0 });
});

test("estreia de proposição e dias pequenos não viram pico", () => {
  assert.equal(detectarPicos([{ proposicao: "PL-3", dia: dia(15), voto: "sim", n: 500 }], dia(15)).size, 0);
  const pequeno = detectarPicos([{ proposicao: "PL-4", dia: dia(1), voto: "sim", n: 1 }, { proposicao: "PL-4", dia: dia(15), voto: "sim", n: 25 }], dia(15));
  assert.equal(pequeno.size, 0);
});
