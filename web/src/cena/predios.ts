// Prédios reais das capitais e das cidades com 100 mil habitantes ou mais (Overture Maps, scripts/geo/predios),
// carregados só quando a câmera chega perto.
// Três níveis de detalhe, como num mapa de ruas: de longe, a mancha da cidade em células de ~1 km; mais perto, células
// de ~280 m no centro; bem perto, os prédios um a um. Cada nível só existe na memória da cidade que está na tela.
import * as THREE from "three";
import { projetar, UFS, type Uf } from "../dados/geografia";
import crescimento from "../dados/crescimento.json";
import { anoFracionario, celulasVisiveis, fatorCrescimento } from "../sim/crescimento";

interface Celulas { raio: number; passo: number; celulas: number[][] }
interface Arquivo { centro: [number, number]; fonte: string;
  niveis: { cidade: Celulas; bairro: Celulas; rua: { raio: number; predios: number[][] } };
}

export type Nivel = "longe" | "cidade" | "bairro" | "rua";

/** Altura usada quando o prédio não tem altura registrada (a maioria fora de SP, DF, Fortaleza e Rio): dois andares. */
const ALTURA_PADRAO = 6;
/** Metros em unidades da cena (1 unidade = 1 grau). */
const METRO = 1 / 111_000;
const EIXO_Y = new THREE.Vector3(0, 1, 0);

/** Um lugar com prédios reais: a capital (arquivo predios/UF.json) ou outra cidade grande (predios/m/<código IBGE>.json). */
interface Lugar { id: string; uf: Uf; pos: [number, number]; lat: number; lon: number; arquivo: string }
const CAPITAIS: Lugar[] = UFS.map((u) => ({ id: u.uf, uf: u.uf, pos: projetar(u.capitalPos[0], u.capitalPos[1]), lat: u.capitalPos[0], lon: u.capitalPos[1], arquivo: `${u.uf}.json` }));

/** Quanto a altura é exagerada: um pouco de longe (para a cidade aparecer), quase nada de perto.
 *  Era até 600x, o que transformava casas de dois andares em pilares brancos. */
export function exagero(distancia: number): number {
  return THREE.MathUtils.clamp(Math.pow(distancia, 1.3) * 40, 1.5, 30);
}

