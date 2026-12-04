// Rodar: npm run test:sim
import { test } from "node:test";
import assert from "node:assert/strict";
import { ITENS, chave, gerarItem, acertos, faixaRaciocinio } from "./matrizes.ts";

test("12 itens, cada um com 8 células na grade e 8 opções distintas, uma certa", () => {
  assert.equal(ITENS.length, 12);
  for (const it of ITENS) {
    assert.equal(it.grade.length, 8);
    assert.equal(it.opcoes.length, 8);
    assert.equal(new Set(it.opcoes.map(chave)).size, 8, `item ${it.id} tem opção repetida`);
    assert.ok(it.certa >= 0 && it.certa < 8);
  }
});

test("a resposta certa segue as regras: cada linha completa usa os mesmos valores das linhas de cima", () => {
  for (const it of ITENS) {
    const certa = it.opcoes[it.certa];
    const linhas = [it.grade.slice(0, 3), it.grade.slice(3, 6), [...it.grade.slice(6, 8), certa]];
    for (const a of ["forma", "quantidade", "preenchimento", "tamanho"] as const) {
      const conj = (l: typeof linhas[0]) => [...new Set(l.map((c) => String(c[a])))].sort().join();
      assert.equal(conj(linhas[2]), conj(linhas[0]), `item ${it.id}, ${a}`);
    }
  }
});

test("é determinístico e a dificuldade sobe", () => {
  assert.deepEqual(gerarItem(1, 3, 42), gerarItem(1, 3, 42));
  const d = ITENS.map((i) => i.dificuldade);
  assert.deepEqual(d, [...d].sort((a, b) => a - b));
});

test("acertos e faixas", () => {
  assert.equal(acertos(ITENS.map((i) => i.certa)), 12);
  assert.equal(acertos(ITENS.map(() => null)), 0);
  assert.equal(faixaRaciocinio(5), "inicial");
  assert.equal(faixaRaciocinio(6), "intermediaria");
  assert.equal(faixaRaciocinio(10), "avancada");
});
