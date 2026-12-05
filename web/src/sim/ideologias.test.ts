import { test } from "node:test";
import assert from "node:assert/strict";
import { EIXOS } from "./eixos.ts";
import { ATALHOS } from "./sociedade.ts";
import { FIGURAS, IDEOLOGIAS, METODOS, comparar, maisProximos } from "./ideologias.ts";

const ids = new Set(EIXOS.map((e) => e.id));

test("arquétipos usam só eixos do teste, com valores de −1 a +1 e ids únicos", () => {
  for (const lista of [IDEOLOGIAS, METODOS, FIGURAS] as { id: string; pos: Record<string, number | undefined> }[][]) {
    assert.equal(new Set(lista.map((a) => a.id)).size, lista.length);
    for (const a of lista) for (const [e, v] of Object.entries(a.pos)) {
      assert.ok(ids.has(e), `${a.id}: eixo ${e}`);
      assert.ok(v! >= -1 && v! <= 1, `${a.id}.${e}`);
    }
  }
});

test("quem responde igual ao arquétipo fica com ele em primeiro, com 100%", () => {
  for (const a of IDEOLOGIAS) {
    const [primeiro] = maisProximos(a.pos as Record<string, number>, IDEOLOGIAS, 1);
    assert.equal(primeiro.item.id, a.id);
    assert.equal(primeiro.afinidade, 100);
  }
});

test("a lista é equilibrada: tantas ideologias de cada lado na economia", () => {
  const esq = IDEOLOGIAS.filter((a) => (a.pos.economica ?? 0) < -0.3).length;
  const dir = IDEOLOGIAS.filter((a) => (a.pos.economica ?? 0) > 0.3).length;
  assert.ok(Math.abs(esq - dir) <= 2, `${esq} x ${dir}`);
});

test("métodos apontam para uma sociedade ou para um atalho que existe no Monte a sua", () => {
  for (const m of METODOS) assert.ok(m.sociedade || ATALHOS.some((a) => a.id === m.atalho), m.id);
});

test("sem eixos em comum, nada é sugerido", () => {
  assert.deepEqual(maisProximos({}, IDEOLOGIAS), []);
});

test("figuras: históricas (com anos de morte), com fonte, e equilibradas na economia", () => {
  for (const f of FIGURAS) {
    assert.match(f.anos, /^\d{4}–\d{4}$/, f.id);
    assert.ok(f.fonte.length > 5, f.id);
    assert.ok(Object.keys(f.pos).length >= 3, f.id);
  }
  const esq = FIGURAS.filter((a) => (a.pos.economica ?? 0) < -0.3).length;
  const dir = FIGURAS.filter((a) => (a.pos.economica ?? 0) > 0.3).length;
  assert.ok(Math.abs(esq - dir) <= 1, `${esq} x ${dir}`);
});

test("quem responde igual a uma figura fica com ela em primeiro", () => {
  for (const f of FIGURAS) assert.equal(maisProximos(f.pos as Record<string, number>, FIGURAS, 1)[0].item.id, f.id);
});

test("comparar separa eixos perto e longe e a afinidade fica perto de 0 no oposto", () => {
  const a = IDEOLOGIAS.find((x) => x.id === "libertarianismo")!;
  const oposto = Object.fromEntries(Object.entries(a.pos).map(([e, v]) => [e, -v!]));
  assert.ok(maisProximos(oposto, [a], 1)[0].afinidade <= 10);
  const meio = { ...(a.pos as Record<string, number>), economica: -1 };
  const c = comparar(meio, a);
  assert.ok(c.longe.includes("economica") && c.perto.includes("orcamento") && !c.perto.includes("economica"));
});
