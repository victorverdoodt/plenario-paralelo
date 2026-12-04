import brasil from "./brasil.json";

export type Uf =
  | "AC" | "AL" | "AM" | "AP" | "BA" | "CE" | "DF" | "ES" | "GO" | "MA" | "MG" | "MS" | "MT" | "PA"
  | "PB" | "PE" | "PI" | "PR" | "RJ" | "RN" | "RO" | "RR" | "RS" | "SC" | "SE" | "SP" | "TO";

export interface InfoUf {
  uf: Uf;
  capital: string;
  /** [lat, lon] da capital. */
  capitalPos: [number, number];
  regiao: "N" | "NE" | "CO" | "SE" | "S";
  populacao: number; // Censo 2022
  /** Pontos extras dentro do estado, para a divisão por proximidade ficar parecida com o mapa real. */
  sementes: [number, number][];
}

export const UFS: InfoUf[] = [
  { uf: "AC", capital: "Rio Branco", capitalPos: [-9.97, -67.81], regiao: "N", populacao: 830018, sementes: [[-9.0, -70.5]] },
  { uf: "AL", capital: "Maceió", capitalPos: [-9.67, -35.74], regiao: "NE", populacao: 3127683, sementes: [[-9.6, -36.7]] },
  { uf: "AM", capital: "Manaus", capitalPos: [-3.12, -60.02], regiao: "N", populacao: 3941613, sementes: [[-4.2, -64.7], [-6.5, -68.5], [-1.0, -66.5], [-7.0, -61.0]] },
  { uf: "AP", capital: "Macapá", capitalPos: [0.03, -51.07], regiao: "N", populacao: 733759, sementes: [[1.4, -51.8]] },
  { uf: "BA", capital: "Salvador", capitalPos: [-12.97, -38.5], regiao: "NE", populacao: 14141626, sementes: [[-12.5, -41.7], [-12.0, -45.0], [-15.5, -41.5], [-10.0, -41.5]] },
  { uf: "CE", capital: "Fortaleza", capitalPos: [-3.73, -38.52], regiao: "NE", populacao: 8794957, sementes: [[-5.2, -39.5], [-6.6, -39.6]] },
  { uf: "DF", capital: "Brasília", capitalPos: [-15.79, -47.88], regiao: "CO", populacao: 2817381, sementes: [] },
  { uf: "ES", capital: "Vitória", capitalPos: [-20.32, -40.34], regiao: "SE", populacao: 3833712, sementes: [[-19.6, -40.7]] },
  { uf: "GO", capital: "Goiânia", capitalPos: [-16.69, -49.26], regiao: "CO", populacao: 7056495, sementes: [[-15.2, -50.0], [-14.0, -48.5], [-18.0, -50.5]] },
  { uf: "MA", capital: "São Luís", capitalPos: [-2.53, -44.3], regiao: "NE", populacao: 6776699, sementes: [[-5.0, -45.3], [-7.5, -46.0]] },
  { uf: "MG", capital: "Belo Horizonte", capitalPos: [-19.92, -43.94], regiao: "SE", populacao: 20539989, sementes: [[-18.5, -44.6], [-16.0, -44.0], [-19.0, -48.0], [-21.5, -45.0]] },
  { uf: "MS", capital: "Campo Grande", capitalPos: [-20.47, -54.62], regiao: "CO", populacao: 2757013, sementes: [[-21.0, -55.5], [-19.0, -56.5]] },
  { uf: "MT", capital: "Cuiabá", capitalPos: [-15.6, -56.1], regiao: "CO", populacao: 3658649, sementes: [[-12.9, -56.0], [-11.0, -59.0], [-11.0, -53.0], [-15.0, -53.0]] },
  { uf: "PA", capital: "Belém", capitalPos: [-1.46, -48.49], regiao: "N", populacao: 8120131, sementes: [[-3.9, -52.5], [-6.0, -55.5], [-1.0, -55.0], [-7.0, -51.0]] },
  { uf: "PB", capital: "João Pessoa", capitalPos: [-7.12, -34.86], regiao: "NE", populacao: 3974687, sementes: [[-7.2, -36.8], [-7.0, -38.0]] },
  { uf: "PE", capital: "Recife", capitalPos: [-8.05, -34.88], regiao: "NE", populacao: 9058931, sementes: [[-8.4, -37.9], [-8.4, -39.8]] },
  { uf: "PI", capital: "Teresina", capitalPos: [-5.09, -42.8], regiao: "NE", populacao: 3271199, sementes: [[-7.6, -42.7], [-9.3, -44.0]] },
  { uf: "PR", capital: "Curitiba", capitalPos: [-25.43, -49.27], regiao: "S", populacao: 11444380, sementes: [[-24.6, -51.6], [-24.0, -53.0]] },
  { uf: "RJ", capital: "Rio de Janeiro", capitalPos: [-22.91, -43.17], regiao: "SE", populacao: 16055174, sementes: [[-22.3, -42.5]] },
  { uf: "RN", capital: "Natal", capitalPos: [-5.79, -35.21], regiao: "NE", populacao: 3302729, sementes: [[-5.8, -36.7]] },
  { uf: "RO", capital: "Porto Velho", capitalPos: [-8.76, -63.9], regiao: "N", populacao: 1581196, sementes: [[-10.9, -62.8], [-12.0, -61.5]] },
  { uf: "RR", capital: "Boa Vista", capitalPos: [2.82, -60.67], regiao: "N", populacao: 636707, sementes: [[1.5, -61.4], [3.5, -61.5]] },
  { uf: "RS", capital: "Porto Alegre", capitalPos: [-30.03, -51.23], regiao: "S", populacao: 10882965, sementes: [[-29.7, -53.2], [-28.5, -55.0], [-31.5, -53.5]] },
  { uf: "SC", capital: "Florianópolis", capitalPos: [-27.59, -48.55], regiao: "S", populacao: 7610361, sementes: [[-27.2, -50.3], [-26.9, -52.5]] },
  { uf: "SE", capital: "Aracaju", capitalPos: [-10.91, -37.07], regiao: "NE", populacao: 2210004, sementes: [[-10.6, -37.4]] },
  { uf: "SP", capital: "São Paulo", capitalPos: [-23.55, -46.63], regiao: "SE", populacao: 44411238, sementes: [[-22.2, -48.7], [-21.5, -50.5]] },
  { uf: "TO", capital: "Palmas", capitalPos: [-10.18, -48.33], regiao: "N", populacao: 1511460, sementes: [[-8.0, -48.3], [-12.0, -47.8], [-6.5, -48.0]] },
];

