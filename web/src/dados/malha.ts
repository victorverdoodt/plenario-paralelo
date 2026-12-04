// Dados reais por hexágono (scripts/geo/gerar_hexes.py): estado pelo contorno do Natural Earth 1:10m, altitude média
// do Copernicus DEM 90 m, cobertura do solo do ESA WorldCover 2021, e os traçados de rios e rodovias.
// A grade é a mesma do site (mesmo raio e mesma origem), então cada hex do diorama acha o seu pela posição.
import dados from "./hexes.json";
import type { Uf } from "./geografia";

export interface HexReal {
  uf: Uf;
  altitude: number;
  floresta: number; arbusto: number; campo: number; agro: number; urbano: number; solo: number; agua: number; alagado: number;
}

const RAIO = dados.raio;
const PASSO_LAT = 1.5 * RAIO;
const LARG = Math.sqrt(3) * RAIO;
const chave = (lat: number, lon: number) => `${Math.round(lat / PASSO_LAT)}:${Math.round(lon / (LARG / 2))}`;

const POR_POSICAO = new Map<string, HexReal>();
for (const h of dados.hexes as number[][]) {
  const [lat, lon, uf, altitude, floresta, arbusto, campo, agro, urbano, solo, agua, alagado] = h;
  POR_POSICAO.set(chave(lat, lon), { uf: dados.ufs[uf] as Uf, altitude, floresta, arbusto, campo, agro, urbano, solo, agua, alagado });
}

/** O hex real nesta posição da grade, ou null se ficou de fora (mar ou borda). */
export function hexReal(lat: number, lon: number): HexReal | null {
  return POR_POSICAO.get(chave(lat, lon)) ?? null;
}

/** Traçados [lat, lon] dos rios principais e das rodovias (Natural Earth 1:10m, simplificados). */
export const RIOS = dados.rios as [number, number][][];
export const RODOVIAS = (dados.estradas ?? []) as [number, number][][];
export const FONTES_MALHA = dados.fontes as Record<string, string>;
