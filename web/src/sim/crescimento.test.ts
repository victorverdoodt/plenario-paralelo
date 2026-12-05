import { test } from "node:test";
import assert from "node:assert/strict";
import { ANO_CENSO, TAXA_MAX, anoFracionario, celulasVisiveis, fatorCrescimento, taxaCrescimento } from "./crescimento.ts";

test("taxa usa só as estimativas de depois do Censo", () => {
  // 2% ao ano exatos a partir do Censo; as estimativas antigas (base anterior ao Censo) são bem maiores e não podem pesar
  // o Censo fica 4% abaixo da curva (cobertura), como em São Paulo: não pode puxar a taxa
  const censo = 960_000;
  const est: Record<string, number> = { "2019": 2_000_000, "2021": 2_100_000 };
  for (const ano of [2024, 2025, 2026]) est[String(ano)] = 1_000_000 * Math.exp(0.02 * (ano + 181 / 365 - ANO_CENSO));
  assert.ok(Math.abs(taxaCrescimento({ censo_2022: censo, estimativas: est }) - 0.02) < 1e-9);
});

test("sem estimativa depois do Censo, a cidade fica parada", () => {
  assert.equal(taxaCrescimento({ censo_2022: 500_000, estimativas: { "2020": 480_000 } }), 0);
});

test("com uma estimativa só, o Censo dá o ponto de partida", () => {
  const t = taxaCrescimento({ censo_2022: 100_000, estimativas: { "2024": 103_000 } });
  assert.ok(t > 0.014 && t < 0.017, String(t));
});

test("taxa absurda é cortada", () => {
  assert.equal(taxaCrescimento({ censo_2022: 100_000, estimativas: { "2024": 400_000 } }), TAXA_MAX);
});

test("São Paulo pelas estimativas reais cresce quase nada (0,1% ao ano)", () => {
  const sp = { censo_2022: 11451999, estimativas: { "2015": 11967825, "2021": 12396372, "2024": 11895578, "2025": 11904961, "2026": 11911337 } };
  const t = taxaCrescimento(sp);
  assert.ok(t > 0 && t < 0.002, String(t));
});

test("fator e células: menor no passado, maior no futuro, com teto nas extras", () => {
  const ref = anoFracionario(new Date(Date.UTC(2026, 10, 18)));
  assert.ok(fatorCrescimento(0.02, 2025, ref) < 1);
  assert.ok(fatorCrescimento(0.02, 2028, ref) > 1);
  assert.equal(fatorCrescimento(0.02, ref, ref), 1);
  assert.equal(celulasVisiveis(1000, 50, 0.97), 970);
  assert.equal(celulasVisiveis(1000, 50, 1.02), 1020);
  assert.equal(celulasVisiveis(1000, 50, 1.2), 1050);
});

test("ano fracionário", () => {
  assert.equal(anoFracionario(new Date(Date.UTC(2025, 0, 1))), 2025);
  assert.ok(Math.abs(anoFracionario(new Date(Date.UTC(2025, 6, 2))) - 2025.5) < 0.01);
});
