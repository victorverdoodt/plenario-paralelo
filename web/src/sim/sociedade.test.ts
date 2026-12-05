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

test("teste de 12 eixos: 5 afirmações por eixo, dos dois lados, e ordem que cobre todas", async () => {
  const { AFIRMACOES, EIXOS, ORDEM, pontuar } = await import("./eixos.ts");
  assert.equal(EIXOS.length, 12);
  for (const e of EIXOS) {
    const doEixo = AFIRMACOES.filter((a) => a.eixo === e.id);
    assert.equal(doEixo.length, 5, e.id);
    assert.ok(doEixo.some((a) => a.sinal === 1) && doEixo.some((a) => a.sinal === -1), `${e.id} precisa de afirmações dos dois lados`);
  }
  assert.deepEqual([...ORDEM].sort((a, b) => a - b), AFIRMACOES.map((_, k) => k));
  // Concordar com tudo não empurra para um polo só: cada eixo fica na soma dos sinais / 5.
  const tudoSim = pontuar(AFIRMACOES.map(() => 2));
  for (const e of EIXOS) {
    const esperado = AFIRMACOES.filter((a) => a.eixo === e.id).reduce((s, a) => s + a.sinal, 0) / 5;
    assert.ok(Math.abs(tudoSim[e.id]! - esperado) < 1e-9);
    assert.ok(Math.abs(tudoSim[e.id]!) <= 0.2 + 1e-9, `${e.id}: aquiescência vira no máximo ±20`);
  }
  // Menos de 3 respostas no eixo: indefinido.
  assert.equal(pontuar(AFIRMACOES.map(() => null)).economica, null);
});

test("como você: peso 1 no próprio ponto e menor longe dele", async () => {
  const { pesoAfinidade } = await import("./sociedade.ts");
  const af = { alvo: { economica: 0.5, social: -0.5 }, largura: 0.35 };
  assert.equal(pesoAfinidade(af, (n) => ({ ideologia_economica: 0.5, ideologia_social: -0.5 } as Record<string, number>)[n]), 1);
  const longe = pesoAfinidade(af, (n) => ({ ideologia_economica: -0.5, ideologia_social: 0.5 } as Record<string, number>)[n]);
  assert.ok(longe < 0.02);
  assert.equal(pesoAfinidade(af, () => undefined), 1);
});

test("Tecnocracia por área: quem é da área do tema vale 1 + pesoArea; sem tema, 1 pessoa 1 voto", async () => {
  const { decidir } = await import("./sociedade.ts");
  // 3 agentes: 2 de comércio votam não, 1 de saúde vota sim
  const u = {
    atributos: ["area"], valores: { area: ["comercio_servicos", "saude"] }, codigos: { area: [0, 0, 1] },
    continuos: {}, representacao: [1, 1, 1],
  } as never;
  const base = { id: "x", titulo: "", data: "2025-01-01", dia: 0, indireta: false, origem: "sintetico", sim: [2], nao: [0, 1], grupos: [], efeitos: [] };
  const regra = { id: "t", nome: "t", filtro: {}, peso: null, posEstratificacao: [], quorum: 0.5, pesoArea: 2 };
  assert.equal(decidir(u, { ...base, areas: ["saude"] }, regra).aprovada, true); // 3 contra 2
  assert.equal(decidir(u, { ...base, areas: [] }, regra).aprovada, false); // sem tema: 1 contra 2
  assert.equal(decidir(u, { ...base, areas: ["saude"] }, { ...regra, pesoArea: undefined }).aprovada, false);
});
