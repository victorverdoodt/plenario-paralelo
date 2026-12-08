// Etapa 1 do pipe de ilustrações dos pensadores (ADR-7): acha no Wikidata a pessoa certa (confere nascimento e morte
// com `anos`), pega o retrato oficial (P18) no Wikimedia Commons e guarda URL, autor e licença. Só licença livre
// (domínio público, CC0, CC BY, CC BY-SA) é aceita; o resto fica marcado e a figura segue sem imagem.
// Roda no GitHub Actions (figuras.yml), porque precisa de internet. Saída: scripts/figuras/fontes.json.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { FIGURAS } from "../../src/sim/ideologias.ts";

const UA = { "User-Agent": "figuras-pipeline/1.0 (retratos com licença livre)" };
// "No restrictions" é a marca do Commons para acervos públicos sem restrição de direitos (ex.: Nationaal Archief).
const LIVRE = /^(public domain|pd\b|pd-|cc0|no restrictions|cc[ -]by(-sa)?[ -]\d)/i;

const espera = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
// Uma chamada por vez, com folga entre elas; em 429/503 respeita o Retry-After.
async function json(url: string): Promise<any> {
  let ultimo = 0;
  for (let t = 0; t < 6; t++) {
    await espera(400);
    const r = await fetch(url, { headers: UA });
    if (r.ok) return r.json();
    ultimo = r.status;
    await espera(1000 * (Number(r.headers.get("retry-after")) || 5 * (t + 1)));
  }
  throw new Error(`HTTP ${ultimo}: ${url}`);
}
const ano = (claim: any): number | null => {
  const t = claim?.mainsnak?.datavalue?.value?.time as string | undefined;
  return t ? Number(t.slice(1, 5)) : null;
};
const limpa = (html?: string) => {
  const t = (html ?? "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();
  // O Commons às vezes repete o texto ("Unknown authorUnknown author").
  const meio = t.length / 2;
  return t.length % 2 === 0 && t.slice(0, meio) === t.slice(meio) ? t.slice(0, meio) : t;
};

const arquivoFontes = new URL("./fontes.json", import.meta.url);
// O Wikidata muda (retrato trocado ou tirado, busca que deixa de achar). Se hoje não achar retrato e a rodada anterior
// tinha um aceito, fica o anterior: é dele que a ilustração já feita saiu, e é ele que os créditos têm de citar.
const anteriores: any[] = existsSync(arquivoFontes) ? JSON.parse(readFileSync(arquivoFontes, "utf8")) : [];
const saida: object[] = [];
for (const f of FIGURAS) {
  let r: any;
  try { r = await buscar(f); } catch (e) { r = { id: f.id, aceita: false, motivo: String(e) }; console.log(`${f.id}: erro ${e}`); }
  const antes = anteriores.find((a) => a.id === f.id);
  if (!r.qid && antes?.aceita) { console.log(`${f.id}: ${r.motivo}; mantém o retrato anterior (${antes.licenca})`); r = antes; }
  else if (!r.qid) console.log(`${f.id}: ${r.motivo}`);
  saida.push(r);
}
writeFileSync(arquivoFontes, JSON.stringify(saida, null, 2) + "\n");

async function buscar(f: (typeof FIGURAS)[number]) {
  const [nasc, morte] = f.anos.split("–").map(Number);
  const busca = await json(`https://www.wikidata.org/w/api.php?action=wbsearchentities&format=json&language=pt&uselang=pt&limit=7&search=${encodeURIComponent(f.nome)}`);
  let achou: { qid: string; arquivo: string } | null = null;
  for (const s of busca.search ?? []) {
    const e = (await json(`https://www.wikidata.org/wiki/Special:EntityData/${s.id}.json`)).entities[s.id];
    if (ano(e.claims?.P569?.[0]) !== nasc || ano(e.claims?.P570?.[0]) !== morte) continue;
    const arquivo = e.claims?.P18?.[0]?.mainsnak?.datavalue?.value;
    if (arquivo) { achou = { qid: s.id, arquivo }; break; }
  }
  if (!achou) return { id: f.id, aceita: false, motivo: "sem retrato no Wikidata" };
  const q = await json(`https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=1024&titles=${encodeURIComponent("File:" + achou.arquivo)}`);
  const info = (Object.values(q.query.pages)[0] as any).imageinfo?.[0];
  const m = info?.extmetadata ?? {};
  const licenca = limpa(m.LicenseShortName?.value);
  const aceita = LIVRE.test(licenca);
  console.log(`${f.id}: ${aceita ? "ok" : "recusada"} (${licenca || "?"})`);
  return {
    id: f.id, qid: achou.qid, arquivo: achou.arquivo, aceita, licenca,
    autor: limpa(m.Artist?.value) || "desconhecido", licencaUrl: m.LicenseUrl?.value ?? null,
    pagina: info?.descriptionurl, url: info?.thumburl ?? info?.url,
    ...(aceita ? {} : { motivo: "licença não livre" }),
  };
}
