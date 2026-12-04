// Rodar: npm run test:sim
import { test } from "node:test";
import assert from "node:assert/strict";
import { avisoAmostra } from "./amostra.ts";

test("abaixo do mínimo diz quantos faltam", () => {
  const a = avisoAmostra({ total: 7 }, 10);
  assert.equal(a.nivel, "faltam");
  assert.equal(a.progresso, 0.7);
  assert.match(a.texto, /Faltam 3 votos/);
  assert.match(avisoAmostra(undefined, 10).texto, /Faltam 10 votos/);
  assert.match(avisoAmostra({ total: 9 }, 10).texto, /Faltam 1 voto /);
});

test("de 10 a 99, amostra muito pequena", () => {
  const a = avisoAmostra({ sim: 30, nao: 20, abstencao: 5, total: 55 }, 10);
  assert.equal(a.nivel, "pequena");
  assert.match(a.texto, /55 votos/);
});

test("com 100 ou mais, margem de erro e empate técnico", () => {
  // 52 × 48 em 100: margem ~±10 pontos, diferença de 4 pontos é empate técnico.
  const a = avisoAmostra({ sim: 52, nao: 48, abstencao: 0, total: 100 }, 10);
  assert.equal(a.nivel, "margem");
  assert.ok(Math.abs(a.margem! - 9.79) < 0.05, String(a.margem));
  assert.equal(a.empate, true);
  assert.match(a.texto, /±10 pontos: empate técnico/);
  // 7.000 × 3.000: margem ~±0,9 ponto, sem empate.
  const b = avisoAmostra({ sim: 7000, nao: 3000, abstencao: 0, total: 10000 }, 10);
  assert.equal(b.empate, false);
  assert.match(b.texto, /±1 ponto\.$/);
});
