// Manda os avisos do dia a quem segue parlamentares e ligou a notificação no aparelho (web push).
// Roda na rodada diária, depois de publicar o site: as novidades já estão no ar quando o aviso chega.
// Rodar: node --experimental-strip-types scripts/enviar-notificacoes.ts ../out/parlamentares
// Precisa do wrangler logado (ou do token) e de VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_ASSUNTO no ambiente.
// Não imprime endpoints nem quem é seguido: só as contagens.
import { execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import webpush from "web-push";
import { enviarTodas, type LinhaInscricao } from "../servidor/enviar.ts";
import { arquivoDe, idValido, type Atividade } from "../src/seguir.ts";

const pasta = process.argv[2] ?? "../out/parlamentares";
const banco = process.env.D1_BANCO ?? "plenario-paralelo-votos";
const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY } = process.env;
if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) throw new Error("faltam VAPID_PUBLIC_KEY e VAPID_PRIVATE_KEY");
webpush.setVapidDetails(process.env.VAPID_ASSUNTO || "https://plenario-paralelo.pages.dev", VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

const wrangler = (...args: string[]) => execFileSync("npx", ["--yes", "wrangler@4", "d1", "execute", banco, "--remote", ...args],
  { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 });

// Inscrição ligada a uma conta usa a lista da conta (a mesma em todos os aparelhos); sem conta, a dela.
const bruto = wrangler("--json", "--command",
  "SELECT i.endpoint, i.p256dh, i.auth, COALESCE(s.seguindo, i.seguindo) AS seguindo, COALESCE(s.tipos, i.tipos) AS tipos, " +
  "i.enviados, i.criado_em FROM inscricoes_push i LEFT JOIN seguindo_conta s ON s.usuario_id = i.usuario_id");
const resposta = JSON.parse(bruto) as { results: LinhaInscricao[]; success: boolean }[];
if (!resposta[0]?.success) throw new Error("a consulta ao D1 falhou");

const cache = new Map<string, Atividade | null>();
const atividade = (id: string) => {
  if (!idValido(id)) return null;
  if (!cache.has(id)) {
    const arq = join(pasta, arquivoDe(id));
    cache.set(id, existsSync(arq) ? JSON.parse(readFileSync(arq, "utf8")) as Atividade : null);
  }
  return cache.get(id)!;
};

const r = await enviarTodas(resposta[0].results, atividade, async (inscricao, m) => {
  try {
    const res = await webpush.sendNotification(inscricao, JSON.stringify(m), { TTL: 24 * 3600, urgency: "normal", topic: "seguindo" });
    return res.statusCode;
  } catch (e) {
    return (e as { statusCode?: number }).statusCode ?? 0;
  }
}, new Date());

if (r.sql.length) {
  const dir = mkdtempSync(join(tmpdir(), "push-"));
  try {
    writeFileSync(join(dir, "atualiza.sql"), r.sql.join("\n") + "\n");
    wrangler("--file", join(dir, "atualiza.sql"));
  } finally { rmSync(dir, { recursive: true, force: true }); }
}
console.log(`avisos: ${r.avisos} enviados, ${r.semNovidade} sem novidade, ${r.expiradas} inscrições expiradas apagadas, ${r.falhas} falhas (tentam amanhã)`);
