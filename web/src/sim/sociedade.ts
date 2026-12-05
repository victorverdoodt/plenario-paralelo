// Recalcula, no navegador, uma sociedade com regras escolhidas pela pessoa ("e se só o grupo X decidisse?").
// Usa o arquivo <cenario>-sociedades.json que o motor publica (Simulacao/Urna.cs) e reproduz as mesmas contas
// de Decisor.Direta e EstadoSociedade.Avancar. O teste sociedade.test.ts confere contra o resultado do motor.

import { EIXOS, faixa } from "./eixos.ts";
import type { Evento, PontoSerie, Resultado, ResultadoSociedade, SerieSociedade } from "../tipos";

export interface PesoConfig { base: number; termos: Record<string, number>; min: number; max: number }
export interface RegraUrna { id: string; nome: string; metodo: string; quorum: number; posEstratificacao: string[]; peso: PesoConfig | null }
interface EfeitoUrna { indicador: number; total: number; defasagemDias: number; duracaoDias: number; persistente: boolean }
interface GrupoUrna { voto: string; quantidade: number; atributos: Record<string, string>; scores: Record<string, number> }
export interface PropUrna {
  id: string; titulo: string; data: string; dia: number; indireta: boolean; origem: string;
  sim: number[]; nao: number[]; grupos: GrupoUrna[]; efeitos: EfeitoUrna[];
  /** Áreas especialistas nos temas oficiais da Câmara (config/tecnocracia.yaml); ausente ou vazio = nenhuma. */
  areas?: string[];
}
export interface Urna {
  cenario: string; inicio: string; fim: string; intervaloDias: number;
  atributos: string[]; valores: Record<string, string[]>; codigos: Record<string, number[]>;
  continuos: Record<string, number[]>; representacao: number[];
  indicadores: { id: string; inicial: number; reversao: number; min: number; max: number }[];
  pesosBemEstar: Record<string, number[]>;
  base: { data: string; dia: number; valores: number[] }[];
  proposicoes: PropUrna[];
  regras: RegraUrna[];
}

/**
 * Recortes derivados das ideologias, um por eixo do teste (espectro_<eixo>), com limites simétricos (±1/3)
 * para não favorecer lado nenhum. Os dois primeiros mantêm os nomes antigos.
 */
const nomeEspectro = (id: string) => id === "economica" ? "espectro_economico" : "espectro_" + id;
export const ESPECTROS: Record<string, { continuo: string; valores: readonly string[] }> = Object.fromEntries(
  EIXOS.map((e) => [nomeEspectro(e.id), { continuo: "ideologia_" + e.id, valores: e.faixas }]));

/** "Como você": o voto pesa mais para quem está perto de um ponto nos 12 eixos. */
export interface Afinidade {
  /** Ponto de referência: eixo → valor de −1 a +1. Eixos ausentes não contam. */
  alvo: Record<string, number>;
  /** Distância (média quadrática por eixo) em que o peso cai para 61%. */
  largura: number;
}

/** Peso por afinidade: exp(−d² / 2·largura²), com d = raiz da média dos quadrados das diferenças. */
export function pesoAfinidade(af: Afinidade, valor: (continuo: string) => number | undefined): number {
  let soma = 0, n = 0;
  for (const [eixo, alvo] of Object.entries(af.alvo)) {
    const v = valor("ideologia_" + eixo);
    if (v === undefined) continue;
    soma += (v - alvo) ** 2; n++;
  }
  if (n === 0) return 1;
  const d2 = soma / n;
  return Math.exp(-d2 / (2 * af.largura * af.largura));
}

export interface Regra {
  id: string;
  nome: string;
  /** Quem decide: atributo → valores aceitos. Atributo ausente ou lista vazia = todos. */
  filtro: Record<string, string[]>;
  /** Peso por score (método ponderado). null = 1 pessoa, 1 voto. */
  peso: PesoConfig | null;
  /** Reponderar pela composição da população (de quem passa no filtro). */
  posEstratificacao: string[];
  /** Fração dos votos válidos para aprovar (0.5 = maioria simples). */
  quorum: number;
  /** Federativo: cada região decide pelo quórum e a proposição passa se a maioria das regiões aprovar. */
  porRegiao?: boolean;
  /** Peso extra por afinidade com um ponto nos eixos ("como você"). */
  afinidade?: Afinidade;
  /** Tecnocracia por área: votos a mais para quem é de uma área especialista no tema da proposição (1 = vale 2). */
  pesoArea?: number;
}

