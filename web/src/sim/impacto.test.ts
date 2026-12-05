// Confere que a base por UF reproduz os totais oficiais e que as elasticidades andam no sentido certo.
// Rodar: npm run test:sim
import { test } from "node:test";
import assert from "node:assert/strict";
import { BASE_UF, impactoBrasil, multiplicadores, ritmo, sortearUf } from "./impacto.ts";

// População do Censo 2022 (a mesma de src/dados/geografia.ts, que não dá para importar aqui por causa do JSON).
const POP: Record<string, number> = {
  AC: 830018, AL: 3127683, AM: 3941613, AP: 733759, BA: 14141626, CE: 8794957, DF: 2817381, ES: 3833712,
  GO: 7056495, MA: 6776699, MG: 20539989, MS: 2757013, MT: 3658649, PA: 8120131, PB: 3974687, PE: 9058931,
  PI: 3271199, PR: 11444380, RJ: 16055174, RN: 3302729, RO: 1581196, RR: 636707, RS: 10882965, SC: 7610361,
  SE: 2210004, SP: 44411238, TO: 1511460,
};
const INICIAL = { seguranca: 50, renda_media: 3343, desigualdade: 0.506, educacao: 5.0 };

test("as 27 UFs têm base", () => assert.equal(Object.keys(BASE_UF).length, 27));

test("sem mudança, os totais batem com os oficiais", () => {
  const b = impactoBrasil(POP, multiplicadores(INICIAL, INICIAL));
  // Anuário 2025: 20,8 por 100 mil em 2024. Com a população do Censo 2022, a taxa média tem de ficar perto disso.
  const taxa = (b.mortesAno / b.populacao) * 1e5;
  assert.ok(Math.abs(taxa - 20.8) < 0.8, `taxa ${taxa}`);
  // SIS 2025: 26,6% na pobreza e 4,8% na extrema pobreza em 2024.
  assert.ok(Math.abs((b.pobres / b.populacao) * 100 - 26.6) < 1, `pobreza ${(b.pobres / b.populacao) * 100}`);
  assert.ok(Math.abs((b.extremos / b.populacao) * 100 - 4.8) < 0.6, `extrema ${(b.extremos / b.populacao) * 100}`);
  // Rendimento per capita 2025: R$ 2.316 no Brasil.
  assert.ok(Math.abs(b.renda - 2316) < 80, `renda ${b.renda}`);
  assert.equal(ritmo(b.minutosPorMorte), `1 a cada ${Math.round(b.minutosPorMorte)} min`);
});

test("mais segurança, menos mortes; mais renda e menos desigualdade, menos pobreza", () => {
  const base = impactoBrasil(POP, multiplicadores(INICIAL, INICIAL));
  const seguro = impactoBrasil(POP, multiplicadores({ ...INICIAL, seguranca: 60 }, INICIAL));
  assert.ok(seguro.mortesAno < base.mortesAno);
  assert.ok(Math.abs(seguro.mortesAno / base.mortesAno - 0.8) < 1e-9);
  const rico = impactoBrasil(POP, multiplicadores({ ...INICIAL, renda_media: 3343 * 1.05 }, INICIAL));
  assert.ok(rico.pobres < base.pobres && rico.extremos < base.extremos);
  const desigual = impactoBrasil(POP, multiplicadores({ ...INICIAL, desigualdade: 0.53 }, INICIAL));
  assert.ok(desigual.pobres > base.pobres);
  for (const i of desigual.porUf.values()) assert.ok(i.extremaPct <= i.pobrezaPct);
});

test("sorteio respeita os pesos", () => {
  const p: [string, number][] = [["A", 1], ["B", 3]];
  assert.equal(sortearUf(p, 0.1), "A");
  assert.equal(sortearUf(p, 0.3), "B");
  assert.equal(sortearUf(p, 0.999), "B");
});

test("Gini e Ideb por UF batem com o nacional e andam com a simulação", () => {
  const base = impactoBrasil(POP, multiplicadores(INICIAL, INICIAL));
  // Ideb 2025 dos anos finais: 5,3 no Brasil; a média ponderada pela população dos estados tem de ficar perto.
  let ideb = 0;
  for (const i of base.porUf.values()) ideb += i.ideb * i.populacao;
  assert.ok(Math.abs(ideb / base.populacao - 5.3) < 0.25, `ideb ${ideb / base.populacao}`);
  for (const i of base.porUf.values()) assert.ok(i.gini > 0.4 && i.gini < 0.6, `${i.uf} gini ${i.gini}`);
  const melhor = impactoBrasil(POP, multiplicadores({ ...INICIAL, educacao: 5.5 }, INICIAL));
  assert.ok(melhor.porUf.get("SP")!.ideb > base.porUf.get("SP")!.ideb);
  const desigual = impactoBrasil(POP, multiplicadores({ ...INICIAL, desigualdade: 0.53 }, INICIAL));
  assert.ok(desigual.porUf.get("BA")!.gini > base.porUf.get("BA")!.gini);
});
