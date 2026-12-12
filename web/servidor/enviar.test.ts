// Rodar: npm run test:api
import { test } from "node:test";
import assert from "node:assert/strict";
import { enviarTodas, type LinhaInscricao, type Mensagem } from "./enviar.ts";
import type { Atividade } from "../src/seguir.ts";

const atividade = (id: string): Atividade | null => id === "camara:1" ? {
  id, casa: "camara", nome: "Fulana", desde: "2026-09-13", ate: "2026-12-12",
  resumo: { votacoes: 2, votou: 1, ausente: 1, justificadas: 0, gastos: 0 },
  eventos: [
    { id: "ausencia:2026-12-11", tipo: "ausencia", data: "2026-12-11", titulo: "Não votou em 1 de 2 votações", assinatura: "1/2" },
    { id: "voto:camara:9-1", tipo: "voto", data: "2026-12-10", titulo: "Votou SIM" },
    { id: "voto:camara:8-1", tipo: "voto", data: "2026-11-01", titulo: "Votou NÃO" },
  ],
} : null;

const linha = (endpoint: string, extra: Partial<LinhaInscricao> = {}): LinhaInscricao => ({
  endpoint, p256dh: "k", auth: "a", seguindo: JSON.stringify(["camara:1", "camara:999"]), tipos: JSON.stringify(["voto", "ausencia"]),
  enviados: "{}", criado_em: "2026-12-01T10:00:00Z", ...extra,
});

test("um aviso por inscrição, inscrição morta apagada, falha temporária tenta amanhã", async () => {
  const mandadas: [string, Mensagem][] = [];
  const status: Record<string, number> = { "https://fcm.googleapis.com/ok": 201, "https://fcm.googleapis.com/morta": 410, "https://fcm.googleapis.com/fora": 503 };
  const r = await enviarTodas(
    [linha("https://fcm.googleapis.com/ok"), linha("https://fcm.googleapis.com/morta"), linha("https://fcm.googleapis.com/fora"),
      linha("https://fcm.googleapis.com/o'brien", { tipos: JSON.stringify(["gasto"]) })],
    atividade, async (i, m) => { mandadas.push([i.endpoint, m]); return status[i.endpoint] ?? 201; }, new Date("2026-12-12T12:00:00Z"));
  assert.deepEqual({ avisos: r.avisos, expiradas: r.expiradas, falhas: r.falhas, semNovidade: r.semNovidade }, { avisos: 1, expiradas: 1, falhas: 1, semNovidade: 1 });
  assert.equal(mandadas.length, 3);
  // o voto de novembro é de antes da semana: não entra
  assert.equal(mandadas[0][1].corpo, "Fulana: 1 voto, 1 dia com ausência");
  assert.ok(r.sql.some((s) => s.startsWith("DELETE FROM inscricoes_push WHERE endpoint = 'https://fcm.googleapis.com/morta'")));
  const upd = r.sql.find((s) => s.includes("'https://fcm.googleapis.com/ok'"))!;
  assert.match(upd, /ultimo_envio = '2026-12-12'/);
  assert.ok(!r.sql.some((s) => s.includes("/fora'")));
  // aspas no texto são escapadas
  assert.ok(r.sql.some((s) => s.includes("'https://fcm.googleapis.com/o''brien'")));
});

test("o que aconteceu antes de ligar os avisos não vira aviso", async () => {
  const mandadas: Mensagem[] = [];
  const r = await enviarTodas([linha("https://fcm.googleapis.com/novo", { criado_em: "2026-12-11T20:00:00Z" })], atividade,
    async (_i, m) => { mandadas.push(m); return 201; }, new Date("2026-12-12T12:00:00Z"));
  assert.equal(mandadas.length, 1);
  assert.equal(mandadas[0].titulo, "Fulana: Não votou em 1 de 2 votações");
  assert.equal(r.avisos, 1);
});
