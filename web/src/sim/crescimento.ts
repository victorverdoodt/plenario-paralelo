// Crescimento das cidades pelas estimativas de população do IBGE.
// Para cada lugar com prédios reais (capitais e cidades com 100 mil habitantes ou mais), o Censo 2022 e as estimativas
// anuais feitas depois dele dão uma taxa de crescimento (ajuste log-linear). Com ela, a população em qualquer dia
// simulado é estimada (antes do último dado) ou projetada (depois). A mancha urbana cresce na mesma proporção.

/** Data de referência do Censo 2022: 1º de agosto de 2022, em ano fracionário. */
export const ANO_CENSO = 2022 + 212 / 365;
/** As estimativas anuais do IBGE são para 1º de julho de cada ano. */
const MEIO_DO_ANO = 181 / 365;
/** Taxas fora desta faixa (ao ano) são cortadas: série curta ou revista não vira explosão nem sumiço no mapa. */
export const TAXA_MIN = -0.03, TAXA_MAX = 0.05;

export interface PopulacaoMunicipio { censo_2022: number; estimativas: Record<string, number> }

/**
 * Taxa anual de crescimento (contínua), por ajuste log-linear nas estimativas anuais feitas depois do Censo 2022.
 * As de antes do Censo ficam de fora: estavam na base antiga, que o Censo corrigiu. O próprio Censo só entra quando há
 * uma estimativa só: as estimativas já corrigem a cobertura do Censo (em São Paulo, 3,9% a mais em 2024), e ligar as
 * duas pontas daria um crescimento que não houve.
 */
export function taxaCrescimento(m: PopulacaoMunicipio): number {
  const depois: [number, number][] = Object.entries(m.estimativas)
    .filter(([ano, pop]) => Number(ano) > 2022 && pop > 0)
    .map(([ano, pop]) => [Number(ano) + MEIO_DO_ANO, Math.log(pop)]);
  const pontos = depois.length >= 2 ? depois : m.censo_2022 > 0 ? [[ANO_CENSO, Math.log(m.censo_2022)] as [number, number], ...depois] : depois;
  if (pontos.length < 2) return 0;
  const mx = pontos.reduce((s, p) => s + p[0], 0) / pontos.length, my = pontos.reduce((s, p) => s + p[1], 0) / pontos.length;
  let num = 0, den = 0;
  for (const [x, y] of pontos) { num += (x - mx) * (y - my); den += (x - mx) ** 2; }
  const taxa = den > 0 ? num / den : 0;
  return Math.min(TAXA_MAX, Math.max(TAXA_MIN, taxa));
}

/** Ano fracionário de uma data (2025-07-02 ≈ 2025,5). */
export function anoFracionario(d: Date): number {
  const ano = d.getUTCFullYear(), ini = Date.UTC(ano, 0, 1), fim = Date.UTC(ano + 1, 0, 1);
  return ano + (d.getTime() - ini) / (fim - ini);
}

/**
 * Quanto a cidade tem, no ano `ano`, da população que tinha no ano de referência dos prédios (`ref`): 1,02 = 2% a mais.
 * É o fator que encolhe ou estende a mancha urbana do mapa.
 */
export function fatorCrescimento(taxa: number, ano: number, ref: number): number {
  return Math.exp(taxa * (ano - ref));
}

/**
 * Quantas das `n` células da mancha urbana (em ordem do centro para a borda, com as células de crescimento no fim)
 * aparecem com o fator `f`: a área cresce na proporção da população (densidade constante, uma simplificação).
 * `existentes` são as células medidas; o que passa delas sai das `extras`, no máximo `n`.
 */
export function celulasVisiveis(existentes: number, extras: number, f: number): number {
  return Math.max(1, Math.min(existentes + extras, Math.round(existentes * f)));
}