export function regraDe(r: RegraUrna): Regra {
  return { id: r.id, nome: r.nome, filtro: {}, peso: r.metodo === "ponderada" ? r.peso : null, posEstratificacao: r.posEstratificacao, quorum: r.quorum };
}

const espectro = faixa;

/** Valor de um atributo para um agente sintético. */
function atributoAgente(u: Urna, a: number, attr: string): string {
  if (attr in ESPECTROS) {
    const e = ESPECTROS[attr];
    const v = u.continuos[e.continuo]?.[a];
    return v === undefined ? "?" : espectro(v, e.valores);
  }
  const c = u.codigos[attr];
  return c ? u.valores[attr][c[a]] : "?";
}

function atributoGrupo(g: GrupoUrna, attr: string): string {
  if (attr in ESPECTROS) {
    const e = ESPECTROS[attr];
    const v = g.scores[e.continuo];
    return v === undefined ? "?" : espectro(v, e.valores);
  }
  return g.atributos[attr] ?? "?";
}

function passa(filtro: Record<string, string[]>, valor: (attr: string) => string) {
  for (const [attr, aceitos] of Object.entries(filtro))
    if (aceitos.length && !aceitos.includes(valor(attr))) return false;
  return true;
}

function pesoDoVoto(cfg: PesoConfig, scores: (nome: string) => number) {
  let p = cfg.base;
  for (const [nome, coef] of Object.entries(cfg.termos)) p += coef * scores(nome);
  return Math.min(cfg.max, Math.max(cfg.min, p));
}

/** Participação de cada estrato na população que passa no filtro (Decisor.Composicao). */
function composicao(u: Urna, regra: Regra): Map<string, number> {
  const r = new Map<string, number>();
  let total = 0;
  for (let a = 0; a < u.representacao.length; a++) {
    if (!passa(regra.filtro, (x) => atributoAgente(u, a, x))) continue;
    const e = regra.posEstratificacao.map((x) => atributoAgente(u, a, x)).join("|");
    r.set(e, (r.get(e) ?? 0) + u.representacao[a]);
    total += u.representacao[a];
  }
  for (const [k, v] of r) r.set(k, v / total);
  return r;
}

interface Cedula { voto: "sim" | "nao"; rep: number; estrato: string; peso: number; grupo: boolean }

