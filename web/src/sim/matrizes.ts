// Teste de matrizes (raciocínio) com itens próprios, gerados por regras abertas (ADR-5). Não é um teste de QI
// validado: serve para formar o score de "raciocínio" da sociedade ponderada, e só a faixa sai do navegador.
//
// Cada item é uma grade 3×3 de figuras. Cada figura tem 4 atributos (forma, quantidade, preenchimento, tamanho),
// cada um com 3 valores. Um atributo pode ser constante, seguir a coluna (igual em todas as linhas) ou seguir um
// quadrado latino (cada linha usa os 3 valores numa ordem que gira). A dificuldade é quantos atributos variam.
// A célula de baixo à direita some e a pessoa escolhe entre 8 opções; as erradas mudam 1 ou 2 atributos da certa.
// Os itens saem de uma semente fixa: todo mundo vê os mesmos, na mesma ordem.

export const VERSAO_MATRIZES = 1;

export const ATRIBUTOS = ["forma", "quantidade", "preenchimento", "tamanho"] as const;
export type Atributo = (typeof ATRIBUTOS)[number];
export const FORMAS = ["circulo", "quadrado", "triangulo", "losango"] as const;
export type Forma = (typeof FORMAS)[number];

/** Valores concretos de uma célula. */
export interface Celula { forma: Forma; quantidade: 1 | 2 | 3; preenchimento: "vazio" | "listrado" | "cheio"; tamanho: 0 | 1 | 2 }

type Regra = { tipo: "constante"; v: number } | { tipo: "coluna"; ordem: number[] } | { tipo: "latino"; ordem: number[]; passo: 1 | 2 };

export interface Item {
  id: number;
  dificuldade: number;
  /** As 8 primeiras células (a 9ª é a resposta). */
  grade: Celula[];
  opcoes: Celula[];
  certa: number;
}

const PREENCHIMENTOS = ["vazio", "listrado", "cheio"] as const;

function rng(semente: number) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function embaralhar<T>(a: T[], r: () => number): T[] {
  const b = a.slice();
  for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; }
  return b;
}

/** Índice (0..2) do valor do atributo na linha l, coluna c. */
function indice(regra: Regra, l: number, c: number): number {
  if (regra.tipo === "constante") return regra.v;
  if (regra.tipo === "coluna") return regra.ordem[c];
  return regra.ordem[(c + l * regra.passo) % 3];
}

function celula(regras: Record<Atributo, Regra>, formas: Forma[], l: number, c: number): Celula {
  return {
    forma: formas[indice(regras.forma, l, c)],
    quantidade: (indice(regras.quantidade, l, c) + 1) as 1 | 2 | 3,
    preenchimento: PREENCHIMENTOS[indice(regras.preenchimento, l, c)],
    tamanho: indice(regras.tamanho, l, c) as 0 | 1 | 2,
  };
}

export const chave = (c: Celula) => `${c.forma}|${c.quantidade}|${c.preenchimento}|${c.tamanho}`;

/** Troca um atributo da célula pelo próximo valor (k = 1 ou 2 passos). */
function mudar(c: Celula, a: Atributo, k: number, formas: Forma[]): Celula {
  const n = { ...c };
  if (a === "forma") {
    const pool = formas.includes(c.forma) ? formas : [...formas, c.forma];
    n.forma = pool[(pool.indexOf(c.forma) + k) % pool.length];
  } else if (a === "quantidade") n.quantidade = (((c.quantidade - 1 + k) % 3) + 1) as 1 | 2 | 3;
  else if (a === "preenchimento") n.preenchimento = PREENCHIMENTOS[(PREENCHIMENTOS.indexOf(c.preenchimento) + k) % 3];
  else n.tamanho = ((c.tamanho + k) % 3) as 0 | 1 | 2;
  return n;
}

export function gerarItem(id: number, dificuldade: number, semente: number): Item {
  const r = rng(semente);
  const formas = embaralhar([...FORMAS], r).slice(0, 3);
  const variam = new Set(embaralhar([...ATRIBUTOS], r).slice(0, dificuldade));
  const regras = {} as Record<Atributo, Regra>;
  let latinos = 0;
  for (const a of ATRIBUTOS) {
    if (!variam.has(a)) { regras[a] = { tipo: "constante", v: Math.floor(r() * 3) }; continue; }
    const ordem = embaralhar([0, 1, 2], r);
    // A partir de dificuldade 2, ao menos um atributo segue o quadrado latino (não dá para olhar só a coluna).
    const latino = dificuldade >= 2 && (latinos === 0 || r() < 0.5);
    if (latino) { latinos++; regras[a] = { tipo: "latino", ordem, passo: r() < 0.5 ? 1 : 2 }; }
    else regras[a] = { tipo: "coluna", ordem };
  }
  const grade: Celula[] = [];
  for (let l = 0; l < 3; l++) for (let c = 0; c < 3; c++) grade.push(celula(regras, formas, l, c));
  const resposta = grade.pop()!;

  // Distratores: primeiro os que mudam um atributo que varia (mais tentadores), depois os outros, depois pares.
  const vistos = new Set([chave(resposta)]);
  const erradas: Celula[] = [];
  const tentar = (c: Celula) => { const k = chave(c); if (!vistos.has(k)) { vistos.add(k); erradas.push(c); } };
  const ordemAtr = [...ATRIBUTOS].sort((a, b) => Number(variam.has(b)) - Number(variam.has(a)));
  for (const a of ordemAtr) for (const k of [1, 2]) tentar(mudar(resposta, a, k, formas));
  for (let i = 0; i < ATRIBUTOS.length && erradas.length < 7; i++)
    for (let j = i + 1; j < ATRIBUTOS.length; j++) tentar(mudar(mudar(resposta, ATRIBUTOS[i], 1, formas), ATRIBUTOS[j], 1, formas));
  const escolhidas = [...erradas.slice(0, 4), ...embaralhar(erradas.slice(4), r).slice(0, 3)];
  const opcoes = embaralhar([resposta, ...escolhidas], r);
  return { id, dificuldade, grade, opcoes, certa: opcoes.findIndex((o) => chave(o) === chave(resposta)) };
}

/** Dificuldade crescente: 2 itens fáceis, depois 3 de cada nível. */
const NIVEIS = [1, 1, 2, 2, 2, 3, 3, 3, 4, 4, 4, 4];
export const ITENS: Item[] = NIVEIS.map((d, i) => gerarItem(i + 1, d, 20261204 + i * 7919));

export type FaixaRaciocinio = "inicial" | "intermediaria" | "avancada";
export const NOME_FAIXA_RACIOCINIO: Record<FaixaRaciocinio, string> = { inicial: "inicial", intermediaria: "intermediária", avancada: "avançada" };

/** Acertos → faixa. Cortes provisórios (sem calibração com pessoas ainda): até 5, 6 a 9, 10 ou mais de 12. */
export function faixaRaciocinio(acertos: number): FaixaRaciocinio {
  return acertos >= 10 ? "avancada" : acertos >= 6 ? "intermediaria" : "inicial";
}

export function acertos(respostas: (number | null)[]): number {
  return ITENS.reduce((s, it, i) => s + (respostas[i] === it.certa ? 1 : 0), 0);
}
