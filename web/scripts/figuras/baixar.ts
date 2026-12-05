// Etapa 3 do pipe: baixa as ilustrações escolhidas (ilustracoes.json: { id, url } da IA de imagem) e grava
// public/figuras/<id>.webp em 384×384, leve para o celular. Junta autor e licença do retrato de origem em
// public/figuras/creditos.json, que o site mostra junto da imagem. Roda no GitHub Actions (figuras.yml).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import sharp from "sharp";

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
  const r = await fetch(il.url);
  if (!r.ok) throw new Error(`${il.id}: ${r.status}`);
  await sharp(Buffer.from(await r.arrayBuffer())).resize(384, 384, { fit: "cover", position: "attention" })
    .webp({ quality: 82 }).toFile(new URL(`${il.id}.webp`, destino).pathname);
  creditos[il.id] = {
    retrato: fonte.pagina, autor: fonte.autor, licenca: fonte.licenca, licencaUrl: fonte.licencaUrl,
    ilustracao: `Ilustração gerada por IA (${il.modelo}) a partir do retrato`,
    compartilhaIgual: /sa/i.test(fonte.licenca),
  };
  console.log(`${il.id}: ok`);
}
writeFileSync(new URL("creditos.json", destino), JSON.stringify(creditos, null, 2) + "\n");
