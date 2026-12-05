// Exportação dos votos da plataforma para o simulador (ADR-4, req-privacidade): só grupos de pelo menos K pessoas.
// A consulta ao D1 já sai contada por célula (proposição, voto e faixas do perfil); nenhum id sai do banco.
// Células pequenas perdem um atributo por vez e se juntam até chegar a K. O que sobra no fim fica só com o voto,
// e só sai quando a proposição tem pelo menos K votos (a mesma regra do placar do site).

export const K = 10;

/**
 * Peso por conta contra contas falsas (ADR-8). Cada voto entra com
 *   w = [conta criada antes da abertura] · max(PISO, min(1, idade da conta no voto / T_DIAS)) · verificação
 * e, por proposição, contas com menos de NOVA_DIAS somam no máximo TETO_NOVAS do peso total.
 * Desvios da ADR, para o lançamento não zerar todo mundo: a regra da abertura só vale para proposições abertas
 * depois de LANCAMENTO, e a idade tem um piso (PISO) em vez de começar em zero.
 */
export const CONTAS = { LANCAMENTO: "2026-12-04", T_DIAS: 14, PISO: 0.1, VERIFICACAO_EMAIL: 0.8, NOVA_DIAS: 30, TETO_NOVAS: 0.2 } as const;

/** Uma linha da consulta: quantas pessoas com este perfil deram este voto. */
export interface CelulaD1 {
  proposicao: string;
  voto: string;
  uf: string | null;
  renda: string | null;
  faixa_etaria: string | null;
  escolaridade: string | null;
  raciocinio: string | null;
  conhecimento?: string | null;
  /** Área de atuação ou formação (Tecnocracia por área); perfis antigos não têm. */
  area?: string | null;
  /** 1 se a conta tinha menos de NOVA_DIAS quando votou. */
  nova?: number;
  n: number;
  /** Soma dos pesos w das pessoas da célula (sem peso, vale n). */
  peso?: number;
}

/** O formato que o motor lê (Plenario.Core VotoCidadao). */
export interface VotoCidadao { voto: string; quantidade: number; peso: number; atributos: Record<string, string>; scores: Record<string, number> }

const REGIAO: Record<string, string> = {
  AC: "N", AM: "N", AP: "N", PA: "N", RO: "N", RR: "N", TO: "N",
  AL: "NE", BA: "NE", CE: "NE", MA: "NE", PB: "NE", PE: "NE", PI: "NE", RN: "NE", SE: "NE",
  DF: "CO", GO: "CO", MS: "CO", MT: "CO",
  ES: "SE", MG: "SE", RJ: "SE", SP: "SE",
  PR: "S", RS: "S", SC: "S",
};
/**
 * Renda por pessoa em salários mínimos → quintil da população. Aproximação: os cortes dos quintis da PNAD
 * (rendimento domiciliar per capita) ficam perto de ½, 1, 2 e 5 salários mínimos. "Prefiro não dizer" fica sem quintil.
 */
const QUINTIL: Record<string, string> = { ate_meio: "q1", meio_a_1: "q2", "1_a_2": "q3", "2_a_5": "q4", mais_5: "q5" };
/** Faixa do teste de matrizes → centro da faixa em fração de acertos (0 a 5, 6 a 9 e 10 a 12 de 12). */
const SCORE_RACIOCINIO: Record<string, number> = { inicial: 0.21, intermediaria: 0.625, avancada: 0.917 };

/** Ordem em que os atributos saem quando a célula é pequena: primeiro os que não entram na pós-estratificação. */
const ORDEM_CORTE = ["area", "faixa_etaria", "escolaridade", "score_conhecimento_politico", "score_raciocinio", "renda_quintil", "regiao"] as const;

interface Grupo { atributos: Record<string, string>; scores: Record<string, number>; n: number; peso: number }

function chave(g: Grupo) {
  const a = Object.keys(g.atributos).sort().map((k) => `${k}=${g.atributos[k]}`).join(",");
  const s = Object.keys(g.scores).sort().map((k) => `${k}=${g.scores[k]}`).join(",");
  return a + "|" + s;
}

function deCelula(c: CelulaD1): Grupo {
  const atributos: Record<string, string> = {};
  const scores: Record<string, number> = {};
  if (c.uf && REGIAO[c.uf]) atributos.regiao = REGIAO[c.uf];
  if (c.renda && QUINTIL[c.renda]) atributos.renda_quintil = QUINTIL[c.renda];
  if (c.faixa_etaria) atributos.faixa_etaria = c.faixa_etaria;
  if (c.escolaridade) atributos.escolaridade = c.escolaridade;
  if (c.area) atributos.area = c.area;
  if (c.raciocinio && SCORE_RACIOCINIO[c.raciocinio] !== undefined) scores.score_raciocinio = SCORE_RACIOCINIO[c.raciocinio];
  // conhecimento usa os mesmos cortes de acertos (12 perguntas), então o mesmo centro de faixa
  if (c.conhecimento && SCORE_RACIOCINIO[c.conhecimento] !== undefined) scores.score_conhecimento_politico = SCORE_RACIOCINIO[c.conhecimento];
  return { atributos, scores, n: c.n, peso: c.peso ?? c.n };
}

