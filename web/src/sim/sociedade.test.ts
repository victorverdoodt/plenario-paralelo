// Confere o recálculo do navegador contra o motor C#: com as regras das sociedades do cenário de exemplo,
// as decisões e os indicadores têm de sair iguais aos do resultado publicado (public/dados/exemplo*.json).
// Rodar: npm run test:sim
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { aplicar, decidir, regraDe, type Urna } from "./sociedade.ts";
import type { Resultado } from "../tipos.ts";

const ler = (f: string) => JSON.parse(readFileSync(new URL("../../public/dados/" + f, import.meta.url), "utf8"));

test("as sociedades do cenário saem iguais às do motor", () => {
  const r: Resultado = ler("exemplo.json");
  const u: Urna = ler("exemplo-sociedades.json");
  assert.ok(u.regras.length >= 3);
  for (const regraU of u.regras) {
    const original = structuredClone(r.sociedades.find((s) => s.id === regraU.id)!);
    const copia: Resultado = structuredClone(r);
    const regra = { ...regraDe(regraU), id: "teste" };
    const s = aplicar(copia, u, regra);
    for (const d of r.decisoes) {
      const motor = d.porSociedade[regraU.id];
      const nav = copia.decisoes.find((x) => x.proposicao === d.proposicao && x.data === d.data)!.porSociedade["teste"];
      assert.equal(nav.aprovada, motor.aprovada, `${regraU.id} ${d.proposicao}`);
      assert.ok(Math.abs(nav.proporcaoSim - motor.proporcaoSim) < 2e-4, `${regraU.id} ${d.proposicao} ${nav.proporcaoSim} ${motor.proporcaoSim}`);
      assert.equal(nav.participantes, motor.participantes);
    }
    assert.equal(s.serie.length, original.serie.length);
    for (let k = 0; k < s.serie.length; k++)
      for (const [ind, v] of Object.entries(original.serie[k].indicadores))
        assert.ok(Math.abs(s.serie[k].indicadores[ind] - v) < 1e-4 * Math.max(1, Math.abs(v)), `${regraU.id} ${ind} ${s.serie[k].data}: ${s.serie[k].indicadores[ind]} vs ${v}`);
    const fim = s.serie.length - 1;
    for (const [g, v] of Object.entries(original.serie[fim].bemEstar))
      assert.ok(Math.abs(s.serie[fim].bemEstar[g] - v) < 1e-5, `${regraU.id} bem-estar ${g}: ${s.serie[fim].bemEstar[g]} vs ${v}`);
  }
});

test("filtro por grupo muda quem decide e é simétrico", () => {
  const u: Urna = ler("exemplo-sociedades.json");
  const p = u.proposicoes.find((x) => x.sim.length > 0)!;
  const base = { id: "x", nome: "x", peso: null, posEstratificacao: [], quorum: 0.5 };
  const todos = decidir(u, p, { ...base, filtro: {} });
  const esq = decidir(u, p, { ...base, filtro: { espectro_economico: ["esquerda"] } });
  const cen = decidir(u, p, { ...base, filtro: { espectro_economico: ["centro"] } });
  const dir = decidir(u, p, { ...base, filtro: { espectro_economico: ["direita"] } });
  assert.equal(esq.participantes + cen.participantes + dir.participantes, todos.participantes);
  const ne = decidir(u, p, { ...base, filtro: { regiao: ["NE"] } });
  assert.ok(ne.participantes > 0 && ne.participantes < todos.participantes);
});
