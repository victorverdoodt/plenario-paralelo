// Traduz os indicadores nacionais da simulação em números que dá para sentir: mortes violentas por estado,
// pessoas na pobreza, renda por pessoa. A base de cada UF é oficial; o que a simulação muda é só a variação.
// As elasticidades abaixo são SUPOSIÇÕES de visualização, documentadas em docs/metodologia.md ("Mapa vivo").

export const FONTES_IMPACTO = {
  mvi: {
    titulo: "Anuário Brasileiro de Segurança Pública 2025 (FBSP), mortes violentas intencionais em 2024",
    url: "https://forumseguranca.org.br/anuario-brasileiro-seguranca-publica/",
  },
  pobreza: {
    titulo: "IBGE, Síntese de Indicadores Sociais 2025 (PNAD Contínua 2024), linhas do Banco Mundial US$ 8,30 e US$ 3,00 PPC 2021",
    url: "https://www.ibge.gov.br/estatisticas/sociais/populacao/9221-sintese-de-indicadores-sociais.html",
  },
  renda: {
    titulo: "IBGE, rendimento domiciliar per capita 2025 por UF (PNAD Contínua)",
    url: "https://agenciadenoticias.ibge.gov.br/agencia-sala-de-imprensa/46915-ibge-divulga-o-rendimento-domiciliar-per-capita-e-o-coeficiente-de-desequilibrio-regional-de-2025.html",
  },
  clima: { titulo: "Open-Meteo (CC BY 4.0), tempo agora nas capitais", url: "https://open-meteo.com/" },
  gini: {
    titulo: "IBGE, PNAD Contínua 2025, índice de Gini do rendimento domiciliar per capita por UF (SIDRA, tabela 7435)",
    url: "https://sidra.ibge.gov.br/tabela/7435",
  },
  ideb: {
    titulo: "INEP, Ideb 2025 dos anos finais do ensino fundamental por UF (divulgado em 5/8/2026)",
    url: "https://www.gov.br/inep/pt-br/areas-de-atuacao/pesquisas-estatisticas-e-indicadores/ideb/resultados",
  },
  ar: {
    titulo: "Open-Meteo Air Quality, modelo CAMS (Copernicus), PM2,5 agora nas capitais. Modelo global de ~45 km, não medição de estação",
    url: "https://open-meteo.com/en/docs/air-quality-api",
  },
} as const;

export interface BaseUf {
  /** Mortes violentas intencionais por 100 mil habitantes no ano. */
  mvi: number;
  /** % da população abaixo de US$ 8,30 por dia (PPC 2021). */
  pobreza: number;
  /** % abaixo de US$ 3,00 por dia (PPC 2021). */
  extrema: number;
  /** Rendimento domiciliar per capita mensal, R$. */
  renda: number;
  /** Índice de Gini do rendimento domiciliar per capita (PNAD Contínua 2025). */
  gini: number;
  /** Ideb 2025 dos anos finais do fundamental (0 a 10). PR (5,9) veio do texto da imprensa: conferir na planilha do INEP. */
  ideb: number;
}