/** Mesma conta de Decisor.Direta, com o filtro de quem decide. */
export function decidir(u: Urna, p: PropUrna, regra: Regra, comp?: Map<string, number>): ResultadoSociedade {
  if (regra.porRegiao) {
    // Cada região conta como um voto; dentro dela, as mesmas regras (filtro, peso, correção).
    let regioesSim = 0, regioesComVoto = 0, sim = 0, nao = 0, participantes = 0;
    for (const reg of u.valores.regiao ?? []) {
      const sub = { ...regra, porRegiao: false, filtro: { ...regra.filtro, regiao: (regra.filtro.regiao?.length ? regra.filtro.regiao : [reg]).filter((x) => x === reg) } };
      if (!sub.filtro.regiao.length) continue;
      const d = decidir(u, p, sub);
      if (d.pesoSim + d.pesoNao === 0) continue;
      regioesComVoto++;
      if (d.aprovada) regioesSim++;
      sim += d.pesoSim; nao += d.pesoNao; participantes += d.participantes;
    }
    return {
      aprovada: regioesComVoto > 0 && regioesSim / regioesComVoto > 0.5,
      proporcaoSim: regioesComVoto ? Math.round((regioesSim / regioesComVoto) * 1e4) / 1e4 : 0,
      pesoSim: Math.round(sim * 100) / 100, pesoNao: Math.round(nao * 100) / 100, participantes,
      origem: p.origem === "plataforma" ? "plataforma" : "sintetico",
    };
  }
  const ced: Cedula[] = [];
  const estrato = (f: (x: string) => string) => regra.posEstratificacao.map(f).join("|");
  const areas = regra.pesoArea && p.areas?.length ? new Set(p.areas) : null;
  const daArea = (val: (x: string) => string) => (areas && areas.has(val("area")) ? 1 + regra.pesoArea! : 1);
  for (const [lista, voto] of [[p.sim, "sim"], [p.nao, "nao"]] as const)
    for (const a of lista) {
      const val = (x: string) => atributoAgente(u, a, x);
      if (!passa(regra.filtro, val)) continue;
      ced.push({
        voto, rep: u.representacao[a], estrato: estrato(val), grupo: false,
        peso: (regra.peso ? pesoDoVoto(regra.peso, (n) => u.continuos[n]?.[a] ?? 0) : 1)
          * (regra.afinidade ? pesoAfinidade(regra.afinidade, (n) => u.continuos[n]?.[a]) : 1) * daArea(val),
      });
    }
  for (const g of p.grupos) {
    if (g.voto !== "sim" && g.voto !== "nao") continue;
    const val = (x: string) => atributoGrupo(g, x);
    if (!passa(regra.filtro, val)) continue;
    ced.push({ voto: g.voto, rep: g.quantidade, estrato: estrato(val), grupo: true, peso: (regra.peso ? pesoDoVoto(regra.peso, (n) => g.scores[n] ?? 0) : 1)
      * (regra.afinidade ? pesoAfinidade(regra.afinidade, (n) => g.scores[n]) : 1) * daArea(val) });
  }

  let fatores: Map<string, number> | null = null;
  if (regra.posEstratificacao.length) {
    comp ??= composicao(u, regra);
    const amostra = new Map<string, number>();
    let total = 0;
    for (const c of ced) { amostra.set(c.estrato, (amostra.get(c.estrato) ?? 0) + c.rep); total += c.rep; }
    fatores = new Map([...amostra].map(([e, w]) => [e, (comp!.get(e) ?? 0) === 0 ? 0 : comp!.get(e)! / (w / total)]));
  }
  let sim = 0, nao = 0, participantes = 0;
  for (const c of ced) {
    participantes += c.grupo ? Math.trunc(c.rep) : 1;
    let w = c.rep * c.peso;
    if (fatores) w *= fatores.get(c.estrato) ?? 0;
    if (c.voto === "sim") sim += w; else nao += w;
  }
  const aprovada = sim + nao > 0 && sim / (sim + nao) > regra.quorum;
  return {
    aprovada, proporcaoSim: Math.round((sim + nao === 0 ? 0 : sim / (sim + nao)) * 1e4) / 1e4,
    pesoSim: Math.round(sim * 100) / 100, pesoNao: Math.round(nao * 100) / 100, participantes,
    origem: p.origem === "plataforma" ? "plataforma" : "sintetico",
  };
}

/**
 * Indicadores da sociedade: trajetória sem leis + resposta das leis aprovadas. A dinâmica de EstadoSociedade
 * (soma dos efeitos do dia, depois reversão à tendência) é linear, então as respostas se somam.
 */
export function serie(u: Urna, aprovadas: PropUrna[], id: string, nome: string, metodo: string): SerieSociedade {
  const nInd = u.indicadores.length;
  const ultimoDia = u.base[u.base.length - 1].dia;
  const entrada = Array.from({ length: nInd }, () => new Float64Array(ultimoDia + 1));
  const entradaT = Array.from({ length: nInd }, () => new Float64Array(ultimoDia + 1));
  for (const p of aprovadas)
    for (const e of p.efeitos) {
      const ini = p.dia + e.defasagemDias;
      for (let d = ini; d < ini + e.duracaoDias && d <= ultimoDia; d++) {
        entrada[e.indicador][d] += e.total / e.duracaoDias;
        if (e.persistente) entradaT[e.indicador][d] += e.total / e.duracaoDias;
      }
    }
  const x = new Float64Array(nInd), t = new Float64Array(nInd);
  const pontos: PontoSerie[] = [];
  let k = 0;
  for (let d = 0; d <= ultimoDia && k < u.base.length; d++) {
    for (let i = 0; i < nInd; i++) {
      x[i] += entrada[i][d];
      t[i] += entradaT[i][d];
      x[i] += u.indicadores[i].reversao * (t[i] - x[i]);
    }
    if (u.base[k].dia !== d) continue;
    const b = u.base[k++];
    const valores = u.indicadores.map((ind, i) => Math.min(ind.max, Math.max(ind.min, b.valores[i] + x[i])));
    const bemEstar: Record<string, number> = {};
    for (const [g, w] of Object.entries(u.pesosBemEstar)) {
      let s = 0;
      for (let i = 0; i < nInd; i++) s += w[i] * (valores[i] - u.indicadores[i].inicial);
      bemEstar[g] = Math.round(s * 1e6) / 1e6;
    }
    pontos.push({
      data: b.data,
      indicadores: Object.fromEntries(u.indicadores.map((ind, i) => [ind.id, Math.round(valores[i] * 1e6) / 1e6])),
      bemEstar,
    });
  }
  return { id, nome, metodo, serie: pontos };
}

