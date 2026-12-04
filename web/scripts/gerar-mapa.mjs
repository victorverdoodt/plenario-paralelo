// Gera src/dados/brasil.json: o contorno do Brasil (Natural Earth 1:50m, domínio público, via world-atlas)
// já projetado em graus. Rode só quando quiser trocar a resolução: o arquivo gerado vai para o Git.
import { readFileSync, writeFileSync } from "node:fs";
import { feature } from "topojson-client";

const topo = JSON.parse(readFileSync(new URL("../node_modules/world-atlas/countries-50m.json", import.meta.url)));
const paises = feature(topo, topo.objects.countries);
const brasil = paises.features.find((f) => f.id === "076");
if (!brasil) throw new Error("Brasil não encontrado no world-atlas");

const poligonos = brasil.geometry.type === "Polygon" ? [brasil.geometry.coordinates] : brasil.geometry.coordinates;
// Fica só o anel externo de cada polígono, arredondado em 0,01 grau, e ilhas muito pequenas saem.
const arred = (n) => Math.round(n * 100) / 100;
const area = (anel) => Math.abs(anel.reduce((s, [x1, y1], i) => { const [x2, y2] = anel[(i + 1) % anel.length]; return s + x1 * y2 - x2 * y1; }, 0) / 2);
const aneis = poligonos.map((p) => p[0]).filter((a) => area(a) > 0.05).map((a) => a.map(([lon, lat]) => [arred(lon), arred(lat)]));

writeFileSync(new URL("../src/dados/brasil.json", import.meta.url),
  JSON.stringify({ fonte: "Natural Earth 1:50m via world-atlas 2.0.2", aneis }));
console.log(`${aneis.length} polígonos, ${aneis.reduce((s, a) => s + a.length, 0)} pontos`);
