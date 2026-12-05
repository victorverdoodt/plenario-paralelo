// Gera src/dados/crescimento.json: a taxa de crescimento de cada lugar com prédios reais (capitais por UF e as cidades
// de predios/m/indice.json por código IBGE), a partir de ../data/ibge/municipios.json (Censo 2022 e estimativas do
// IBGE, coletados pela rodada diária). Roda antes do build: node --experimental-strip-types scripts/gerar-crescimento.ts
import { readFileSync, writeFileSync } from "node:fs";
import { taxaCrescimento, type PopulacaoMunicipio } from "../src/sim/crescimento.ts";

const aqui = (f: string) => new URL(f, import.meta.url);
type Municipio = PopulacaoMunicipio & { codigo: string; nome: string; uf: string };
const dados = JSON.parse(readFileSync(aqui("../../data/ibge/municipios.json"), "utf8")) as { fonte: string; coletado_em: string; municipios: Municipio[] };
const indice = JSON.parse(readFileSync(aqui("../public/predios/m/indice.json"), "utf8")) as { cidades: [string, string, string, number, number, number][] };
// as capitais vêm da tabela de geografia.ts, lida como texto (o módulo importa JSON, que o node não carrega sem atributo)
const UFS = [...readFileSync(aqui("../src/dados/geografia.ts"), "utf8").matchAll(/\{ uf: "([A-Z]{2})", capital: "([^"]+)"/g)]
  .map(([, uf, capital]) => ({ uf, capital }));
const porCodigo = new Map(dados.municipios.map((m) => [m.codigo, m]));
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const lugares: Record<string, number> = {};
const faltam: string[] = [];
const ultimo = (m: Municipio) => Math.max(...Object.keys(m.estimativas).map(Number));
for (const u of UFS) {
  const m = dados.municipios.find((x) => x.uf === u.uf && semAcento(x.nome) === semAcento(u.capital));
  if (m) lugares[u.uf] = Math.round(taxaCrescimento(m) * 1e5) / 1e5; else faltam.push(`${u.uf} ${u.capital}`);
}
for (const [cod, , nome] of indice.cidades) {
  const m = porCodigo.get(cod);
  if (m) lugares[cod] = Math.round(taxaCrescimento(m) * 1e5) / 1e5; else faltam.push(`${cod} ${nome}`);
}
const anos = dados.municipios.map(ultimo);
const saida = {
  fonte: dados.fonte,
  coletado_em: dados.coletado_em,
  ultima_estimativa: Math.max(...anos),
  // os prédios e as ruas são do release do Overture Maps de 2026-11-18: a mancha medida é a dessa data
  referencia_predios: "2026-11-18",
  nota: "Taxa anual contínua por ajuste log-linear nas estimativas do IBGE feitas depois do Censo 2022 (web/src/sim/crescimento.ts).",
  taxas: lugares,
};
writeFileSync(aqui("../src/dados/crescimento.json"), JSON.stringify(saida, null, 0) + "\n");
console.log(`crescimento.json: ${Object.keys(lugares).length} lugares` + (faltam.length ? `; sem dado: ${faltam.join(", ")}` : ""));