/** Número pseudoaleatório estável (0..1) a partir de dois inteiros: o mesmo prédio sempre sorteia igual. */
function sorteio(a: number, b: number, c = 0): number {
  let h = Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Cores de fachada e telhado de cidade brasileira: reboco claro, cerâmica, concreto, algumas pintadas. */
const PALETA = ["#efe6d8", "#e8dccb", "#d9cdbd", "#cfd3d6", "#b9c0c7", "#d98b5f", "#c7764f", "#e6c79c", "#f3efe7", "#a9b4bd", "#e9d3b4", "#c9b8a4"];

const LIMITES: [Nivel, number][] = [["longe", 26], ["cidade", 3], ["bairro", 0.6]];
/**
 * O nível de detalhe para esta distância da câmera ao alvo. Com o nível de antes, há uma folga de 6% em volta de
 * cada limite: parado bem na divisa (a inércia do zoom balança a distância), o nível não fica trocando e piscando.
 */
export function nivelPara(distancia: number, antes?: Nivel): Nivel {
  const ordem: Nivel[] = ["longe", "cidade", "bairro", "rua"];
  const novo: Nivel = distancia > 26 ? "longe" : distancia > 3 ? "cidade" : distancia > 0.6 ? "bairro" : "rua";
  if (!antes || antes === novo) return novo;
  // só troca se passou do limite entre os dois com folga
  const subindo = ordem.indexOf(novo) < ordem.indexOf(antes);
  const limite = LIMITES[Math.min(ordem.indexOf(novo), ordem.indexOf(antes))][1];
  return (subindo ? distancia > limite * 1.06 : distancia < limite / 1.06) ? novo : antes;
}

/** O mapa de hexágonos, para a cidade nivelar os hexes que ocupa e devolvê-los quando sai da tela. */
export interface Terreno {
  /** Os hexes que a cidade cobriria, sem mexer neles (para montar a cidade antes de ela entrar na tela). */
  medir(lat: number, lon: number, raio: number): { chao: number; dentro: (lat: number, lon: number) => boolean; cor?: (lat: number, lon: number) => THREE.Color | null };
  nivelar(lat: number, lon: number, raio: number, relevo?: boolean): { chao: number; dentro: (lat: number, lon: number) => boolean };
  restaurar(): void;
  /** Compila os shaders do objeto antes de ele aparecer, sem travar a tela. */
  preparar?(o: THREE.Object3D): Promise<void>;
}

/** Normais todas para cima: as ruas e o chão são planos na malha (o relevo entra depois, no shader). */
function paraCima(n: number) {
  const a = new Float32Array(n * 3);
  for (let i = 1; i < a.length; i += 3) a[i] = 1;
  return new THREE.BufferAttribute(a, 3);
}

/** Espera o próximo quadro ser desenhado: a montagem da cidade vai em fatias, sem travar o zoom. */
const proximoQuadro = () => new Promise<void>((ok) => {
  if (typeof requestAnimationFrame === "function" && document.visibilityState === "visible") requestAnimationFrame(() => setTimeout(ok, 0));
  else setTimeout(ok, 0);
});

/** Mede o trabalho em fatias de até `ms` milissegundos: passado o tempo, `pausa()` espera o próximo quadro. */
function fatiador(ms = 8) {
  let inicio = performance.now();
  return {
    passou: () => performance.now() - inicio > ms,
    async pausa() { await proximoQuadro(); inicio = performance.now(); },
  };
}

/** Um agente (carro ou pessoa) andando numa via: índice da via, posição ao longo dela (0..comprimento), sentido e velocidade. */
interface Agente { via: number; s: number; sentido: 1 | -1; vel: number; lado: number }
interface Via { pts: Float32Array; acum: Float32Array; total: number; classe: number }
interface Vida { vias: Via[]; carros: THREE.InstancedMesh; pessoas: THREE.InstancedMesh; agCarros: Agente[]; agPessoas: Agente[] }

/**
 * Altitude real em volta do lugar (predios/t/<id>.bin): meio-lado do quadrado em graus, N, e N x N valores (norte→sul,
 * oeste→leste). Valor >= 0 é terra (metros); valor < 0 é água (mar, rio, lago), com a superfície em (-valor - 1) metros.
 */
interface Relevo { r: number; n: number; m: Int16Array }

/** Metros acima do ponto mais baixo da cidade em (lat, lon), interpolando a grade do relevo; 0 sem relevo. */
type Elevacao = (lat: number, lon: number) => number;
const PLANO: Elevacao = () => 0;
/** Metros de um valor da grade de relevo, seja terra ou água. */
const metros = (v: number) => (v < 0 ? -v - 1 : v);

/** Faz o material somar à altura de cada vértice o atributo aElev (metros) vezes a escala vertical do momento. */
function comRelevo(mat: THREE.Material, escala: { value: number }, relevo: { value: number }, instanciado = false) {
  mat.onBeforeCompile = (s) => {
    s.uniforms.uEscala = escala;
    s.uniforms.uRelevo = relevo;
    s.vertexShader = "uniform float uEscala;\nuniform float uRelevo;\nattribute float aElev;\n" + s.vertexShader.replace("#include <begin_vertex>",
      instanciado
        // o prédio é uma caixa de 0 a 1 esticada pela matriz (altura em metros): a subida vai dividida por essa altura
        ? "#include <begin_vertex>\ntransformed.y = transformed.y * uEscala + aElev * uRelevo / length(instanceMatrix[1].xyz);"
        : "#include <begin_vertex>\ntransformed.y += aElev * uRelevo;");
  };
}

interface Cidade {
  id: string;
  uf: Uf;
  /** Se tem o chão de relevo real (os hexes dela ficam sem tampa quando ela entra na tela). */
  relevo: boolean;
  grupos: Record<"cidadeFora" | "cidadeDentro" | "bairroFora" | "bairroDentro" | "rua", THREE.InstancedMesh>;
  /** Base plana sob a cidade, na altura do chão dela. */
  /** Ruas reais (faixas sobre o chão), ou null se o lugar não tiver o arquivo. */
  vias: THREE.Mesh | null;
  /** O chão de relevo real, no lugar da tampa dos hexes da cidade, ou null sem o arquivo. */
  chao: THREE.Mesh | null;
  /** Altura de base (a do hex do centro) e a elevação real por ponto, para a câmera e os carros pousarem no morro. */
  base: number;
  elev: Elevacao;
  /** Carros andando pelas ruas reais e pessoas nas calçadas, em escala real; só existem de perto. */
  vida: Vida | null;
  /** Mancha urbana que cresce com a população (nível cidade, fora do centro): células do centro para a borda e,
   *  depois delas, as de crescimento; `fim[k]` é quantas instâncias de cidadeFora as k+1 primeiras ocupam. */
  mancha: { taxa: number; existentes: number; extras: number; fim: number[] };
}

/** Taxa anual de crescimento de cada lugar (capital por UF, outras cidades pelo código IBGE), do IBGE. */
const TAXAS = crescimento.taxas as Record<string, number>;
/** Ano (fracionário) dos prédios e ruas do Overture: a mancha medida é a desta data. */
const ANO_PREDIOS = anoFracionario(new Date(crescimento.referencia_predios + "T00:00:00Z"));
/** Células de crescimento preparadas por cidade, como fração das medidas (13% cobre 4 anos a 3% ao ano). */
const FOLGA_CRESCIMENTO = 0.13;

/**
 * Onde a cidade cresce: células vazias encostadas na mancha (vizinhas de 3 ou mais ocupadas, as mais cercadas e mais
 * perto do centro primeiro), uma de cada vez, como um anel que engorda. Só em terra e dentro dos hexes da cidade.
 * A cobertura é 60% da média das vizinhas: bairro novo é menos denso. O desenho dentro da célula é ilustrativo.
 */
export function celulasDeCrescimento(celulas: number[][], quantas: number, cabe: (i: number, j: number) => boolean): number[][] {
  const chave = (i: number, j: number) => i * 100003 + j;
  const ocupadas = new Map<number, number>();
  for (const c of celulas) ocupadas.set(chave(c[0], c[1]), c[2]);
  const viz = (i: number, j: number) => {
    let n = 0, soma = 0;
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      if (!di && !dj) continue;
      const v = ocupadas.get(chave(i + di, j + dj));
      if (v !== undefined) { n++; soma += v; }
    }
    return { n, soma };
  };
  const borda = new Map<number, [number, number]>();
  const olhar = (i: number, j: number) => {
    for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) {
      const a = i + di, b = j + dj, k = chave(a, b);
      if (!ocupadas.has(k) && !borda.has(k) && cabe(a, b)) borda.set(k, [a, b]);
    }
  };
  for (const c of celulas) olhar(c[0], c[1]);
  const extras: number[][] = [];
  while (extras.length < quantas && borda.size) {
    let melhor: [number, number] | null = null, nota = -Infinity, chaveMelhor = 0;
    for (const [k, [i, j]] of borda) {
      const { n } = viz(i, j);
      if (n < 3) continue;
      const v = n * 1000 - Math.hypot(i, j);
      if (v > nota) { nota = v; melhor = [i, j]; chaveMelhor = k; }
    }
    if (!melhor) break;
    const [i, j] = melhor, { n, soma } = viz(i, j);
    const cob = Math.max(30, Math.round((soma / n) * 0.6));
    extras.push([i, j, cob, 0, 0, 0]);
    borda.delete(chaveMelhor);
    ocupadas.set(chaveMelhor, cob);
    olhar(i, j);
  }
  return extras;
}