/** Roda a regra e coloca a sociedade no resultado (série, decisões e linha do tempo), substituindo a anterior de mesmo id. */
export function aplicar(r: Resultado, u: Urna, regra: Regra): SerieSociedade {
  const comp = regra.posEstratificacao.length ? composicao(u, regra) : undefined;
  const decisoes = new Map(u.proposicoes.map((p) => [p.id + "@" + p.data, decidir(u, p, regra, comp)]));
  const aprovadas = u.proposicoes.filter((p) => decisoes.get(p.id + "@" + p.data)!.aprovada);
  const s = serie(u, aprovadas, regra.id, regra.nome, "configurada");

  const i = r.sociedades.findIndex((x) => x.id === regra.id);
  if (i >= 0) r.sociedades[i] = s; else r.sociedades.push(s);
  for (const d of r.decisoes) {
    const dec = decisoes.get(d.proposicao + "@" + d.data);
    if (dec) d.porSociedade[regra.id] = dec;
  }
  const props = new Map(u.proposicoes.map((p) => [p.id + "@" + p.data, p]));
  for (const ev of r.eventos as Evento[]) {
    if (ev.tipo === "choque") { ev.porSociedade[regra.id] = ev.porSociedade[r.sociedades[0].id]; continue; }
    const p = props.get(ev.id + "@" + ev.data);
    if (!p) continue;
    const emVigor = decisoes.get(ev.id + "@" + ev.data)!.aprovada;
    const indicadores: Record<string, number> = {};
    if (emVigor) for (const e of p.efeitos) {
      const id = u.indicadores[e.indicador].id;
      indicadores[id] = Math.round(((indicadores[id] ?? 0) + e.total) * 1e6) / 1e6;
    }
    ev.porSociedade[regra.id] = { emVigor, indicadores };
  }
  return s;
}

/** Atalhos do painel. Sempre em pares espelhados, com nomes descritivos (sem rótulo carregado). */
export interface Atalho { id: string; nome: string; grupo: string; regra: Omit<Regra, "id" | "nome">; descricao: string }

const todos = { filtro: {}, peso: null, posEstratificacao: [], quorum: 0.5 };
const pesoConhecimento: PesoConfig = { base: 0.25, termos: { score_conhecimento_politico: 2 }, min: 0.1, max: 3 };
const pesoRaciocinio: PesoConfig = { base: 0, termos: { score_raciocinio: 3 }, min: 0.05, max: 3 };

