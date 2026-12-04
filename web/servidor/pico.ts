// Pico anômalo de votos (ADR-8, item 2). Para cada proposição, μ é a média de votos por dia nos 14 dias antes de um
// dia, mais 1; o dia com z = (N − μ) ÷ √μ > 6 é um "pico em análise". O placar continua publicado, com e sem os votos
// daquele dia, para que um mutirão (ou uma enxurrada de contas falsas) fique visível em vez de decidir sozinho.

export interface VotosDia { proposicao: string; dia: string; voto: "sim" | "nao" | "abstencao"; n: number }
export interface Pico { dia: string; votos: number; esperado: number; z: number }

export const LIMIAR_Z = 6;
export const JANELA_DIAS = 14;
/** Abaixo disso um dia não é tratado como pico, por mais alto que seja o z (a margem de erro já domina). */
export const MINIMO_VOTOS_PICO = 30;

/** Consulta dos últimos 30 dias, agrupada por proposição, dia e voto. */
export const CONSULTA_DIAS =
  "SELECT proposicao, substr(atualizado_em, 1, 10) AS dia, voto, COUNT(*) AS n FROM votos " +
  "WHERE atualizado_em >= ?1 GROUP BY proposicao, dia, voto";

function diaMenos(dia: string, n: number) {
  const d = new Date(dia + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

/** O maior pico de cada proposição nos últimos 14 dias até `hoje`, se houver. */
export function detectarPicos(linhas: VotosDia[], hoje: string): Map<string, Pico> {
  const porProp = new Map<string, Map<string, number>>();
  for (const l of linhas) {
    const m = porProp.get(l.proposicao) ?? new Map<string, number>();
    m.set(l.dia, (m.get(l.dia) ?? 0) + l.n);
    porProp.set(l.proposicao, m);
  }
  const picos = new Map<string, Pico>();
  for (const [prop, dias] of porProp) {
    for (let k = 0; k < JANELA_DIAS; k++) {
      const dia = diaMenos(hoje, k);
      const n = dias.get(dia) ?? 0;
      if (!n) continue;
      let soma = 0;
      for (let j = 1; j <= JANELA_DIAS; j++) soma += dias.get(diaMenos(dia, j)) ?? 0;
      // Dia de estreia (sem voto nenhum antes) e dias pequenos não contam: toda proposição nova começa com um "pico".
      if (soma === 0 || n < MINIMO_VOTOS_PICO) continue;
      const mu = soma / JANELA_DIAS + 1;
      const z = (n - mu) / Math.sqrt(mu);
      const atual = picos.get(prop);
      if (z > LIMIAR_Z && (!atual || z > atual.z)) picos.set(prop, { dia, votos: n, esperado: Math.round(mu * 10) / 10, z: Math.round(z * 10) / 10 });
    }
  }
  return picos;
}

/** Contagem por voto de uma proposição sem os votos do dia do pico. */
export function semODia(linhas: VotosDia[], proposicao: string, dia: string) {
  const r = { sim: 0, nao: 0, abstencao: 0 };
  for (const l of linhas) if (l.proposicao === proposicao && l.dia === dia) r[l.voto] += l.n;
  return r;
}
