// Etapa 3 do pipe: baixa as ilustrações escolhidas (ilustracoes.json: { id, url } da IA de imagem) e grava
// public/figuras/<id>.svg, já vetorizado nas cores do site (vetorizar.ts). Junta autor e licença do retrato de origem em
// public/figuras/creditos.json, que o site mostra junto da imagem. Roda no GitHub Actions (figuras.yml).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { vetorizar } from "./vetorizar.ts";

const aqui = (p: string) => new URL(p, import.meta.url);
if (!existsSync(aqui("./ilustracoes.json"))) { console.log("sem ilustracoes.json, nada a baixar"); process.exit(0); }
const fontes: any[] = JSON.parse(readFileSync(aqui("./fontes.json"), "utf8"));
const lista: { id: string; url: string; modelo: string }[] = JSON.parse(readFileSync(aqui("./ilustracoes.json"), "utf8"));
const destino = aqui("../../public/figuras/");
mkdirSync(destino, { recursive: true });
const creditos: Record<string, unknown> = {};
for (const il of lista) {
  const fonte = fontes.find((f) => f.id === il.id);
  if (!fonte?.aceita) throw new Error(`${il.id}: retrato de origem sem licença livre`);
  // Links da IA expiram em horas: o que já foi vetorizado não é baixado de novo, só tem os créditos refeitos.
  const arq = new URL(`${il.id}.svg`, destino);
  if (!existsSync(arq)) {
    const r = await fetch(il.url);
    if (!r.ok) throw new Error(`${il.id}: ${r.status}`);
    const svg = await vetorizar(Buffer.from(await r.arrayBuffer()));
    writeFileSync(arq, svg);
    console.log(`${il.id}: ${Math.round(svg.length / 1024)} KB`);
  }
  creditos[il.id] = {
    retrato: fonte.pagina, autor: fonte.autor, licenca: fonte.licenca, licencaUrl: fonte.licencaUrl,
    ilustracao: `Ilustração gerada por IA (${il.modelo}) a partir do retrato e vetorizada`,
    compartilhaIgual: /by-sa/i.test(fonte.licenca),
  };
}
writeFileSync(new URL("creditos.json", destino), JSON.stringify(creditos, null, 2) + "\n");
