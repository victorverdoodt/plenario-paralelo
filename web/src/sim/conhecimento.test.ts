// Rodar: npm run test:sim
import { test } from "node:test";
import assert from "node:assert/strict";
import { PERGUNTAS, acertosConhecimento, faixaConhecimento } from "./conhecimento.ts";

test("12 perguntas, ids únicos, 4 opções distintas, resposta válida e fonte", () => {
  assert.equal(PERGUNTAS.length, 12);
  assert.equal(new Set(PERGUNTAS.map((p) => p.id)).size, 12);
  for (const p of PERGUNTAS) {
    assert.equal(p.opcoes.length, 4);
    assert.equal(new Set(p.opcoes).size, 4);
    assert.ok(p.certa >= 0 && p.certa < 4);
    assert.ok(p.fonte.length > 3);
  }
});

test("a resposta certa não cai sempre na mesma posição", () => {
  assert.ok(new Set(PERGUNTAS.map((p) => p.certa)).size >= 3);
});

test("acertos e faixas", () => {
  assert.equal(acertosConhecimento(PERGUNTAS.map((p) => p.certa)), 12);
  assert.equal(faixaConhecimento(acertosConhecimento(PERGUNTAS.map(() => null))), "inicial");
  assert.equal(faixaConhecimento(7), "intermediaria");
});
