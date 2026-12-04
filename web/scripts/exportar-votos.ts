// Exporta os votos da plataforma, agregados, para data/votos-cidadaos/<proposição>.json (ADR-4).
// Roda na rodada diária, antes da simulação: o motor usa esses votos nas sociedades direta e ponderada.
// Rodar: node --experimental-strip-types scripts/exportar-votos.ts [pasta]   (precisa do wrangler logado ou do token)
// Não imprime contagens: só quantas proposições saíram.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { agregar, consulta, type CelulaD1 } from "../servidor/agregar.ts";

const pasta = process.argv[2] ?? "../data/votos-cidadaos";
// Datas de abertura de cada proposição (gravadas antes pelo comando "abertas"), para o peso por conta (ADR-8).
const arqAbertas = process.argv[3] ?? "../out/abertas.json";
const abertas = existsSync(arqAbertas) ? (JSON.parse(readFileSync(arqAbertas, "utf8")) as { id: string; abertaDesde: string }[]) : [];
const banco = process.env.D1_BANCO ?? "plenario-paralelo-votos";
const bruto = execFileSync("npx", ["--yes", "wrangler@4", "d1", "execute", banco, "--remote", "--json", "--command", consulta(abertas).replace(/\s+/g, " ")],
  { encoding: "utf8", stdio: ["ignore", "pipe", "inherit"], maxBuffer: 64 * 1024 * 1024 });
const resposta = JSON.parse(bruto) as { results: CelulaD1[]; success: boolean }[];
if (!resposta[0]?.success) throw new Error("a consulta ao D1 falhou");
const saida = agregar(resposta[0].results);

mkdirSync(pasta, { recursive: true });
// O arquivo de cada proposição é refeito do zero: voto trocado ou apagado (LGPD) some no dia seguinte.
for (const f of readdirSync(pasta)) if (f.endsWith(".json")) rmSync(join(pasta, f));
for (const [prop, votos] of Object.entries(saida)) writeFileSync(join(pasta, `${prop}.json`), JSON.stringify(votos, null, 2) + "\n");
console.log(`votos da plataforma: ${Object.keys(saida).length} proposição(ões) com pelo menos 10 votos exportada(s)`);