export class PrediosReais {
  readonly grupo = new THREE.Group();
  private escala = { value: exagero(50) * METRO };
  /**
   * Exagero vertical do relevo: o mesmo dos prédios de perto (proporção real), mas no máximo 2,5 vezes. Com o exagero
   * dos prédios vistos de longe (até 30 vezes), os morros do Rio viravam agulhas.
   */
  private relevo = { value: Math.min(2.5, exagero(50)) * METRO };
  private material: THREE.MeshStandardMaterial;
  /** Altura do chão da cidade na tela no centro dela (a câmera mira nele). */
  get centroChao() {
    const l = this.lugarAtivo, c = this.cidade;
    return c && l ? this.chaoEm(l.pos[0], l.pos[1]) : this.chaoSemCidade;
  }
  private chaoSemCidade = 0;
  /** Altura do chão no ponto (x, z) da cena, com o relevo real da cidade na tela (na escala vertical do momento). */
  chaoEm(x: number, z: number) {
    const c = this.cidade;
    return c ? c.base + c.elev(-z - 14, x - 52) * this.relevo.value : this.chaoSemCidade;
  }
  private geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  private arquivos = new Map<string, Promise<Arquivo | null>>();
  private ruas = new Map<string, Promise<Int16Array | null>>();
  private vias = new Map<string, Promise<Int16Array | null>>();
  private relevos = new Map<string, Promise<Relevo | null>>();
  // a rua é desenhada um pouco à frente do chão (polygonOffset), para não sumir nele onde os dois quase se tocam
  private materialVias = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide,
    polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, depthWrite: false });
  private materialChao = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.97, side: THREE.DoubleSide });
  /** Carros e pessoas de todas as cidades (a cor vai por instância). */
  private materialVida = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  private cidade: Cidade | null = null;
  /** Materiais (com o tipo de malha) cujos shaders já foram compilados. */
  private compilados = new Set<string>();
  private carregando: string | null = null;
  private lugares: Lugar[] = [...CAPITAIS];
  /** O lugar na tela (capital ou cidade) e a UF dele. */
  lugarAtivo: Lugar | null = null;
  ufAtiva: Uf | null = null;
  nivel: Nivel = "longe";
  /** O nível pela distância, com a folga dos limites (nivelPara). */
  private nivelZoom: Nivel = "longe";
  /** A UF da cidade montada na tela (a anterior fica até a nova estar pronta); null sem cidade. */
  get ufPronta(): Uf | null { return this.cidade?.uf ?? null; }

  constructor(private base: string, private alturaEm: (lat: number, lon: number) => number, private leve = false,
    private terreno?: Terreno) {
    this.material = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true });
    // A altura de cada prédio vai na matriz em metros; o shader a converte com o exagero do momento, sem refazer as matrizes.
    // O relevo usa o mesmo exagero dos prédios: de perto, morro e prédio ficam na proporção real entre si.
    comRelevo(this.material, this.escala, this.relevo, true);
    comRelevo(this.materialVias, this.escala, this.relevo);
    comRelevo(this.materialChao, this.escala, this.relevo);
    // As outras cidades grandes entram quando o índice chegar; até lá, só as capitais.
    fetch(`${base}predios/m/indice.json`).then((r) => (r.ok ? r.json() : null)).then((ind: { cidades: [string, Uf, string, number, number, number][] } | null) => {
      for (const [cod, uf, , lat, lon] of ind?.cidades ?? [])
        this.lugares.push({ id: cod, uf, pos: projetar(lat, lon), lat, lon, arquivo: `m/${cod}.json` });
    }).catch(() => undefined);
  }

  /** A capital mais próxima do ponto (x, z) da cena, se estiver a menos de `raio`. */
  static capitalPerto(x: number, z: number, raio = 1): Uf | null {
    return PrediosReais.maisPerto(CAPITAIS, x, z, raio)?.uf ?? null;
  }

  /** O lugar com prédios reais (capital ou cidade grande) mais perto do ponto (x, z), se estiver a menos de `raio`. */
  static maisPerto(lugares: Lugar[], x: number, z: number, raio = 1): Lugar | null {
    let melhor: Lugar | null = null, menor = raio;
    for (const c of lugares) {
      const d = Math.hypot(c.pos[0] - x, c.pos[1] - z);
      if (d < menor) { menor = d; melhor = c; }
    }
    return melhor;
  }

  /** Chamado com a distância da câmera e o alvo: escolhe a cidade e o nível, carrega o que faltar. */
  atualizar(distancia: number, alvoX: number, alvoZ: number) {
    const nivel = (this.nivelZoom = nivelPara(distancia, this.nivelZoom));
    // Chegando perto (antes de a cidade entrar, na distância 26), os arquivos dela já começam a baixar.
    if (distancia < 45) {
      const perto = PrediosReais.maisPerto(this.lugares, alvoX, alvoZ);
      if (perto) this.baixar(perto);
    }
    let lugar = nivel === "longe" ? null : PrediosReais.maisPerto(this.lugares, alvoX, alvoZ);
    // Histerese: com o alvo ainda dentro da cidade atual, ela fica, mesmo que o centro de outra (numa região
    // metropolitana, há várias a poucos km) esteja um pouco mais perto. Sem isso, a cidade trocava e sumia no zoom.
    const atual = this.lugarAtivo;
    if (lugar && atual && lugar.id !== atual.id && Math.hypot(atual.pos[0] - alvoX, atual.pos[1] - alvoZ) < 0.25) lugar = atual;
    this.escala.value = exagero(distancia) * METRO;
    this.relevo.value = Math.min(2.5, exagero(distancia)) * METRO;
    this.nivel = lugar ? nivel : "longe";
    this.ufAtiva = lugar?.uf ?? null;
    if (lugar?.id !== this.lugarAtivo?.id) {
      this.lugarAtivo = lugar;
      // A cidade anterior só sai quando a nova estiver pronta (em montar); saindo de todas, sai já.
      if (!lugar) this.descartar(this.cidade);
      // de volta à cidade que ainda está montada (a outra não chegou a ficar pronta): não precisa montar de novo
      else if (this.carregando !== lugar.id && this.cidade?.id !== lugar.id) void this.montar(lugar);
    }
    this.aplicarNivel();
  }

  private aplicarNivel() {
    if (this.cidade) {
      const g = this.cidade.grupos, n = this.nivel;
      g.cidadeFora.visible = n !== "longe";
      g.cidadeDentro.visible = n === "cidade";
      g.bairroFora.visible = n === "bairro" || n === "rua";
      g.bairroDentro.visible = n === "bairro";
      g.rua.visible = n === "rua";
      if (this.cidade.vias) this.cidade.vias.visible = n === "bairro" || n === "rua";
      if (this.cidade.vida) this.cidade.vida.carros.visible = this.cidade.vida.pessoas.visible = n === "rua";
    }
  }

  get fonte() { return "Prédios: Overture Maps Foundation (ODbL; inclui © colaboradores do OpenStreetMap). Crescimento: estimativas de população do IBGE"; }

  /** Ano (fracionário) do dia simulado; a mancha urbana acompanha a população estimada ou projetada para ele. */
  private ano = ANO_PREDIOS;
  definirData(data: Date) {
    const ano = anoFracionario(data);
    if (Math.abs(ano - this.ano) < 1 / 365) return;
    this.ano = ano;
    this.aplicarMancha();
  }

  private aplicarMancha() {
    const c = this.cidade;
    if (!c) return;
    const { taxa, existentes, extras, fim } = c.mancha;
    const n = celulasVisiveis(existentes, extras, fatorCrescimento(taxa, this.ano, ANO_PREDIOS));
    c.grupos.cidadeFora.count = fim[n - 1] ?? 0;
  }

  private ler(l: Lugar) {
    if (!this.arquivos.has(l.id))
      this.arquivos.set(l.id, fetch(`${this.base}predios/${l.arquivo}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    return this.arquivos.get(l.id)!;
  }

  /** Os prédios um a um do centro (predios/r/<id>.bin): contorno real como retângulo orientado, todos, não só os maiores. */
  /** Ruas do centro (predios/v/<id>.bin): [classe, n, dx1, dy1, ...] por via, em 1e-5 grau a partir do centro. */
  private lerVias(l: Lugar) {
    if (!this.vias.has(l.id))
      this.vias.set(l.id, fetch(`${this.base}predios/v/${l.id}.bin`)
        .then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b && b.byteLength % 2 === 0 ? new Int16Array(b) : null)).catch(() => null));
    return this.vias.get(l.id)!;
  }

  /** Uma malha só com todas as ruas: cada trecho vira uma faixa plana, mais larga e mais escura nas vias grandes. */
  private async montarVias(v: Int16Array, lat0: number, lon0: number, y: number, dentro: (lat: number, lon: number) => boolean, elev: Elevacao,
    f: ReturnType<typeof fatiador>): Promise<THREE.Mesh> {
    // largura em metros por classe: via expressa, tronco, primária, secundária, terciária, sem classe, local
    const LARGURA = [26, 22, 18, 14, 11, 8, 7];
    const COR = ["#8d8f96", "#8d8f96", "#9a9ca3", "#a6a8ae", "#b1b3b8", "#bcbdc1", "#c2c3c6"].map((c) => new THREE.Color(c));
    const pos: number[] = [], cor: number[] = [], el: number[] = [];
    // os triângulos de cada classe à parte: a malha desenha das ruas locais às vias expressas, e a maior cobre a menor
    // no cruzamento pela ordem de desenho (antes era um fio de altura, menor que a precisão da profundidade: piscava)
    const idxClasse: number[][] = LARGURA.map(() => []);
    for (let k = 0; k + 1 < v.length;) {
      if (f.passou()) await f.pausa();
      const classe = Math.min(6, Math.max(0, v[k])), n = v[k + 1];
      const meia = (LARGURA[classe] * METRO) / 2, c = COR[classe], idx = idxClasse[classe];
      for (let p = 0; p + 1 < n; p++) {
        const a = k + 2 + p * 2, b = a + 2;
        // trecho fora dos hexes da cidade fica de fora (a rua acaba na borda do hex, como os prédios)
        if (!dentro(lat0 + (v[a + 1] + v[b + 1]) / 2e5, lon0 + (v[a] + v[b]) / 2e5)) continue;
        const [xa, za] = projetar(lat0 + v[a + 1] / 1e5, lon0 + v[a] / 1e5);
        const [xb, zb] = projetar(lat0 + v[b + 1] / 1e5, lon0 + v[b] / 1e5);
        // trecho longo vira pedaços de uns 60 m, cada um com a altura do terreno, para a rua acompanhar o morro
        const partes = elev === PLANO ? 1 : Math.min(40, Math.max(1, Math.ceil(Math.hypot(xb - xa, zb - za) / (60 * METRO))));
        for (let pp = 0; pp < partes; pp++) {
        const x1 = xa + ((xb - xa) * pp) / partes, z1 = za + ((zb - za) * pp) / partes;
        const x2 = xa + ((xb - xa) * (pp + 1)) / partes, z2 = za + ((zb - za) * (pp + 1)) / partes;
        const dx = x2 - x1, dz = z2 - z1, l = Math.hypot(dx, dz) || 1;
        // prolonga meia largura nas pontas para os trechos se emendarem sem buraco nas curvas
        const ex = (dx / l) * meia, ez = (dz / l) * meia, nx = -ez, nz = ex;
        const i0 = pos.length / 3;
        pos.push(x1 - ex + nx, y, z1 - ez + nz, x1 - ex - nx, y, z1 - ez - nz, x2 + ex + nx, y, z2 + ez + nz, x2 + ex - nx, y, z2 + ez - nz);
        // a rua sobe e desce com o morro (um pouco acima do chão, para não sumir dentro dele entre dois pontos da grade)
        const e1 = elev(-z1 - 14, x1 - 52) + 1.5, e2 = elev(-z2 - 14, x2 - 52) + 1.5;
        el.push(e1, e1, e2, e2);
        for (let q = 0; q < 4; q++) cor.push(c.r, c.g, c.b);
        idx.push(i0, i0 + 2, i0 + 1, i0 + 1, i0 + 2, i0 + 3);
        }
      }
      k += 2 + n * 2;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(cor, 3));
    g.setAttribute("aElev", new THREE.Float32BufferAttribute(el, 1));
    g.setAttribute("normal", paraCima(pos.length / 3));
    const idx = new Uint32Array(idxClasse.reduce((a, l) => a + l.length, 0));
    let o = 0;
    for (let c = idxClasse.length - 1; c >= 0; c--) { idx.set(idxClasse[c], o); o += idxClasse[c].length; }
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    const m = new THREE.Mesh(g, this.materialVias);
    // desenhada depois do chão, sem gravar profundidade (a ordem decide entre as ruas; o chão e os prédios, pela profundidade)
    m.receiveShadow = true; m.frustumCulled = false; m.visible = false; m.renderOrder = 1;
    return m;
  }

  /** Carros nas ruas de verdade (mais nas avenidas) e pessoas andando na beira das ruas locais, em tamanho real. */
  private montarVida(v: Int16Array, lat0: number, lon0: number, dentro: (lat: number, lon: number) => boolean): Vida | null {
    const vias: Via[] = [];
    for (let k = 0; k + 1 < v.length;) {
      const classe = v[k], n = v[k + 1];
      const pts = new Float32Array(n * 2), acum = new Float32Array(n);
      for (let p = 0; p < n; p++) {
        const [x, z] = projetar(lat0 + v[k + 3 + p * 2] / 1e5, lon0 + v[k + 2 + p * 2] / 1e5);
        pts[p * 2] = x; pts[p * 2 + 1] = z;
        if (p) acum[p] = acum[p - 1] + Math.hypot(x - pts[p * 2 - 2], z - pts[p * 2 - 1]);
      }
      const ok = n >= 2 && dentro(lat0 + v[k + 3] / 1e5, lon0 + v[k + 2] / 1e5) && dentro(lat0 + v[k + 1 + n * 2] / 1e5, lon0 + v[k + n * 2] / 1e5);
      if (ok && acum[n - 1] > 20 * METRO) vias.push({ pts, acum, total: acum[n - 1], classe });
      k += 2 + n * 2;
    }
    if (!vias.length) return null;
    const leve = this.leve;
    const nCarros = leve ? 250 : 700, nPessoas = leve ? 250 : 700;
    // sorteio de via com peso: avenidas recebem muito mais carros; pessoas ficam nas ruas locais e terciárias
    const pesoCarro = vias.map((w) => w.total * [8, 7, 6, 4, 3, 1.5, 1][w.classe]);
    const pesoPessoa = vias.map((w) => w.total * (w.classe >= 4 ? 1 : 0.3));
    // sorteio com peso por busca binária na soma acumulada (antes somava todos os pesos a cada carro e pessoa)
    const acumular = (pesos: number[]) => { const a = new Float64Array(pesos.length); let t = 0; pesos.forEach((p, i) => (a[i] = t += p)); return a; };
    const sortear = (acum: Float64Array, r: number) => {
      const x = r * acum[acum.length - 1];
      let lo = 0, hi = acum.length - 1;
      while (lo < hi) { const m = (lo + hi) >> 1; if (acum[m] < x) lo = m + 1; else hi = m; }
      return lo;
    };
    const agentes = (n: number, pesos: number[], vel: [number, number], semente: number): Agente[] => {
      const acum = acumular(pesos);
      return Array.from({ length: n }, (_, i) => {
        const via = sortear(acum, sorteio(i, semente));
        return { via, s: sorteio(i, semente + 1) * vias[via].total, sentido: sorteio(i, semente + 2) < 0.5 ? 1 : -1,
          vel: (vel[0] + sorteio(i, semente + 3) * (vel[1] - vel[0])) * METRO, lado: sorteio(i, semente + 4) < 0.5 ? 1 : -1 };
      });
    };
    const malha = (geo: THREE.BufferGeometry, n: number) => {
      const m = new THREE.InstancedMesh(geo, this.materialVida, n);
      m.frustumCulled = false; m.visible = false; return m;
    };
    const carros = malha(new THREE.BoxGeometry(4.4 * METRO, 1.5 * METRO, 1.8 * METRO).translate(0, 0.75 * METRO, 0), nCarros);
    const pessoas = malha(new THREE.CylinderGeometry(0.25 * METRO, 0.25 * METRO, 1.7 * METRO, 6).translate(0, 0.85 * METRO, 0), nPessoas);
    const CORES_CARRO = ["#f4f4f2", "#c9ccd1", "#2b2f36", "#9aa1aa", "#b3261e", "#1f4e8c", "#e8c33a", "#f4f4f2", "#5a5f66"];
    const CORES_ROUPA = ["#3b6fb6", "#d9534f", "#f0ad4e", "#5cb85c", "#333a44", "#ffffff", "#8e5ea2", "#e67e22"];
    const cor = new THREE.Color();
    for (let i = 0; i < nCarros; i++) carros.setColorAt(i, cor.set(CORES_CARRO[Math.floor(sorteio(i, 91) * CORES_CARRO.length)]));
    for (let i = 0; i < nPessoas; i++) pessoas.setColorAt(i, cor.set(CORES_ROUPA[Math.floor(sorteio(i, 92) * CORES_ROUPA.length)]));
    // velocidades em metros por segundo de animação, aceleradas umas 3 vezes para o movimento aparecer
    return { vias, carros, pessoas, agCarros: agentes(nCarros, pesoCarro, [25, 45], 100), agPessoas: agentes(nPessoas, pesoPessoa, [3, 5], 200) };
  }

  /** Anda com os carros e as pessoas da cidade na tela. Chamado a cada quadro pelo mundo. */
  quadro(dt: number) {
    const vida = this.cidade?.vida;
    if (!vida || !vida.carros.visible) return;
    const tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), um = new THREE.Vector3(1, 1, 1);
    const mover = (ag: Agente[], m: THREE.InstancedMesh, afastar: number) => {
      ag.forEach((a, i) => {
        const w = vida.vias[a.via];
        a.s += a.sentido * a.vel * dt;
        // chegou na ponta da via: volta pelo outro lado (simples, sem rede de cruzamentos)
        if (a.s > w.total) { a.s = w.total; a.sentido = -1; } else if (a.s < 0) { a.s = 0; a.sentido = 1; }
        let k = 1;
        while (k < w.acum.length - 1 && w.acum[k] < a.s) k++;
        const s0 = w.acum[k - 1], f = (a.s - s0) / Math.max(1e-9, w.acum[k] - s0);
        const x1 = w.pts[(k - 1) * 2], z1 = w.pts[(k - 1) * 2 + 1], x2 = w.pts[k * 2], z2 = w.pts[k * 2 + 1];
        const dx = x2 - x1, dz = z2 - z1, l = Math.hypot(dx, dz) || 1;
        // mão de direção (ou calçada) para o lado certo do sentido
        const off = afastar * a.sentido * a.lado;
        const px = x1 + dx * f - (dz / l) * off, pz = z1 + dz * f + (dx / l) * off;
        p.set(px, this.chaoEm(px, pz) + 0.6 * this.relevo.value, pz);
        q.setFromAxisAngle(EIXO_Y, Math.atan2(-dz, dx) + (a.sentido < 0 ? Math.PI : 0));
        m.setMatrixAt(i, tmp.compose(p, q, um));
      });
      m.instanceMatrix.needsUpdate = true;
    };
    mover(vida.agCarros, vida.carros, 1.8 * METRO);
    mover(vida.agPessoas, vida.pessoas, 5 * METRO);
  }

  private lerRua(l: Lugar) {
    if (!this.ruas.has(l.id))
      this.ruas.set(l.id, fetch(`${this.base}predios/r/${l.id}.bin`)
        .then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b && b.byteLength % 12 === 0 ? new Int16Array(b) : null)).catch(() => null));
    return this.ruas.get(l.id)!;
  }

  /** Tira a cidade da tela (ou joga fora uma montada que não chegou a entrar) e devolve a memória de vídeo. */
  private descartar(c: Cidade | null) {
    if (!c) return;
    for (const m of Object.values(c.grupos)) { this.grupo.remove(m); m.geometry.dispose(); m.dispose(); }
    if (c.chao) { this.grupo.remove(c.chao); c.chao.geometry.dispose(); }
    if (c.vias) { this.grupo.remove(c.vias); c.vias.geometry.dispose(); }
    if (c.vida) for (const m of [c.vida.carros, c.vida.pessoas]) { this.grupo.remove(m); m.geometry.dispose(); m.dispose(); }
    if (c === this.cidade) { this.terreno?.restaurar(); this.cidade = null; }
  }

  /** Começa a baixar os arquivos do lugar (prédios, ruas, vias e relevo), se ainda não baixou. */
  private baixar(l: Lugar) {
    return Promise.all([this.ler(l), this.lerRua(l), this.lerVias(l), this.lerRelevo(l)]);
  }

  private lerRelevo(l: Lugar) {
    if (!this.relevos.has(l.id))
      this.relevos.set(l.id, fetch(`${this.base}predios/t/${l.id}.bin`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => {
        if (!b || b.byteLength < 8 || b.byteLength % 2) return null;
        const v = new Int16Array(b), n = v[1];
        return n >= 2 && v.length === 2 + n * n ? { r: v[0] / 1e4, n, m: v.subarray(2) } : null;
      }).catch(() => null));
    return this.relevos.get(l.id)!;
  }

  /** A altitude em metros (mar e erro de dado viram 0), interpolada na grade do relevo. */
  private static altitude(t: Relevo, lat0: number, lon0: number, lat: number, lon: number) {
    const f = (t.n - 1) / (2 * t.r);
    const u = Math.min(t.n - 1.001, Math.max(0, (lon - (lon0 - t.r)) * f)), w = Math.min(t.n - 1.001, Math.max(0, ((lat0 + t.r) - lat) * f));
    const j = Math.floor(u), i = Math.floor(w), fu = u - j, fw = w - i, n = t.n;
    const a = (k: number) => metros(t.m[k]);
    // a mesma interpolação dos dois triângulos da malha do chão (diagonal do nordeste ao sudoeste), para o que pousa
    // nele ficar exatamente na superfície desenhada, nem enterrado nem no ar
    const no = a(i * n + j), ne = a(i * n + j + 1), so = a((i + 1) * n + j), se = a((i + 1) * n + j + 1);
    return fu + fw <= 1 ? no + (ne - no) * fu + (so - no) * fw : se + (so - se) * (1 - fu) + (ne - se) * (1 - fw);
  }

  /**
   * O chão da cidade com o relevo real: a grade do arquivo vira uma malha contínua, só nos hexes da cidade, com uma
   * saia descendo na borda até a terra do hex. Cada vértice guarda quantos metros está acima do ponto mais baixo.
   */
  private async montarChao(t: Relevo, lat0: number, lon0: number, base: number, dentro: (lat: number, lon: number) => boolean, elev: Elevacao,
    f: ReturnType<typeof fatiador>, urbanoEm: (lat: number, lon: number) => number, corHex?: (lat: number, lon: number) => THREE.Color | null) {
    const n = t.n, passo = (2 * t.r) / (n - 1);
    const pos: number[] = [], cor: number[] = [], el: number[] = [], idx: number[] = [], nor: number[] = [];
    const urbano = new THREE.Color("#cfccc0"), mato = new THREE.Color("#93db7c"), agua = new THREE.Color("#8fb8cf"), c = new THREE.Color();
    const indice = new Int32Array(n * n).fill(-1);
    // a normal do relevo na escala vertical de perto (2,5 vezes): morro com sombreado suave, não em facetas
    const dz = (2 * passo) / (2.5 * METRO);
    const vert = (i: number, j: number) => {
      const k = i * n + j;
      if (indice[k] >= 0) return indice[k];
      let lat = lat0 + t.r - i * passo, lon = lon0 - t.r + j * passo;
      // O vértice da beira que cai fora dos hexes da cidade escorrega até a borda do hex, na direção dos quadrados
      // de dentro: a beira segue o lado do hexágono, em vez de uma escada de quadrados com uma saia serrilhada.
      if (!dentro(lat, lon)) {
        let cLat = 0, cLon = 0, q = 0;
        for (const [a, b] of [[i - 1, j - 1], [i - 1, j], [i, j - 1], [i, j]] as const)
          if (ok(a, b)) { cLat += lat0 + t.r - (a + 0.5) * passo; cLon += lon0 - t.r + (b + 0.5) * passo; q++; }
        if (q) {
          let inLat = cLat / q, inLon = cLon / q, foraLat = lat, foraLon = lon;
          if (dentro(inLat, inLon)) {
            for (let it = 0; it < 10; it++) {
              const mLat = (inLat + foraLat) / 2, mLon = (inLon + foraLon) / 2;
              if (dentro(mLat, mLon)) { inLat = mLat; inLon = mLon; } else { foraLat = mLat; foraLon = mLon; }
            }
            lat = inLat; lon = inLon;
          }
        }
      }
      const [x, z] = projetar(lat, lon), e = elev(lat, lon);
      pos.push(x, base, z); el.push(e);
      const ex = elev(lat, lon + passo) - elev(lat, lon - passo), en = elev(lat + passo, lon) - elev(lat - passo, lon);
      // leste é +x e norte é -z
      const nx = -ex, ny = dz, nz = en, l = Math.hypot(nx, ny, nz) || 1;
      nor.push(nx / l, ny / l, nz / l);
      // Mar, baía, rio e lago com cor de água; o resto com a cor do próprio hex do mapa (o mesmo verde ou bege dos
      // vizinhos), puxando para o cinza do asfalto só onde há cidade. Antes era tudo cinza: o hex destoava do mapa.
      if (t.m[k] < 0) c.copy(agua);
      else c.copy(corHex?.(lat, lon) ?? mato).lerp(urbano, urbanoEm(lat, lon)).offsetHSL(0, 0, (sorteio(i, j) - 0.5) * 0.015);
      cor.push(c.r, c.g, c.b);
      return (indice[k] = pos.length / 3 - 1);
    };
    // quadrado da grade entra se o centro dele está nos hexes da cidade; a borda é onde o vizinho não entra
    const entra = new Uint8Array((n - 1) * (n - 1));
    for (let i = 0; i < n - 1; i++) {
      if (f.passou()) await f.pausa();
      for (let j = 0; j < n - 1; j++)
        entra[i * (n - 1) + j] = dentro(lat0 + t.r - (i + 0.5) * passo, lon0 - t.r + (j + 0.5) * passo) ? 1 : 0;
    }
    const ok = (i: number, j: number) => i >= 0 && j >= 0 && i < n - 1 && j < n - 1 && entra[i * (n - 1) + j] === 1;
    const fundo = base - 0.06;
    const [cx, cz] = projetar(lat0, lon0);
    const saia = (a: number, b: number) => {
      // dois vértices de cima (os da borda) e dois embaixo, na altura da terra do hex, sem elevação
      const i0 = pos.length / 3;
      pos.push(pos[a * 3], fundo, pos[a * 3 + 2], pos[b * 3], fundo, pos[b * 3 + 2]); el.push(0, 0);
      // a saia é uma parede: normal na horizontal, para fora a partir do centro da cidade (a da beira de cada trecho
      // alterna nos dentes que sobram da grade e deixava a parede listrada)
      const ex = (pos[a * 3] + pos[b * 3]) / 2 - cx, ez = (pos[a * 3 + 2] + pos[b * 3 + 2]) / 2 - cz, le = Math.hypot(ex, ez) || 1;
      for (let q = 0; q < 4; q++) nor.push(ex / le, 0, ez / le);
      cor.push(0.55, 0.42, 0.3, 0.55, 0.42, 0.3);
      // cópias dos de cima, com a cor de terra, para a saia não herdar a cor do chão
      pos.push(pos[a * 3], base, pos[a * 3 + 2], pos[b * 3], base, pos[b * 3 + 2]); el.push(el[a], el[b]);
      cor.push(0.55, 0.42, 0.3, 0.55, 0.42, 0.3);
      idx.push(i0 + 2, i0, i0 + 3, i0 + 3, i0, i0 + 1);
    };
    for (let i = 0; i < n - 1; i++) {
      if (f.passou()) await f.pausa();
      for (let j = 0; j < n - 1; j++) {
        if (!ok(i, j)) continue;
        const a = vert(i, j), b = vert(i, j + 1), cc = vert(i + 1, j), d = vert(i + 1, j + 1);
        // norte é -z e leste é +x: a, b em cima (norte), c, d embaixo (sul); triângulos voltados para cima
        idx.push(a, cc, b, b, cc, d);
        if (!ok(i - 1, j)) saia(b, a);
        if (!ok(i + 1, j)) saia(cc, d);
        if (!ok(i, j - 1)) saia(a, cc);
        if (!ok(i, j + 1)) saia(d, b);
      }
    }
    if (!idx.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute("color", new THREE.Float32BufferAttribute(cor, 3));
    g.setAttribute("aElev", new THREE.Float32BufferAttribute(el, 1));
    g.setIndex(idx);
    g.setAttribute("normal", new THREE.Float32BufferAttribute(nor, 3));
    const m = new THREE.Mesh(g, this.materialChao);
    m.receiveShadow = true; m.frustumCulled = false;
    return m;
  }

  /**
   * Monta a cidade fora da tela, em fatias de poucos milissegundos por quadro (antes era tudo num quadro só: 100 a
   * 300 ms de tela parada bem quando a cidade aparecia), compila os shaders sem travar e só então troca a cidade
   * anterior por ela, de uma vez. Se a câmera sair dela no meio, a montagem para e é jogada fora.
   */
  private async montar(l: Lugar) {
    this.carregando = l.id;
    try {
      await this.montarFatiado(l);
    } finally {
      if (this.carregando === l.id) this.carregando = null;
    }
  }

  private async montarFatiado(l: Lugar) {
    const [a, ruaReal, viasReais, relevo] = await this.baixar(l);
    const ativo = () => this.lugarAtivo?.id === l.id;
    if (!a || !ativo()) return;
    const f = fatiador();
    const [lat0, lon0] = a.centro;
    const { cidade, bairro, rua } = a.niveis;
    const tmp = new THREE.Matrix4(), pos = new THREE.Vector3(), esc = new THREE.Vector3(), q = new THREE.Quaternion(), cor = new THREE.Color();
    const malha = (n: number) => {
      // cada malha com a sua cópia da caixa, para levar a elevação de cada prédio (atributo por instância)
      const geo = this.geo.clone();
      geo.setAttribute("aElev", new THREE.InstancedBufferAttribute(new Float32Array(Math.max(1, n)), 1));
      const m = new THREE.InstancedMesh(geo, this.material, Math.max(1, n));
      m.count = 0; m.receiveShadow = true; m.frustumCulled = false; m.visible = false;
      return m;
    };
    const azul = new THREE.Color("#c9d4e3");
    // A cidade ocupa os próprios hexágonos do mapa: os que ela cobre descem ou sobem até a altura do hex do centro
    // e ganham o tom de chão urbano. Prédios, ruas e gente ficam só dentro desses hexes, então a cidade tem o
    // contorno hexagonal do mapa e tudo pousa no mesmo chão (antes, parte ficava no ar na beira dos degraus).
    // Aqui só se mede quais são; eles mudam quando a cidade entra na tela, no fim.
    const raioCidade = cidade.raio;
    const area = this.terreno?.medir(lat0, lon0, raioCidade);
    const chao = area?.chao ?? this.alturaEm(lat0, lon0);
    const dentro = area?.dentro ?? (() => true);
    // Com o relevo real, a tampa desses hexes some e entra um chão contínuo com os morros de verdade (de perto);
    // de longe continuam os hexágonos. Tudo (prédio, rua, carro) pousa nesse chão.
    let elev: Elevacao = PLANO, chaoReal: THREE.Mesh | null = null;
    if (relevo) {
      // o ponto mais baixo dos hexes da cidade fica na altura do hex do centro; o resto sobe a partir dele
      let minimo = Infinity;
      const passo = (2 * relevo.r) / (relevo.n - 1);
      for (let i = 0; i < relevo.n; i++) {
        if (f.passou()) { await f.pausa(); if (!ativo()) return; }
        for (let j = 0; j < relevo.n; j++) {
          const lat = lat0 + relevo.r - i * passo, lon = lon0 - relevo.r + j * passo;
          if (dentro(lat, lon)) minimo = Math.min(minimo, metros(relevo.m[i * relevo.n + j]));
        }
      }
      if (Number.isFinite(minimo)) {
        elev = (lat, lon) => PrediosReais.altitude(relevo, lat0, lon0, lat, lon) - minimo;
        // quanto de cidade há em cada ponto: a cobertura das células do nível cidade, suavizada com as vizinhas
        const cob = new Map<number, number>();
        for (const [ci, cj, cc] of cidade.celulas) cob.set(ci * 65536 + cj, cc);
        const urbanoEm = (lat: number, lon: number) => {
          const ci = Math.floor((lon - lon0) / cidade.passo), cj = Math.floor((lat - lat0) / cidade.passo);
          let soma = 0;
          for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) soma += cob.get((ci + a) * 65536 + cj + b) ?? 0;
          return Math.min(0.9, (soma / 9 / 1000) * 3);
        };
        chaoReal = await this.montarChao(relevo, lat0, lon0, chao, dentro, elev, f, urbanoEm, area?.cor);
      }
    }
    // sem a malha de relevo (arquivo faltando ou vazio), a tampa do hex fica e o chão é plano
    if (!chaoReal) elev = PLANO;
    const por = (m: THREE.InstancedMesh, lat: number, lon: number, lado: number, altura: number, semente: number, largura = lado, giro?: number) => {
      if (!dentro(lat, lon)) return;
      const [x, z] = projetar(lat, lon);
      // Sem altura registrada (a maioria fora de SP, DF, Rio e Fortaleza): de 1 a 4 andares, sorteados por prédio.
      const alt = altura || ALTURA_PADRAO * (0.5 + sorteio(semente, 7) * 1.6);
      // giro real (do contorno do prédio) quando há; senão, um pequeno giro sorteado
      q.setFromAxisAngle(EIXO_Y, giro ?? (sorteio(semente, 11) - 0.5) * 0.5);
      m.setMatrixAt(m.count, tmp.compose(pos.set(x, chao, z), q, esc.set(lado, alt, largura)));
      // no morro, o prédio parte do ponto mais baixo do terreno sob ele (senão o lado de baixo da ladeira fica no ar)
      if (elev !== PLANO) {
        const r = Math.max(lado, largura) / 2;
        const e = Math.min(elev(lat, lon), elev(lat + r, lon + r), elev(lat - r, lon - r), elev(lat + r, lon - r), elev(lat - r, lon + r));
        (m.geometry.getAttribute("aElev") as THREE.InstancedBufferAttribute).setX(m.count, e);
      }
      // cores variadas como numa cidade real; torres altas puxam para o cinza azulado do vidro e do concreto
      cor.set(PALETA[Math.floor(sorteio(semente, 3) * PALETA.length)]).lerp(azul, Math.min(0.8, alt / 90));
      m.setColorAt(m.count, cor);
      m.count++;
    };
    // Uma célula vira um quarteirão: alguns prédios de tamanhos diferentes espalhados nela, e não uma caixa só.
    const POR_CELULA = 4;
    const celulas = async (c: Celulas, raioDentro: number, fora: THREE.InstancedMesh, dentro: THREE.InstancedMesh, fim?: number[]) => {
      for (const [i, j, cob, media, , ] of c.celulas) {
        if (f.passou()) await f.pausa();
        const ehDentro = Math.abs((i + 0.5) * c.passo) < raioDentro && Math.abs((j + 0.5) * c.passo) < raioDentro;
        const lado = c.passo * Math.sqrt(cob / 1000) * 0.92;
        for (let k = 0; k < POR_CELULA; k++) {
          const s = (i * 7919 + j) * 4 + k;
          const di = k % 2 === 0 ? 0.25 : 0.75, dj = k < 2 ? 0.25 : 0.75;
          const lon = lon0 + (i + di + (sorteio(s, 1) - 0.5) * 0.2) * c.passo, lat = lat0 + (j + dj + (sorteio(s, 2) - 0.5) * 0.2) * c.passo;
          const l1 = lado * (0.32 + sorteio(s, 4) * 0.2), l2 = lado * (0.32 + sorteio(s, 5) * 0.2);
          const h = media ? media * (0.6 + sorteio(s, 6) * 0.8) : 0;
          por(ehDentro ? dentro : fora, lat, lon, l1, h, s, l2);
        }
        fim?.push(fora.count);
      }
    };
    // A mancha do nível cidade, do centro para a borda, mais as células onde ela cresce (no fim da lista): o dia
    // simulado decide quantas aparecem (definirData). Antes do release dos prédios a cidade era menor; depois, maior.
    const ordenadas = [...cidade.celulas].sort((a, b) => Math.hypot(a[0] + 0.5, a[1] + 0.5) - Math.hypot(b[0] + 0.5, b[1] + 0.5));
    const limite = Math.floor(cidade.raio / cidade.passo) - 1;
    const naTerra = (lat: number, lon: number) => {
      if (!relevo) return true;
      const k = (relevo.n - 1) / (2 * relevo.r);
      const u = Math.round((lon - (lon0 - relevo.r)) * k), w = Math.round(((lat0 + relevo.r) - lat) * k);
      return u < 0 || w < 0 || u >= relevo.n || w >= relevo.n || relevo.m[w * relevo.n + u] >= 0;
    };
    const extras = celulasDeCrescimento(ordenadas, Math.ceil(ordenadas.length * FOLGA_CRESCIMENTO), (i, j) => {
      if (Math.abs(i) > limite || Math.abs(j) > limite) return false;
      const lat = lat0 + (j + 0.5) * cidade.passo, lon = lon0 + (i + 0.5) * cidade.passo;
      return dentro(lat, lon) && naTerra(lat, lon);
    });
    const mancha = { taxa: TAXAS[l.id] ?? 0, existentes: ordenadas.length, extras: extras.length, fim: [] as number[] };
    const g = {
      cidadeFora: malha((cidade.celulas.length + extras.length) * POR_CELULA), cidadeDentro: malha(cidade.celulas.length * POR_CELULA),
      bairroFora: malha(bairro.celulas.length * POR_CELULA), bairroDentro: malha(bairro.celulas.length * POR_CELULA), rua: malha(ruaReal ? ruaReal.length / 6 : rua.predios.length),
    };
    const nova: Cidade = { id: l.id, uf: l.uf, relevo: !!chaoReal, grupos: g, vias: null, vida: null, chao: chaoReal, base: chao, elev, mancha };
    // daqui em diante, se a câmera sair da cidade numa pausa, o que já foi montado é jogado fora
    const seguir = async () => {
      if (!f.passou()) return true;
      await f.pausa();
      if (ativo()) return true;
      this.descartar(nova);
      return false;
    };
    await celulas({ ...cidade, celulas: [...ordenadas, ...extras] }, bairro.raio, g.cidadeFora, g.cidadeDentro, mancha.fim);
    if (!(await seguir())) return;
    await celulas(bairro, rua.raio, g.bairroFora, g.bairroDentro);
    if (!(await seguir())) return;
    if (ruaReal) {
      // [dx, dy, comprimento, largura, ângulo a partir do leste, altura]: o leste é +x e o norte é -z na cena
      for (let k = 0; k < ruaReal.length; k += 6) {
        if ((k & 1023) === 0 && !(await seguir())) return;
        const [dx, dy, c, w, ang, h] = ruaReal.subarray(k, k + 6);
        por(g.rua, lat0 + dy / 1e5, lon0 + dx / 1e5, c * METRO, h, k + 17, w * METRO, (ang * Math.PI) / 180);
      }
    } else {
      rua.predios.forEach(([dx, dy, lado, altura], n) => por(g.rua, lat0 + dy / 1e5, lon0 + dx / 1e5, lado * METRO, altura, n * 31 + 17));
    }
    for (const m of Object.values(g)) {
      m.instanceMatrix.needsUpdate = true;
      m.geometry.getAttribute("aElev").needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    if (viasReais) {
      nova.vias = await this.montarVias(viasReais, lat0, lon0, chao, dentro, elev, f);
      if (!(await seguir())) return;
      nova.vida = this.montarVida(viasReais, lat0, lon0, dentro);
    }
    if (!(await seguir())) return;
    // Os shaders da cidade compilam antes de ela aparecer, sem travar a tela (só a primeira cidade compila de fato).
    const pecas = new THREE.Group();
    pecas.add(...Object.values(g), ...[nova.vias, nova.chao, nova.vida?.carros, nova.vida?.pessoas].filter((o): o is THREE.Mesh => !!o));
    const visiveis = pecas.children.map((o) => o.visible);
    pecas.children.forEach((o) => (o.visible = true));
    // só o que ainda não foi compilado (material e tipo de malha): a partir da segunda cidade, nada
    const chaves = pecas.children.map((o) => `${((o as THREE.Mesh).material as THREE.Material).uuid}:${o instanceof THREE.InstancedMesh}`);
    if (chaves.some((k) => !this.compilados.has(k))) {
      try { await this.terreno?.preparar?.(pecas); chaves.forEach((k) => this.compilados.add(k)); } catch { /* compila ao desenhar */ }
    }
    pecas.children.forEach((o, i) => (o.visible = visiveis[i]));
    pecas.clear();
    if (!ativo()) { this.descartar(nova); return; }
    // A troca, num quadro só e curta: sai a cidade anterior, os hexes se ajustam e a nova entra no nível do momento.
    this.descartar(this.cidade);
    this.terreno?.nivelar(lat0, lon0, raioCidade, nova.relevo);
    this.chaoSemCidade = chao;
    for (const o of [...Object.values(g), nova.vias, nova.vida?.carros, nova.vida?.pessoas, nova.chao]) if (o) this.grupo.add(o);
    this.cidade = nova;
    this.aplicarMancha();
    this.aplicarNivel();
  }
}
