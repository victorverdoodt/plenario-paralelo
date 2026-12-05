import { test } from "node:test";
import assert from "node:assert/strict";
import { AFIRMACOES, CURTO, EIXOS, MINIMO_POR_EIXO, ORDEM, ORDEM_CURTO, ORDEM_RESTO, pontuar, type Resposta } from "./eixos.ts";

test("versão curta: 36 afirmações, 3 por eixo, com os dois sentidos em cada eixo", () => {
  assert.equal(CURTO.length, 36);
  for (const e of EIXOS) {
    const doEixo = CURTO.map((k) => AFIRMACOES[k]).filter((a) => a.eixo === e.id);
    assert.equal(doEixo.length, MINIMO_POR_EIXO, e.id);
    assert.ok(doEixo.some((a) => a.sinal === 1) && doEixo.some((a) => a.sinal === -1), e.id);
  }
});

test("curto e resto somam o completo, sem repetir, na mesma ordem fixa", () => {
  assert.equal(ORDEM_CURTO.length + ORDEM_RESTO.length, ORDEM.length);
  assert.deepEqual([...ORDEM_CURTO, ...ORDEM_RESTO].sort((a, b) => a - b), [...ORDEM].sort((a, b) => a - b));
  assert.deepEqual(ORDEM_CURTO, ORDEM.filter((k) => ORDEM_CURTO.includes(k)));
});

test("só com o curto respondido, todo eixo tem score", () => {
  const r: Resposta[] = AFIRMACOES.map(() => null);
  for (const k of CURTO) r[k] = AFIRMACOES[k].sinal === 1 ? 2 : -2;
  const p = pontuar(r);
  for (const e of EIXOS) assert.equal(p[e.id], 1, e.id);
});

test("concordar com tudo no curto não passa de ±1/3 em eixo nenhum", () => {
  const r: Resposta[] = AFIRMACOES.map(() => null);
  for (const k of CURTO) r[k] = 2;
  for (const v of Object.values(pontuar(r))) assert.ok(Math.abs(v!) <= 1 / 3 + 1e-9);
});