export const BASE_UF: Record<string, BaseUf> = {
  AC: { mvi: 20.3, pobreza: 49.3, extrema: 10.2, renda: 1392, gini: 0.509, ideb: 4.9 },
  AL: { mvi: 35.4, pobreza: 47.2, extrema: 9.4, renda: 1422, gini: 0.512, ideb: 5.3 },
  AM: { mvi: 27.4, pobreza: 45.3, extrema: 7.3, renda: 1484, gini: 0.488, ideb: 4.9 },
  AP: { mvi: 45.1, pobreza: 42.3, extrema: 5.0, renda: 1697, gini: 0.496, ideb: 4.6 },
  BA: { mvi: 40.6, pobreza: 40.8, extrema: 7.8, renda: 1465, gini: 0.466, ideb: 4.5 },
  CE: { mvi: 37.5, pobreza: 47.3, extrema: 10.3, renda: 1390, gini: 0.506, ideb: 5.7 },
  DF: { mvi: 8.9, pobreza: 17.6, extrema: 2.7, renda: 4538, gini: 0.570, ideb: 5.1 },
  ES: { mvi: 23.9, pobreza: 22.2, extrema: 2.8, renda: 2249, gini: 0.480, ideb: 5.4 },
  GO: { mvi: 18.8, pobreza: 19.8, extrema: 2.2, renda: 2407, gini: 0.479, ideb: 5.7 },
  MA: { mvi: 30.4, pobreza: 51.7, extrema: 14.1, renda: 1219, gini: 0.491, ideb: 4.7 },
  MG: { mvi: 15.1, pobreza: 19.9, extrema: 2.9, renda: 2353, gini: 0.473, ideb: 5.5 },
  MS: { mvi: 18.7, pobreza: 19.1, extrema: 1.9, renda: 2454, gini: 0.457, ideb: 5.0 },
  MT: { mvi: 29.8, pobreza: 15.2, extrema: 2.2, renda: 2335, gini: 0.439, ideb: 5.1 },
  PA: { mvi: 29.5, pobreza: 44.2, extrema: 8.0, renda: 1420, gini: 0.492, ideb: 4.8 },
  PB: { mvi: 25.6, pobreza: 43.6, extrema: 6.9, renda: 1543, gini: 0.507, ideb: 4.9 },
  PE: { mvi: 36.2, pobreza: 46.0, extrema: 9.3, renda: 1600, gini: 0.520, ideb: 5.1 },
  PI: { mvi: 20.3, pobreza: 42.5, extrema: 6.6, renda: 1546, gini: 0.508, ideb: 5.4 },
  PR: { mvi: 18.4, pobreza: 15.8, extrema: 2.3, renda: 2762, gini: 0.470, ideb: 5.9 },
  RJ: { mvi: 22.1, pobreza: 21.9, extrema: 3.8, renda: 2794, gini: 0.543, ideb: 5.1 },
  RN: { mvi: 24.2, pobreza: 40.2, extrema: 7.9, renda: 1819, gini: 0.540, ideb: 4.6 },
  RO: { mvi: 26.1, pobreza: 24.9, extrema: 2.5, renda: 1991, gini: 0.458, ideb: 4.8 },
  RR: { mvi: 18.6, pobreza: 42.8, extrema: 8.3, renda: 1878, gini: 0.506, ideb: 4.4 },
  RS: { mvi: 15.0, pobreza: 13.2, extrema: 1.8, renda: 2839, gini: 0.468, ideb: 5.4 },
  SC: { mvi: 8.5, pobreza: 9.6, extrema: 1.5, renda: 2809, gini: 0.425, ideb: 5.4 },
  SE: { mvi: 22.8, pobreza: 41.4, extrema: 6.8, renda: 1697, gini: 0.532, ideb: 4.8 },
  SP: { mvi: 8.2, pobreza: 15.4, extrema: 2.6, renda: 2956, gini: 0.491, ideb: 5.5 },
  TO: { mvi: 19.8, pobreza: 29.8, extrema: 5.4, renda: 2036, gini: 0.472, ideb: 4.9 },
};

/**
 * Elasticidades (SUPOSIÇÕES). Pobreza: −1,5 em relação à renda e +2 em relação ao Gini, na faixa citada pela
 * literatura de crescimento e pobreza (Bourguignon, 2003); a extrema pobreza responde mais. Violência: proporcional
 * ao "déficit" do índice de segurança (100 − índice), que começa em 50.
 */
export const ELASTICIDADE = {
  pobrezaRenda: -1.5, pobrezaGini: 2.0,
  extremaRenda: -2.0, extremaGini: 3.0,
} as const;

export interface Multiplicadores { violencia: number; renda: number; gini: number; educacao: number }

const limitar = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

/** Quanto cada coisa mudou em relação ao começo da simulação, a partir dos indicadores nacionais. */
export function multiplicadores(ind: Record<string, number>, inicial: Record<string, number>): Multiplicadores {
  const seg0 = inicial["seguranca"] ?? 50, seg = ind["seguranca"] ?? seg0;
  const r0 = inicial["renda_media"] ?? 1, r = ind["renda_media"] ?? r0;
  const g0 = inicial["desigualdade"] ?? 1, g = ind["desigualdade"] ?? g0;
  const e0 = inicial["educacao"] ?? 1, e = ind["educacao"] ?? e0;
  return {
    violencia: limitar((100 - seg) / Math.max(1, 100 - seg0), 0.1, 3),
    renda: limitar(r / Math.max(1e-9, r0), 0.2, 5),
    gini: limitar(g / Math.max(1e-9, g0), 0.5, 2),
    educacao: limitar(e / Math.max(1e-9, e0), 0.5, 2),
  };
}