export const ATALHOS: Atalho[] = [
  { id: "quad-ep", grupo: "Teste de eixos", nome: "Só esquerda progressista", regra: { ...todos, filtro: { espectro_economico: ["esquerda"], espectro_social: ["progressista"] } },
    descricao: "Decidem só os eleitores mais à esquerda na economia e mais progressistas nos costumes." },
  { id: "quad-ec", grupo: "Teste de eixos", nome: "Só esquerda conservadora", regra: { ...todos, filtro: { espectro_economico: ["esquerda"], espectro_social: ["conservador"] } },
    descricao: "Decidem só os eleitores mais à esquerda na economia e mais conservadores nos costumes." },
  { id: "quad-dp", grupo: "Teste de eixos", nome: "Só direita progressista", regra: { ...todos, filtro: { espectro_economico: ["direita"], espectro_social: ["progressista"] } },
    descricao: "Decidem só os eleitores mais à direita na economia e mais progressistas nos costumes." },
  { id: "quad-dc", grupo: "Teste de eixos", nome: "Só direita conservadora", regra: { ...todos, filtro: { espectro_economico: ["direita"], espectro_social: ["conservador"] } },
    descricao: "Decidem só os eleitores mais à direita na economia e mais conservadores nos costumes." },
  { id: "centro", grupo: "Teste de eixos", nome: "Só o centro", regra: { ...todos, filtro: { espectro_economico: ["centro"], espectro_social: ["centro"] } },
    descricao: "Decidem só os eleitores perto do centro nos dois eixos." },
  { id: "extremos", grupo: "Teste de eixos", nome: "Só as pontas da economia", regra: { ...todos, filtro: { espectro_economico: ["esquerda", "direita"] } },
    descricao: "Decidem só os eleitores longe do centro no eixo econômico, dos dois lados." },
  { id: "dir-direta", grupo: "Teste de eixos", nome: "Só quem prefere participação direta", regra: { ...todos, filtro: { espectro_decisao: ["direta"] } },
    descricao: "Decidem só os eleitores do polo participação direta no eixo Quem decide." },
  { id: "dir-repr", grupo: "Teste de eixos", nome: "Só quem prefere representação e especialistas", regra: { ...todos, filtro: { espectro_decisao: ["representacao"] } },
    descricao: "Decidem só os eleitores do polo representação e especialistas no eixo Quem decide." },
  { id: "tecnocracia", grupo: "Regimes", nome: "Tecnocracia (conhecimento geral)", regra: { ...todos, peso: pesoConhecimento },
    descricao: "Todos votam, mas o voto pesa mais para quem tem mais conhecimento político (de 0,1 a 3 votos), igual em qualquer tema." },
  { id: "tecnocracia-area", grupo: "Regimes", nome: "Tecnocracia por área", regra: { ...todos, pesoArea: 1 },
    descricao: "Todos votam, mas quem é da área do tema da proposição (pelo tema oficial da Câmara) vale 2 votos: médicos em saúde, " +
      "professores em educação. A área é autodeclarada, e peso para quem é da área também é peso para quem ganha com a lei " +
      "(uma categoria votando o próprio piso). Proposição sem tema classificado fica 1 pessoa, 1 voto." },
  { id: "epistocracia", grupo: "Regimes", nome: "Epistocracia", regra: { ...todos, peso: pesoRaciocinio },
    descricao: "Todos votam, mas o voto pesa pelo score de raciocínio (de 0,05 a 3 votos)." },
  { id: "consenso", grupo: "Regimes", nome: "Consenso (2/3)", regra: { ...todos, quorum: 2 / 3 },
    descricao: "1 pessoa, 1 voto, mas só passa o que tiver dois terços dos votos válidos." },
  { id: "federativo", grupo: "Regimes", nome: "Federativo (por região)", regra: { ...todos, porRegiao: true },
    descricao: "Cada região decide por maioria; passa o que a maioria das regiões aprovar." },
  { id: "jovens", grupo: "Recortes", nome: "Só 16 a 29 anos", regra: { ...todos, filtro: { faixa_etaria: ["16_29"] } },
    descricao: "Decidem só os eleitores de 16 a 29 anos." },
  { id: "60mais", grupo: "Recortes", nome: "Só 60 anos ou mais", regra: { ...todos, filtro: { faixa_etaria: ["60_mais"] } },
    descricao: "Decidem só os eleitores de 60 anos ou mais." },
  { id: "pobres", grupo: "Recortes", nome: "Só os 40% de menor renda", regra: { ...todos, filtro: { renda_quintil: ["q1", "q2"] } },
    descricao: "Decidem só os dois quintis de menor renda." },
  { id: "ricos", grupo: "Recortes", nome: "Só os 40% de maior renda", regra: { ...todos, filtro: { renda_quintil: ["q4", "q5"] } },
    descricao: "Decidem só os dois quintis de maior renda." },
];
