// Etapa 3 do pipe (ADR-7): a ilustração da IA vira vetor. Encaixa cada pixel na cor mais próxima da paleta do site
// e traça as manchas como curvas (vtracer), num SVG leve. A paleta fixa garante o mesmo visual em todas as figuras,
// mesmo que a IA escorregue um pouco nas cores.
import sharp from "sharp";
import { ColorMode, Hierarchical, PathSimplifyMode, vectorizeRaw } from "@neplex/vectorizer";

export const PALETA = ["#1f3a5f", "#3b6ea5", "#e7e1cf", "#fdf6e3", "#ffcf4a"].map((h) =>
  [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)));

export async function vetorizar(imagem: Buffer, lado = 512): Promise<string> {
  const { data } = await sharp(imagem).resize(lado, lado, { fit: "cover", position: "attention" })
    .median(3).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  for (let i = 0; i < data.length; i += 4) {
    let melhor = PALETA[0], dist = Infinity;
    for (const c of PALETA) {
      const d = (data[i] - c[0]) ** 2 + (data[i + 1] - c[1]) ** 2 + (data[i + 2] - c[2]) ** 2;
      if (d < dist) { dist = d; melhor = c; }
    }
    data[i] = melhor[0]; data[i + 1] = melhor[1]; data[i + 2] = melhor[2]; data[i + 3] = 255;
  }
  const svg = await vectorizeRaw(data, { width: lado, height: lado }, {
    colorMode: ColorMode.Color, hierarchical: Hierarchical.Stacked, filterSpeckle: 6, colorPrecision: 8,
    layerDifference: 8, mode: PathSimplifyMode.Spline, cornerThreshold: 60, lengthThreshold: 4, maxIterations: 10,
    spliceThreshold: 45, pathPrecision: 1,
  });
  return svg.replace(/<svg([^>]*)width="\d+" height="\d+"/, `<svg$1viewBox="0 0 ${lado} ${lado}"`);
}