export interface ImpactoUf {
  uf: string;
  populacao: number;
  /** Mortes violentas por ano no estado, no ritmo do dia simulado. */
  mortesAno: number;
  taxaMvi: number;
  pobrezaPct: number;
  pobres: number;
  extremaPct: number;
  extremos: number;
  renda: number;
  /** Gini do estado, movido pela mesma variação do Gini nacional da simulação. */
  gini: number;
  /** Ideb dos anos finais do estado, movido pela variação do indicador educacao. */
  ideb: number;
}

export function impactoUf(uf: string, populacao: number, m: Multiplicadores): ImpactoUf {
  const b = BASE_UF[uf];
  const taxaMvi = b.mvi * m.violencia;
  const fator = (er: number, eg: number) => Math.pow(m.renda, er) * Math.pow(m.gini, eg);
  const pobrezaPct = limitar(b.pobreza * fator(ELASTICIDADE.pobrezaRenda, ELASTICIDADE.pobrezaGini), 0, 100);
  const extremaPct = limitar(b.extrema * fator(ELASTICIDADE.extremaRenda, ELASTICIDADE.extremaGini), 0, pobrezaPct);
  return {
    uf, populacao, taxaMvi,
    mortesAno: (taxaMvi * populacao) / 100_000,
    pobrezaPct, pobres: (pobrezaPct / 100) * populacao,
    extremaPct, extremos: (extremaPct / 100) * populacao,
    renda: b.renda * m.renda,
    gini: limitar(b.gini * m.gini, 0, 1),
    ideb: limitar(b.ideb * m.educacao, 0, 10),
  };
}

export interface ImpactoBrasil {
  porUf: Map<string, ImpactoUf>;
  mortesAno: number;
  pobres: number;
  extremos: number;
  populacao: number;
  /** Renda média ponderada pela população. */
  renda: number;
  /** Minutos entre uma morte violenta e outra, em média. */
  minutosPorMorte: number;
}

export function impactoBrasil(populacoes: Record<string, number>, m: Multiplicadores): ImpactoBrasil {
  const porUf = new Map<string, ImpactoUf>();
  let mortesAno = 0, pobres = 0, extremos = 0, populacao = 0, massa = 0;
  for (const [uf, pop] of Object.entries(populacoes)) {
    if (!BASE_UF[uf]) continue;
    const i = impactoUf(uf, pop, m);
    porUf.set(uf, i);
    mortesAno += i.mortesAno; pobres += i.pobres; extremos += i.extremos; populacao += pop; massa += i.renda * pop;
  }
  return {
    porUf, mortesAno, pobres, extremos, populacao,
    renda: massa / Math.max(1, populacao),
    minutosPorMorte: mortesAno > 0 ? (365 * 24 * 60) / mortesAno : Infinity,
  };
}

/** Sorteia uma UF com chance proporcional a um peso (por exemplo, mortes no ano). r em [0, 1). */
export function sortearUf(pesos: [string, number][], r: number): string {
  const total = pesos.reduce((s, [, p]) => s + Math.max(0, p), 0);
  let alvo = r * total;
  for (const [uf, p] of pesos) {
    alvo -= Math.max(0, p);
    if (alvo < 0) return uf;
  }
  return pesos[pesos.length - 1][0];
}

/** "1 a cada 12 min", "3 por minuto". */
export function ritmo(minutosPorEvento: number): string {
  if (!isFinite(minutosPorEvento)) return "nenhuma";
  if (minutosPorEvento >= 1) return `1 a cada ${Math.round(minutosPorEvento)} min`;
  return `${(1 / minutosPorEvento).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por minuto`;
}

/** 56,3 milhões; 820 mil; 1.234. */
export function pessoas(n: number): string {
  const a = Math.abs(n);
  if (a >= 1e6) return (n / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + " milhões";
  if (a >= 1e4) return Math.round(n / 1e3).toLocaleString("pt-BR") + " mil";
  return Math.round(n).toLocaleString("pt-BR");
}