export const POR_UF = new Map(UFS.map((u) => [u.uf, u]));

/** Graus para unidades da cena: x cresce para leste, z para o sul. Centro perto de Brasília. */
export const ESCALA = 1;
export function projetar(lat: number, lon: number): [number, number] {
  return [(lon + 52) * ESCALA, -(lat + 14) * ESCALA];
}

const aneis = (brasil as unknown as { aneis: [number, number][][] }).aneis;

/** Ponto dentro do contorno do Brasil (lon, lat), por ray casting. */
export function dentroDoBrasil(lat: number, lon: number): boolean {
  let dentro = false;
  for (const anel of aneis) {
    for (let i = 0, j = anel.length - 1; i < anel.length; j = i++) {
      const [xi, yi] = anel[i];
      const [xj, yj] = anel[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) dentro = !dentro;
    }
  }
  return dentro;
}

const TODAS_SEMENTES: { uf: Uf; lat: number; lon: number }[] = UFS.flatMap((u) => [
  { uf: u.uf, lat: u.capitalPos[0], lon: u.capitalPos[1] },
  ...u.sementes.map(([lat, lon]) => ({ uf: u.uf, lat, lon })),
]);

/** UF aproximada de um ponto: a semente mais próxima. Uma caricatura do mapa, não a fronteira real. */
export function ufDoPonto(lat: number, lon: number): Uf {
  let melhor = TODAS_SEMENTES[0];
  let menor = Infinity;
  for (const s of TODAS_SEMENTES) {
    const d = (s.lat - lat) ** 2 + (s.lon - lon) ** 2;
    if (d < menor) { menor = d; melhor = s; }
  }
  return melhor.uf;
}

export type Bioma = "amazonia" | "cerrado" | "caatinga" | "mata_atlantica" | "pantanal" | "pampa";

/** Bioma aproximado, só para a cor do terreno e o tipo de árvore. */
export function biomaDoPonto(latReal: number, lonReal: number): Bioma {
  // Um pouco de ruído na posição para as fronteiras entre biomas não ficarem retas.
  const lat = latReal + Math.sin(lonReal * 1.7 + latReal * 0.6) * 0.9 + Math.sin(lonReal * 4.1) * 0.35;
  const lon = lonReal + Math.cos(latReal * 1.3 - lonReal * 0.4) * 0.9 + Math.sin(latReal * 3.7) * 0.35;
  if (lat < -29.5 && lon < -50.5) return "pampa";
  if (lat < -16 && lat > -22 && lon < -55.5 && lon > -58.5) return "pantanal";
  if (lat > -10 && lon < -47) return "amazonia";
  if (lat > -13.5 && lon < -56) return "amazonia";
  if (lat > -16.5 && lat < -2.5 && lon > -44.5 && lon < -36.2) return "caatinga";
  const litoral = lon > -48 - (lat + 20) * 0.35;
  if ((lat < -18 && lon > -49) || (lat < -22) || (litoral && lat < -6)) return "mata_atlantica";
  return "cerrado";
}

/** Ligações entre capitais para as estradas (vizinhos aproximados). */
export const ESTRADAS: [Uf, Uf][] = [
  ["SP", "RJ"], ["SP", "MG"], ["SP", "PR"], ["SP", "MS"], ["SP", "GO"], ["RJ", "MG"], ["RJ", "ES"], ["MG", "ES"],
  ["MG", "BA"], ["MG", "DF"], ["MG", "GO"], ["DF", "GO"], ["GO", "MT"], ["GO", "TO"], ["MT", "MS"], ["MT", "RO"],
  ["RO", "AC"], ["RO", "AM"], ["AM", "RR"], ["PA", "TO"], ["PA", "MA"], ["PA", "AP"], ["MA", "PI"], ["MA", "TO"],
  ["PI", "CE"], ["CE", "RN"], ["RN", "PB"], ["PB", "PE"], ["PE", "AL"], ["AL", "SE"], ["SE", "BA"], ["BA", "PI"],
  ["BA", "TO"], ["PR", "SC"], ["SC", "RS"], ["PR", "MS"], ["DF", "TO"], ["PE", "PI"], ["CE", "PE"],
];
