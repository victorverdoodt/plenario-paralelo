import { test } from "node:test";
import assert from "node:assert/strict";
import { paginaProposicao } from "./compartilhado.ts";

const base = { id: "PL-1-2026", sigla: "PL 1/2026", titulo: "Título <curto>", ementa: "Ementa", resumo: "Resumo \"neutro\"", aprovadaNaCamara: null };

test("prévia de proposição em votação tem título, descrição e leva ao site com a proposição", () => {
  const h = paginaProposicao("PL-1-2026", { ...base, estado: "aberta" }, "https://x.dev");
  assert.match(h, /og:title" content="PL 1\/2026: Título &lt;curto&gt;"/);
  assert.match(h, /og:description" content="Em votação no Plenário Paralelo: vote antes dos deputados. Resumo &quot;neutro&quot;"/);
  assert.match(h, /url=https:\/\/x.dev\/\?proposicao=PL-1-2026"/);
  assert.ok(!h.includes("<curto>"));
});

test("prévia de proposição já votada diz o resultado da Câmara", () => {
  const h = paginaProposicao("PL-1-2026", { ...base, estado: "encerrada", aprovadaNaCamara: false }, "https://x.dev");
  assert.match(h, /A Câmara rejeitou/);
});

test("id desconhecido usa o título do site e não quebra o script", () => {
  const h = paginaProposicao("</script><b>", null, "https://x.dev");
  assert.match(h, /<title>Plenário Paralelo<\/title>/);
  assert.ok(!h.includes("</script><b>"));
});
