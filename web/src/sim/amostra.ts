// Aviso sobre o tamanho da amostra do placar da plataforma: muda conforme o número de votos.
// Quem vota aqui se escolheu (não foi sorteado), então a margem de erro é um piso, não uma garantia.

export interface ContagemPlacar { sim?: number; nao?: number; abstencao?: number; total: number }

export interface Aviso {
  nivel: "faltam" | "pequena" | "margem";
  texto: string;
  /** 0 a 1, para a barrinha de progresso até o mínimo. */
  progresso?: number;
  /** Margem de erro em pontos percentuais (95%), sobre sim × não. */
  margem?: number;
  empate?: boolean;
}

export const LIMITE_AMOSTRA_PEQUENA = 100;
/** Até aqui o site mostra o selo geral "base ainda pequena". */
export const LIMITE_BASE_PEQUENA = 5000;

export function avisoAmostra(p: ContagemPlacar | undefined, minimo: number): Aviso {
  const total = p?.total ?? 0;
  if (total < minimo || p?.sim === undefined) {
    const faltam = Math.max(1, minimo - total);
    return { nivel: "faltam", progresso: Math.min(1, total / minimo),
      texto: `Faltam ${faltam} ${faltam === 1 ? "voto" : "votos"} para mostrar o placar da plataforma.` };
  }
  const sim = p.sim ?? 0, nao = p.nao ?? 0, n = sim + nao;
  const fracao = n ? sim / n : 0.5;
  const margem = n ? 196 * Math.sqrt((fracao * (1 - fracao) || 0.25) / n) : 100;
  const diferenca = n ? Math.abs(sim - nao) / n * 100 : 0;
  const empate = diferenca < 2 * margem;
  const m = Math.max(1, Math.round(margem));
  if (total < LIMITE_AMOSTRA_PEQUENA)
    return { nivel: "pequena", margem, empate, texto: `Amostra muito pequena (${total} votos): não representa a opinião do país.` };
  return { nivel: "margem", margem, empate,
    texto: `Margem de erro de ±${m} ${m === 1 ? "ponto" : "pontos"}${empate ? ": empate técnico entre sim e não" : ""}.` };
}
