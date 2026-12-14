// Rodar: npm run test:sim
import { test } from "node:test";
import assert from "node:assert/strict";
import { arquivoDe, contar, idValido, montarPush, naoVistos, type Evento } from "./seguir.ts";

const voto = (id: string, data: string): Evento => ({ id, tipo: "voto", data, titulo: "Votou SIM", texto: "PL 1/2026: Teste" });
const gasto = (data: string, valor: string): Evento => ({ id: "gasto:2026-12", tipo: "gasto", data, titulo: `Cota parlamentar de dezembro de 2026: R$ ${valor}`, assinatura: valor });

test("ids e arquivos", () => {
  assert.ok(idValido("camara:204554"));
  assert.ok(idValido("senado:5672"));
  assert.ok(!idValido("camara:1;x"));
  assert.ok(!idValido("assembleia:1"));
  assert.equal(arquivoDe("camara:204554"), "camara-204554.json");
});

test("novidade é o que não foi visto ou mudou de assinatura, só dos tipos escolhidos", () => {
  const ev = [voto("v1", "2026-12-10"), voto("v2", "2026-12-11"), gasto("2026-12-11", "100,00")];
  assert.equal(naoVistos(ev, {}).length, 3);
  assert.deepEqual(naoVistos(ev, { v1: "", v2: "", "gasto:2026-12": "100,00" }), []);
  // o total do mês subiu: volta a ser novidade
  assert.deepEqual(naoVistos(ev, { v1: "", v2: "", "gasto:2026-12": "50,00" }).map((e) => e.id), ["gasto:2026-12"]);
  assert.deepEqual(naoVistos(ev, {}, ["gasto"]).map((e) => e.id), ["gasto:2026-12"]);
});

test("push: um aviso por rodada com o que é novo desde o último envio", () => {
  const a = { id: "camara:1", nome: "Fulana", eventos: [voto("v2", "2026-12-11"), voto("v1", "2026-12-01"), gasto("2026-12-11", "100,00")] };
  const b = { id: "senado:2", nome: "Beltrano", eventos: [voto("v9", "2026-12-11")] };
  // primeira rodada depois de ligar: só o que é de "desde" em diante
  const r1 = montarPush([a, b], ["voto", "gasto"], {}, "2026-12-05");
  assert.equal(r1.mensagem!.titulo, "Novidades de 2 parlamentares que você segue");
  assert.equal(r1.mensagem!.corpo, "Fulana: 1 voto, cota de dezembro de 2026: R$ 100,00\nBeltrano: 1 voto");
  assert.ok(!("camara:1|v1" in r1.enviados));
  // nada novo: sem aviso, mas a lista de enviados continua
  const r2 = montarPush([a, b], ["voto", "gasto"], r1.enviados, "2026-12-05");
  assert.equal(r2.mensagem, null);
  assert.deepEqual(r2.enviados, r1.enviados);
  // um voto novo de uma pessoa só: o aviso diz qual
  const a2 = { ...a, eventos: [voto("v3", "2026-12-12"), ...a.eventos] };
  const r3 = montarPush([a2, b], ["voto", "gasto"], r2.enviados, "2026-12-05");
  assert.equal(r3.mensagem!.titulo, "Fulana: Votou SIM");
  assert.equal(r3.mensagem!.corpo, "PL 1/2026: Teste");
  assert.equal(r3.mensagem!.url, "/?seguindo");
  // tipos desligados não avisam
  assert.equal(montarPush([a2], ["ausencia"], {}, "2026-12-05").mensagem, null);
});

test("contagem por tipo", () => {
  assert.equal(contar([voto("a", "x"), voto("b", "x"), { id: "ausencia:x", tipo: "ausencia", data: "x", titulo: "" }]), "2 votos, 1 dia com ausência");
});