function juntar(gs: Grupo[]): Grupo[] {
  const m = new Map<string, Grupo>();
  for (const g of gs) {
    const k = chave(g);
    const e = m.get(k);
    if (e) { e.n += g.n; e.peso += g.peso; } else m.set(k, { atributos: { ...g.atributos }, scores: { ...g.scores }, n: g.n, peso: g.peso });
  }
  return [...m.values()];
}

function cortar(g: Grupo, attr: (typeof ORDEM_CORTE)[number]): Grupo {
  const atributos = { ...g.atributos }, scores = { ...g.scores };
  delete atributos[attr];
  delete scores[attr];
  return { atributos, scores, n: g.n, peso: g.peso };
}

/** Teto das contas novas: se passarem de TETO_NOVAS do peso, os pesos delas encolhem até o teto. */
export function aplicarTeto(cs: CelulaD1[]): CelulaD1[] {
  const w = (c: CelulaD1) => c.peso ?? c.n;
  const novas = cs.filter((c) => c.nova).reduce((s, c) => s + w(c), 0);
  const antigas = cs.filter((c) => !c.nova).reduce((s, c) => s + w(c), 0);
  if (novas === 0 || novas / (novas + antigas) <= CONTAS.TETO_NOVAS) return cs;
  const f = (CONTAS.TETO_NOVAS * antigas) / ((1 - CONTAS.TETO_NOVAS) * novas);
  return cs.map((c) => (c.nova ? { ...c, peso: w(c) * f } : c));
}

/** Agrupa as células por proposição e devolve só grupos que podem ser publicados. */
export function agregar(celulas: readonly CelulaD1[], k = K): Record<string, VotoCidadao[]> {
  const porProp = new Map<string, CelulaD1[]>();
  for (const c of celulas) {
    if (!(c.n > 0) || !["sim", "nao", "abstencao"].includes(c.voto)) continue;
    (porProp.get(c.proposicao) ?? porProp.set(c.proposicao, []).get(c.proposicao)!).push(c);
  }
  const saida: Record<string, VotoCidadao[]> = {};
  for (const [prop, cs] of [...porProp].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (cs.reduce((s, c) => s + c.n, 0) < k) continue;
    const pesadas = aplicarTeto(cs);
    const lista: VotoCidadao[] = [];
    for (const voto of ["sim", "nao", "abstencao"]) {
      let pendentes = juntar(pesadas.filter((c) => c.voto === voto).map(deCelula));
      const prontos: Grupo[] = [];
      for (const attr of ORDEM_CORTE) {
        prontos.push(...pendentes.filter((g) => g.n >= k));
        pendentes = juntar(pendentes.filter((g) => g.n < k).map((g) => cortar(g, attr)));
      }
      // Sobra sem nenhum atributo: só o voto, coberto pelo total da proposição (≥ k).
      prontos.push(...pendentes.filter((g) => g.n > 0));
      for (const g of juntar(prontos).sort((a, b) => (chave(a) < chave(b) ? -1 : 1)))
        lista.push({ voto, quantidade: g.n, peso: Math.round(g.peso * 1e4) / 1e4, atributos: g.atributos, scores: g.scores });
    }
    saida[prop] = lista;
  }
  return saida;
}

/**
 * Consulta que roda dentro do D1: só contagens e somas de peso por célula, nenhum id.
 * `abertas` traz a data de abertura de cada proposição (out/abertas.json), para a regra da conta criada depois.
 */
export function consulta(abertas: readonly { id: string; abertaDesde: string }[]): string {
  const q = (x: string) => "'" + x.replace(/'/g, "''") + "'";
  const linhas = abertas.filter((a) => /^\d{4}-\d{2}-\d{2}$/.test(a.abertaDesde) && a.abertaDesde > CONTAS.LANCAMENTO)
    .map((a) => `(${q(a.id)}, ${q(a.abertaDesde)})`);
  const ab = linhas.length ? `ab(prop, desde) AS (VALUES ${linhas.join(", ")})` : "ab(prop, desde) AS (SELECT NULL, NULL WHERE 0)";
  const idade = "(julianday(v.atualizado_em) - julianday(u.criado_em))";
  return `WITH ${ab}
SELECT v.proposicao AS proposicao, v.voto AS voto, p.uf AS uf, p.renda AS renda, p.faixa_etaria AS faixa_etaria,
  p.escolaridade AS escolaridade, p.raciocinio AS raciocinio, p.conhecimento AS conhecimento, p.area AS area,
  CASE WHEN ${idade} < ${CONTAS.NOVA_DIAS} THEN 1 ELSE 0 END AS nova,
  COUNT(*) AS n,
  SUM(CASE WHEN ab.desde IS NOT NULL AND substr(u.criado_em, 1, 10) > ab.desde THEN 0.0 ELSE 1.0 END
    * MAX(${CONTAS.PISO}, MIN(1.0, ${idade} / ${CONTAS.T_DIAS}.0))
    * CASE u.metodo WHEN 'google' THEN 1.0 ELSE ${CONTAS.VERIFICACAO_EMAIL} END) AS peso
FROM votos v JOIN usuarios u ON u.id = v.usuario_id
LEFT JOIN perfis p ON p.usuario_id = v.usuario_id
LEFT JOIN ab ON ab.prop = v.proposicao
GROUP BY v.proposicao, v.voto, p.uf, p.renda, p.faixa_etaria, p.escolaridade, p.raciocinio, p.conhecimento, p.area, nova`;
}

/** A mesma consulta sem datas de abertura (para testes e uso manual). */
export const CONSULTA = consulta([]);
