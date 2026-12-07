import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import {
  UFS, POR_UF, ESTRADAS, projetar, dentroDoBrasil, ufDoPonto, biomaDoPonto, type Bioma, type Uf, type InfoUf,
} from "../dados/geografia";
import { rng, ruido } from "./aleatorio";
import { hexReal, perdaReal, RIOS, RODOVIAS, ANOS_PERDA, type HexReal, type PerdaReal } from "../dados/malha";
import * as P from "./pecas";
import { TENDENCIA_ATUAL } from "../dados/prodes";
import { PrediosReais } from "./predios";
import type { EstadoDia, Evento } from "../tipos";

const RAIO_HEX = 0.3;
const NIVEL_MAR = 0.04;
const DEGRAU = 0.07;
/** Canto noroeste da grade de hexes (linha 0, coluna 0). */
const LAT0 = 5.5, LON0 = -74;

// Paleta pastel do diorama.
const GRAMA: Record<Bioma, string> = {
  amazonia: "#7fcf6e",
  cerrado: "#cfd47a",
  caatinga: "#ecd08f",
  mata_atlantica: "#93db7c",
  pantanal: "#8fd6a8",
  pampa: "#b5e38a",
};
const AREIA = new THREE.Color("#f7e2b0");
const TERRA = "#c99a6b";
/** Tom do topo dos hexes ocupados pela cidade de perto: asfalto e calçada claros. */
const CHAO_URBANO = new THREE.Color("#cfccc0");
const DESMATADO = new THREE.Color("#d9b27c");
const FELIZ = new THREE.Color("#5fd38d"), TRISTE = new THREE.Color("#ff7b72"), NEUTRO = new THREE.Color("#ffd66b");
const AZUL = new THREE.Color("#4f8bff"), VERMELHO = new THREE.Color("#ff4d4d");
const CEU_DIA = ["#bfe9ff", "#fdf6e3"], CEU_NOITE = ["#26285c", "#5b4b8a"], CEU_AURORA = ["#ffc2a8", "#ffe9c7"];
const MAR_DIA = new THREE.Color("#7fd6dc"), MAR_NOITE = new THREE.Color("#2b4f7a");
const EIXO_X = new THREE.Vector3(1, 0, 0);
const COR_TIPO_EVENTO: Record<string, THREE.Color> = {
  lei: new THREE.Color("#5aa9ff"),
  ato: new THREE.Color("#b58cff"),
  choque: new THREE.Color("#ff9f5a"),
};
const TETOS = ["#ff8c69", "#e9765b", "#5bbfb5", "#f2b84b", "#b48ee0", "#6aa7e8", "#f28fb0"];
const PELES = ["#f9d7b9", "#e8b48f", "#c68b5e", "#8d5a3b", "#6b4029", "#f3c9a5"];
const CARROS = ["#ff6b6b", "#ffd166", "#4ecdc4", "#5e9cff", "#b388ff", "#ff9f68", "#ffffff"];

interface Hex { lat: number; lon: number; x: number; z: number; h: number; uf: Uf; bioma: Bioma; praia: boolean; cor: THREE.Color; real: HexReal | null; perda: PerdaReal | null }
const AGRO = new THREE.Color("#e6d98a"), URBANO = new THREE.Color("#c9c3bb"), AGUA_DOCE = new THREE.Color("#8fcfe0");

/** Altitude real (m) em degraus: até ~1.400 m vira de 2 a 9 degraus. */
function alturaReal(m: number): number {
  return DEGRAU * 2 + Math.round(Math.min(1400, Math.max(0, m)) / 200) * DEGRAU;
}
interface Planta { malha: number; hex: number; limiar: number; matriz: THREE.Matrix4; j?: number; cor?: THREE.Color }
interface Pessoa { cidade: InfoUf; raio: number; angulo: number; vel: number; fase: number; parada: number; humorRuido: number }
interface Veiculo { estrada: number; t: number; vel: number; limiar: number; caminhao: number }
interface Nuvem { malha: THREE.Mesh; vel: number }
interface Barco { malha: THREE.InstancedMesh; i: number; cx: number; cz: number; r: number; ang: number; vel: number }
interface Pino { evento: Evento; x: number; y: number; z: number; marcador: THREE.Mesh; anel: THREE.Mesh; nascimento: number }

/** Altura do terreno em degraus, como um diorama de blocos: planalto central e serras do Sudeste mais altos. */
function altura(lat: number, lon: number): number {
  const planalto = Math.exp(-(((lat + 16) / 9) ** 2 + ((lon + 47) / 10) ** 2)) * 0.3;
  const serra = lat < -18 && lon > -50 ? Math.exp(-(((lon + 44.5 - (lat + 22) * 0.4) / 1.6) ** 2)) * 0.25 : 0;
  const bruto = 0.16 + planalto + serra + ruido(lon * 0.6, lat * 0.6) * 0.05;
  return Math.round(bruto / DEGRAU) * DEGRAU;
}

/**
 * Modo leve: celulares e aparelhos com pouca memória. A memória de vídeo de um celular é pequena e,
 * quando acaba, o navegador derruba o 3D (e às vezes a página). Menos resolução, sem antisserrilhado
 * e sem sombras cabem com folga. ?leve força; um 3D que já caiu neste aparelho também.
 */
export function modoLeve(): boolean {
  const q = new URLSearchParams(location.search);
  if (q.has("pesado")) return false;
  if (q.has("leve")) return true;
  try { if (localStorage.getItem("mapa-leve") === "1") return true; } catch { /* modo privado */ }
  const mem = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
  return matchMedia("(pointer: coarse)").matches || (mem !== undefined && mem <= 4);
}

export class Mundo {
  readonly leve = modoLeve();
  /** O navegador tirou o contexto WebGL (falta de memória de vídeo): para de desenhar até ele voltar. */
  private perdido = false;
  /** Avisado quando o 3D cai, para a interface mostrar um aviso em vez de ficar branca. */
  aoPerderContexto: (() => void) | null = null;
  readonly renderer: THREE.WebGLRenderer;
  readonly cena = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controles: OrbitControls;

  private sol = new THREE.DirectionalLight("#fff1d6", 2.3);
  private ceu = new THREE.HemisphereLight("#fff4e0", "#a8cf9a", 1.15);
  private oceano!: THREE.Mesh;
  private hexes: Hex[] = [];
  private terra!: THREE.InstancedMesh;
  /** Hexes que a cidade na tela nivelou (voltam ao normal quando ela sai). */
  private nivelados: number[] = [];
  private niveladosSet = new Set<number>();
  /** Índice de cada hex pela linha e coluna da grade, para achar o hex de um ponto sem percorrer a lista. */
  private grade = new Map<number, number>();
  private alturaPorChave = new Map<string, number>();
  private grama!: THREE.InstancedMesh;
  private plantas: Planta[] = [];
  private malhasPlantas: THREE.InstancedMesh[] = [];
  private focos!: THREE.InstancedMesh;
  private focosPos: THREE.Vector3[] = [];
  private casas: { x: number; z: number; y: number; esc: number; rot: number; uf: Uf }[] = [];
  private paredes!: THREE.InstancedMesh;
  private telhados!: THREE.InstancedMesh;
  private torresBase: { x: number; z: number; y: number; larg: number; alt: number; uf: Uf }[] = [];
  /** Peças em escala de maquete (árvores, gente, carros, rodovias): somem quando a câmera desce ao nível da rua. */
  private miudezas: THREE.Object3D[] = [];
  /** Gente, carros e marcadores: somem já no nível da cidade, onde ficariam do tamanho de quarteirões. */
  private gente: THREE.Object3D[] = [];
  private predios!: PrediosReais;
  /**
   * Quanto da maquete aparece (1 inteira, 0 nada): diminui aos poucos entre as distâncias 14 e 5 perto de uma cidade.
   * Antes, árvores, rios e rodovias do país inteiro sumiam de uma vez ao passar da distância 26, no meio do zoom.
   */
  private tamanhoMaquete = { value: 1 };
  private ufVista: Uf | null = null;
  private torres!: THREE.InstancedMesh;
  private materialJanelas!: THREE.MeshStandardMaterial;
  private estradas: THREE.CatmullRomCurve3[] = [];
  private veiculos: Veiculo[] = [];
  private malhasVeiculos: THREE.InstancedMesh[] = [];
  private pessoas: Pessoa[] = [];
  private corpos!: THREE.InstancedMesh;
  private cabecas!: THREE.InstancedMesh;
  private sirenes!: THREE.InstancedMesh;
  private sirenesPos: { pos: THREE.Vector3; limiar: number; fase: number }[] = [];
  private nuvens: Nuvem[] = [];
  private barcos: Barco[] = [];
  private pinos: Pino[] = [];
  private grupoPinos = new THREE.Group();
  private geoMarcador = P.marcador();
  private camada: Map<string, THREE.Color> | null = null;
  /** Camada pintada hex a hex (desmatamento), no lugar da camada por UF. */
  private camadaHex: (THREE.Color | null)[] | null = null;
  /** Perda projetada depois do último ano medido, por hex (fração da área), conforme o meio ambiente simulado. */
  private perdaFutura: number[] = [];
  private escalaDesmatamento: { de: THREE.Color; ate: THREE.Color; max: number } | null = null;
  private chuvaPos: { cx: number; cz: number; y0: number; dx: number; dz: number; fase: number; vel: number; uf: string }[] = [];
  private gotas!: THREE.InstancedMesh;
  private nuvensChuva = new Map<string, THREE.Mesh>();
  private chovendo = new Set<string>();
  private geoNuvem = P.nuvem(rng(53));
  private matNuvemChuva = new THREE.MeshStandardMaterial({ color: "#8a93a6", roughness: 1, flatShading: true, transparent: true, opacity: 0.92 });

  private densidadeFloresta = 0.85;
  private atividade = 1;
  private fracaoParada = 0.2;
  private inseguranca = 0.3;
  private queimadas = 0;
  private fatorRenda = 1;
  private luzServicos = 1;
  private humorRegiao: Record<string, number> = {};

  private tmp = new THREE.Matrix4();
  private tmpQ = new THREE.Quaternion();
  private tmpV = new THREE.Vector3();
  private tmpS = new THREE.Vector3();
  private tmpC = new THREE.Color();
  private quadroN = 0;
  private tAnterior = 0;
  private dtZoom = 0.016;

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: !this.leve, alpha: true, powerPreference: this.leve ? "low-power" : "default" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.leve ? 1.25 : 2));
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.shadowMap.enabled = !this.leve;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    container.appendChild(this.renderer.domElement);
    const tela = this.renderer.domElement;
    tela.addEventListener("webglcontextlost", (e) => {
      // preventDefault pede ao navegador para devolver o contexto quando puder (o three.js recarrega tudo)
      e.preventDefault();
      this.perdido = true;
      try { localStorage.setItem("mapa-leve", "1"); } catch { /* modo privado */ }
      this.aoPerderContexto?.();
    });
    tela.addEventListener("webglcontextrestored", () => { this.perdido = false; });

    // Lente fechada e câmera longe: o efeito de maquete.
    this.camera = new THREE.PerspectiveCamera(24, 1, 1, 500);
    this.camera.position.set(4, 50, 58);
    this.controles = new OrbitControls(this.camera, this.renderer.domElement);
    this.controles.target.set(-1, 0, 1);
    this.controles.enableDamping = true;
    this.controles.autoRotate = true;
    this.controles.autoRotateSpeed = 0.2;
    this.controles.maxPolarAngle = Math.PI * 0.4;
    this.controles.minDistance = 4;
    this.controles.maxDistance = 140;

    this.cena.add(this.ceu);
    this.sol.castShadow = true;
    this.sol.shadow.mapSize.set(this.leve ? 1024 : 2048, this.leve ? 1024 : 2048);
    this.sol.shadow.radius = 4;
    this.sol.shadow.bias = -0.0004;
    const cam = this.sol.shadow.camera;
    cam.left = -30; cam.right = 30; cam.top = 30; cam.bottom = -30; cam.near = 1; cam.far = 150;
    this.cena.add(this.sol, this.sol.target);

    this.criarOceano();
    this.criarTerreno();
    this.criarPlantas();
    this.criarFocos();
    this.criarCidades();
    this.criarRios();
    this.criarEstradas();
    this.criarVeiculos();
    this.criarPessoas();
    this.criarSirenes();
    this.criarNuvens();
    this.criarBarcos();
    this.criarChuva();
    this.cena.add(this.grupoPinos);
    this.gente.push(this.grupoPinos);
    this.predios = new PrediosReais(import.meta.env.BASE_URL, (lat, lon) => this.alturaEm(lat, lon), this.leve, {
      medir: (lat, lon, raio) => this.areaCidade(lat, lon, raio),
      nivelar: (lat, lon, raio, relevo) => this.nivelarCidade(lat, lon, raio, relevo),
      restaurar: () => this.restaurarCidade(),
      // compila os shaders da cidade nova sem travar (o navegador compila em paralelo, quando sabe)
      preparar: (o) => this.renderer.compileAsync(o, this.camera, this.cena).then(() => undefined),
    });
    this.cena.add(this.predios.grupo);

    new ResizeObserver(() => this.redimensionar()).observe(container);
    this.redimensionar();
  }

  private redimensionar() {
    const { clientWidth: w, clientHeight: h } = this.container;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  /**
   * Uma peça da maquete que some de perto da cidade: as instanciadas (árvores, focos) encolhem até a base pelo shader,
   * sem refazer as matrizes; as fitas (rios, rodovias) ficam transparentes.
   */
  private maquete(o: THREE.Mesh) {
    this.miudezas.push(o);
    // sempre transparentes (opacidade 1 até a cidade chegar): ligar a transparência só na hora troca o shader e trava
    if (!(o instanceof THREE.InstancedMesh)) { (o.material as THREE.Material).transparent = true; return; }
    const tamanho = this.tamanhoMaquete;
    (o.material as THREE.Material).onBeforeCompile = (s) => {
      s.uniforms.uTamanho = tamanho;
      s.vertexShader = "uniform float uTamanho;\n" + s.vertexShader.replace("#include <begin_vertex>", "#include <begin_vertex>\ntransformed *= uTamanho;");
    };
  }

  private alturaEm(lat: number, lon: number): number {
    // A altura de um ponto é a do hex mais próximo (para pessoas, carros e casas pousarem no degrau certo).
    let melhor = altura(lat, lon), menor = Infinity;
    for (const dLat of [-1, 0, 1]) for (const dLon of [-1, 0, 1]) {
      const h = this.alturaPorChave.get(`${Math.round(lat / (1.5 * RAIO_HEX)) + dLat}:${Math.round(lon / (Math.sqrt(3) * RAIO_HEX)) + dLon}`);
      if (h === undefined) continue;
      const d = dLat * dLat + dLon * dLon;
      if (d < menor) { menor = d; melhor = h; }
    }
    return melhor;
  }

  // ---------------------------------------------------------------- construção

  private criarOceano() {
    const geo = new THREE.CircleGeometry(160, 64);
    geo.rotateX(-Math.PI / 2);
    this.oceano = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: MAR_DIA, roughness: 0.25, metalness: 0.05, transparent: true, opacity: 0.92 }));
    this.oceano.position.y = NIVEL_MAR;
    this.cena.add(this.oceano);
    // Fundo raso mais claro em volta do continente.
    const raso = new THREE.Mesh(new THREE.CircleGeometry(160, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: "#bfeff0" }));
    raso.position.y = -0.4;
    this.cena.add(raso);
  }

  private criarTerreno() {
    const larg = Math.sqrt(3) * RAIO_HEX;
    const passoLat = 1.5 * RAIO_HEX;
    const r = rng(7);
    let linha = 0;
    const vizinhos = [[0, larg], [0, -larg], [passoLat, larg / 2], [passoLat, -larg / 2], [-passoLat, larg / 2], [-passoLat, -larg / 2]];
    for (let lat = LAT0; lat > -34; lat -= passoLat, linha++) {
      for (let lon = LON0 + (linha % 2 ? larg / 2 : 0); lon < -34; lon += larg) {
        if (!dentroDoBrasil(lat, lon)) continue;
        const praia = vizinhos.some(([a, b]) => !dentroDoBrasil(lat + a, lon + b));
        const [x, z] = projetar(lat, lon);
        const bioma = biomaDoPonto(lat, lon);
        // Com o dado real (relevo, cobertura do solo e estado), o hex usa ele; sem, o desenho aproximado de antes.
        const real = hexReal(lat, lon);
        const h = praia ? DEGRAU * 1.5 : real ? alturaReal(real.altitude) : Math.max(DEGRAU * 2, altura(lat, lon));
        const cor = praia ? AREIA.clone() : new THREE.Color(GRAMA[bioma]).offsetHSL((r() - 0.5) * 0.015, (r() - 0.5) * 0.06, (r() - 0.5) * 0.05);
        if (real && !praia) {
          cor.lerp(AGRO, Math.min(0.8, real.agro / 100));
          cor.lerp(URBANO, Math.min(0.7, (real.urbano / 100) * 1.5));
          cor.lerp(AGUA_DOCE, Math.min(0.6, (real.agua + real.alagado) / 100));
        }
        this.grade.set(linha * 4096 + Math.round((lon - LON0 - (linha % 2 ? larg / 2 : 0)) / larg), this.hexes.length);
        this.hexes.push({ lat, lon, x, z, h, uf: real?.uf ?? ufDoPonto(lat, lon), bioma, praia, cor, real, perda: praia ? null : perdaReal(lat, lon) });
        this.alturaPorChave.set(`${Math.round(lat / passoLat)}:${Math.round(lon / larg)}`, h);
      }
    }
    // Coluna de terra com a "tampa" de grama um pouco maior por cima, como um bloco de maquete.
    const geoTerra = P.montar([{ geo: new THREE.CylinderGeometry(RAIO_HEX * 0.94, RAIO_HEX * 0.94, 1, 6), cor: TERRA, pos: [0, 0.5, 0] }]);
    const geoGrama = new THREE.CylinderGeometry(RAIO_HEX * 1.0, RAIO_HEX * 0.98, 1, 6);
    geoGrama.translate(0, 0.5, 0);
    const terra = new THREE.InstancedMesh(geoTerra, P.material(), this.hexes.length);
    this.terra = terra;
    this.grama = new THREE.InstancedMesh(geoGrama, new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }), this.hexes.length);
    this.grama.receiveShadow = true;
    terra.receiveShadow = true;
    this.grama.castShadow = true;
    this.hexes.forEach((h, i) => {
      this.alturaHex(i, h.h);
      this.grama.setColorAt(i, h.cor);
    });
    this.cena.add(terra, this.grama);
  }

  /** Põe o hex i na altura h (a coluna de terra e a tampa de grama). */
  private alturaHex(i: number, hAlt: number, semTampa = false) {
    const h = this.hexes[i];
    this.tmp.compose(this.tmpV.set(h.x, -0.5, h.z), this.tmpQ.identity(), this.tmpS.set(1, hAlt + 0.5 - 0.06, 1));
    this.terra.setMatrixAt(i, this.tmp);
    // sem tampa: o relevo real da cidade cobre o hex, e a tampa some (fica com altura quase zero, escondida na terra)
    this.tmp.compose(this.tmpV.set(h.x, hAlt - 0.06, h.z), this.tmpQ.identity(), this.tmpS.set(semTampa ? 0.001 : 1, semTampa ? 0.0001 : 0.06, semTampa ? 0.001 : 1));
    this.grama.setMatrixAt(i, this.tmp);
  }

  /**
   * O hex mais próximo do ponto, entre os índices de `perto`. Pela grade: o hex mais próximo de um ponto está numa das
   * duas linhas vizinhas e, em cada uma, numa das duas colunas vizinhas. Se esse lugar da grade não tem hex (mar),
   * procura na lista, como antes (ou, com `estrito`, devolve -1: é mar, fora do mapa). Era sempre a lista: chamado para cada prédio e trecho de rua, pesava na montagem.
   */
  private hexMaisPerto(lat: number, lon: number, perto: number[], estrito = false): number {
    const larg = Math.sqrt(3) * RAIO_HEX, passoLat = 1.5 * RAIO_HEX;
    const lf = (LAT0 - lat) / passoLat;
    let melhorLat = 0, melhorLon = 0, chave = -1, menor = Infinity;
    for (const linha of [Math.floor(lf), Math.floor(lf) + 1]) {
      const desloc = linha % 2 ? larg / 2 : 0, cf = (lon - LON0 - desloc) / larg;
      for (const col of [Math.floor(cf), Math.floor(cf) + 1]) {
        const la = LAT0 - linha * passoLat, lo = LON0 + desloc + col * larg;
        const d = (la - lat) ** 2 + (lo - lon) ** 2;
        if (d < menor) { menor = d; melhorLat = la; melhorLon = lo; chave = linha * 4096 + col; }
      }
    }
    const i = this.grade.get(chave);
    if (i !== undefined && Math.abs(this.hexes[i].lat - melhorLat) < 1e-6 && Math.abs(this.hexes[i].lon - melhorLon) < 1e-6) return i;
    // estrito: o ponto cai num lugar da grade sem hex (o mar além da costa do mapa) e não é de hex nenhum
    if (estrito) return -1;
    let melhor = -1;
    menor = Infinity;
    for (const k of perto) {
      const d = (this.hexes[k].lat - lat) ** 2 + (this.hexes[k].lon - lon) ** 2;
      if (d < menor) { menor = d; melhor = k; }
    }
    return melhor;
  }

  /**
   * Os hexes que a cidade cobre, sem mexer neles: a altura do hex do centro (o chão da cidade) e quem está dentro (o
   * ponto cujo hex mais próximo é um desses). A cidade é montada com isso antes de entrar na tela.
   */
  private areaCidade(lat0: number, lon0: number, raio: number) {
    const margem = raio + 2 * RAIO_HEX;
    const perto = this.hexes.map((_, i) => i).filter((i) => Math.abs(this.hexes[i].lat - lat0) < margem && Math.abs(this.hexes[i].lon - lon0) < margem);
    const centro = this.hexMaisPerto(lat0, lon0, perto);
    if (centro < 0) return { chao: this.alturaEm(lat0, lon0), dentro: () => true, hexes: [] as number[], cor: () => null };
    // os hexes cujo centro cai dentro do quadrado da cidade, com meia margem de hex (e sempre o do centro)
    const lim = raio + RAIO_HEX * 0.5;
    const set = new Set(perto.filter((i) => !this.hexes[i].praia && Math.abs(this.hexes[i].lat - lat0) <= lim && Math.abs(this.hexes[i].lon - lon0) <= lim));
    set.add(centro);
    return { chao: this.hexes[centro].h, dentro: (lat: number, lon: number) => set.has(this.hexMaisPerto(lat, lon, perto, true)), hexes: [...set],
      // a cor de grama do hex sob o ponto, para o chão de relevo da cidade continuar o mapa em volta
      cor: (lat: number, lon: number) => { const i = this.hexMaisPerto(lat, lon, perto); return i < 0 ? null : this.hexes[i].cor; } };
  }

  /**
   * A cidade na tela ocupa os hexes que cobre: todos vão para a altura do hex do centro e ganham o tom de chão
   * urbano. Com `relevo`, a tampa desses hexes some e a cidade desenha por cima o relevo real contínuo, partindo dessa
   * altura. As árvores de maquete desses hexes saem junto.
   */
  private nivelarCidade(lat0: number, lon0: number, raio: number, relevo = false) {
    this.restaurarCidade(false);
    const area = this.areaCidade(lat0, lon0, raio);
    for (const i of area.hexes) this.alturaHex(i, area.chao, relevo);
    this.terra.instanceMatrix.needsUpdate = this.grama.instanceMatrix.needsUpdate = true;
    this.nivelados = area.hexes;
    this.niveladosSet = new Set(area.hexes);
    this.atualizarPlantas();
    return area;
  }

  /** Devolve os hexes da cidade que saiu da tela à altura e à cor de antes. */
  private restaurarCidade(plantas = true) {
    if (!this.nivelados.length) return;
    for (const i of this.nivelados) this.alturaHex(i, this.hexes[i].h);
    this.nivelados = [];
    this.niveladosSet = new Set();
    this.terra.instanceMatrix.needsUpdate = this.grama.instanceMatrix.needsUpdate = true;
    if (plantas) this.atualizarPlantas();
  }

  private criarPlantas() {
    const r = rng(11);
    const tipos = [P.arvoreRedonda(), P.araucaria(), P.cacto(), P.palmeira(), P.arbusto()];
    const [REDONDA, ARAUCARIA, CACTO, PALMEIRA, ARBUSTO] = [0, 1, 2, 3, 4];
    const escolher = (h: Hex): [number, number] | null => {
      if (h.praia) return r() < 0.35 ? [PALMEIRA, 0.32] : null;
      const sulDeSerra = h.lat < -23.5 && h.lon > -54.5 && h.lon < -48.5;
      switch (h.bioma) {
        case "amazonia": return [REDONDA, 0.34];
        case "mata_atlantica": return sulDeSerra && r() < 0.6 ? [ARAUCARIA, 0.36] : [REDONDA, 0.28];
        case "cerrado": return r() < 0.5 ? [REDONDA, 0.2] : [ARBUSTO, 0.5];
        case "caatinga": return r() < 0.55 ? [CACTO, 0.3] : [ARBUSTO, 0.4];
        case "pantanal": return r() < 0.5 ? [PALMEIRA, 0.26] : [REDONDA, 0.22];
        case "pampa": return r() < 0.3 ? [REDONDA, 0.2] : [ARBUSTO, 0.4];
      }
    };
    const porBioma: Record<Bioma, number> = { amazonia: 3, mata_atlantica: 2, cerrado: 1.2, caatinga: 1, pantanal: 1, pampa: 0.4 };
    this.hexes.forEach((h, i) => {
      // Com a cobertura real, a quantidade de árvores segue a fração de floresta (e um pouco a de arbustos).
      const n = h.praia ? 1 : h.real ? (h.real.floresta / 100) * 3.2 + (h.real.arbusto / 100) * 1.2 : porBioma[h.bioma];
      const qtd = Math.floor(n) + (r() < n % 1 ? 1 : 0);
      for (let k = 0; k < qtd; k++) {
        const t = escolher(h);
        if (!t) continue;
        const ang = r() * Math.PI * 2, dist = r() * RAIO_HEX * 0.62;
        const esc = t[1] * (0.75 + r() * 0.5);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(h.x + Math.cos(ang) * dist, h.h, h.z + Math.sin(ang) * dist),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), r() * Math.PI * 2),
          new THREE.Vector3(esc, esc, esc),
        );
        this.plantas.push({ malha: t[0], hex: i, limiar: r(), matriz: m });
      }
    });
    this.malhasPlantas = tipos.map((geo, tipo) => {
      const doTipo = this.plantas.filter((p) => p.malha === tipo);
      const malha = new THREE.InstancedMesh(geo, P.material(), Math.max(1, doTipo.length));
      malha.castShadow = true;
      malha.count = doTipo.length;
      doTipo.forEach((p, j) => {
        p.j = j;
        p.cor = new THREE.Color().setHSL(0.25 + (p.limiar - 0.5) * 0.12, 0.4, 0.86 + p.limiar * 0.14);
        malha.setColorAt(j, p.cor);
      });
      this.cena.add(malha);
      this.maquete(malha);
      return malha;
    });
    this.atualizarPlantas();
  }

  private atualizarPlantas() {
    const indices = this.malhasPlantas.map(() => 0);
    const perdidas = new Map<number, number>();
    for (const p of this.plantas) {
      const j = indices[p.malha]++;
      const malha = this.malhasPlantas[p.malha];
      // Só a vegetação nativa some com o desmatamento; palmeiras de praia ficam. Onde há o dado real, some a fração
      // da floresta do hex que a perda projetada leva; sem ele, vale a densidade geral do meio ambiente.
      const h = this.hexes[p.hex];
      const visivel = !this.niveladosSet.has(p.hex) && (p.malha === 3 || (h.real && h.perda
        ? p.limiar >= Math.min(1, (this.perdaFutura[p.hex] ?? 0) / Math.max(0.02, h.real.floresta / 100))
        : p.limiar < this.densidadeFloresta));
      malha.setMatrixAt(j, visivel ? p.matriz : this.tmp.makeScale(0, 0, 0));
      if (!visivel) perdidas.set(p.hex, (perdidas.get(p.hex) ?? 0) + 1);
    }
    this.malhasPlantas.forEach((m) => (m.instanceMatrix.needsUpdate = true));
    this.perdidas = perdidas;
    this.pintarGrama();
  }

  private perdidas = new Map<number, number>();

  /** Cor do chão: a do bioma, mais seca onde houve desmatamento, ou a da camada escolhida. */
  private pintarGrama() {
    this.hexes.forEach((h, i) => {
      const c = this.camadaHex ? this.camadaHex[i] : this.camada?.get(h.uf);
      // o hex da cidade de perto fica com o chão urbano (antes, cada dia simulado repintava ele de grama)
      if (this.niveladosSet.has(i)) this.grama.setColorAt(i, this.tmpC.copy(h.cor).lerp(CHAO_URBANO, 0.5));
      else if (c && !h.praia) this.grama.setColorAt(i, this.tmpC.copy(h.cor).lerp(c, 0.85));
      else {
        const k = Math.min(1, (this.perdidas.get(i) ?? 0) / 3);
        this.grama.setColorAt(i, this.tmpC.copy(h.cor).lerp(DESMATADO, h.praia ? 0 : k * 0.75));
      }
    });
    this.grama.instanceColor!.needsUpdate = true;
  }

  private criarFocos() {
    const r = rng(13);
    const alvos = this.hexes.filter((h) => !h.praia && (h.bioma === "amazonia" || h.bioma === "cerrado"));
    for (let i = 0; i < 140; i++) {
      const h = alvos[Math.floor(r() * alvos.length)];
      this.focosPos.push(new THREE.Vector3(h.x + (r() - 0.5) * 0.2, h.h, h.z + (r() - 0.5) * 0.2));
    }
    this.focos = new THREE.InstancedMesh(P.fogo(), P.material({ emissive: new THREE.Color("#ff6a00"), emissiveIntensity: 0.6 }), this.focosPos.length);
    this.cena.add(this.focos);
    this.maquete(this.focos);
  }

  private criarCidades() {
    const r = rng(17);
    for (const u of UFS) {
      const [cx, cz] = projetar(u.capitalPos[0], u.capitalPos[1]);
      const milhoes = u.populacao / 1e6;
      // Torres no centro, casinhas em volta.
      const nTorres = Math.round(1 + Math.sqrt(milhoes) * 2.2);
      for (let i = 0; i < nTorres; i++) {
        const a = i * 2.4, d = Math.sqrt(i) * 0.09;
        const [lat, lon] = [u.capitalPos[0] - Math.sin(a) * d, u.capitalPos[1] + Math.cos(a) * d];
        this.torresBase.push({ x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d, y: this.alturaEm(lat, lon), larg: 0.075 + r() * 0.03, alt: (0.18 + r() * 0.2) * (0.7 + Math.sqrt(milhoes) * 0.25), uf: u.uf });
      }
      const nCasas = Math.round(8 + Math.sqrt(milhoes) * 10);
      const raioCentro = 0.12 + Math.sqrt(nTorres) * 0.07;
      for (let i = 0; i < nCasas; i++) {
        const a = i * 2.39996 + r() * 0.3, d = raioCentro + Math.sqrt(i) * 0.07;
        const [lat, lon] = [u.capitalPos[0] - Math.sin(a) * d, u.capitalPos[1] + Math.cos(a) * d];
        if (!dentroDoBrasil(lat, lon)) continue;
        this.casas.push({ x: cx + Math.cos(a) * d, z: cz + Math.sin(a) * d, y: this.alturaEm(lat, lon), esc: 0.06 + r() * 0.02, rot: Math.round(r() * 4) * (Math.PI / 2) + (r() - 0.5) * 0.3, uf: u.uf });
      }
    }
    this.materialJanelas = P.material({ emissive: new THREE.Color("#ffd27a"), emissiveIntensity: 0 });
    this.paredes = new THREE.InstancedMesh(P.casaParedes(), this.materialJanelas, this.casas.length);
    this.telhados = new THREE.InstancedMesh(P.casaTelhado(), P.material(), this.casas.length);
    this.casas.forEach((_, i) => this.telhados.setColorAt(i, this.tmpC.set(TETOS[i % TETOS.length])));
    this.atualizarCasas();
    for (const m of [this.paredes, this.telhados]) { m.castShadow = true; m.receiveShadow = true; this.cena.add(m); }

    this.torres = new THREE.InstancedMesh(P.torre(), this.materialJanelas, this.torresBase.length);
    this.torres.castShadow = true;
    this.torres.receiveShadow = true;
    const cores = ["#ffffff", "#fdeccf", "#e3f1ff", "#ffe3e3", "#e6ffe9"];
    this.torresBase.forEach((_, i) => this.torres.setColorAt(i, this.tmpC.set(cores[i % cores.length])));
    this.atualizarTorres();
    this.cena.add(this.torres);
  }

  /** Casas de maquete; as da capital com prédios reais na tela somem para dar lugar a eles. */
  private atualizarCasas() {
    this.casas.forEach((c, i) => {
      const esc = c.uf === this.ufVista ? 0 : c.esc;
      this.tmp.compose(this.tmpV.set(c.x, c.y, c.z), this.tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), c.rot), this.tmpS.setScalar(esc));
      this.paredes.setMatrixAt(i, this.tmp);
      this.telhados.setMatrixAt(i, this.tmp);
    });
    this.paredes.instanceMatrix.needsUpdate = true;
    this.telhados.instanceMatrix.needsUpdate = true;
  }

  private atualizarTorres() {
    this.torresBase.forEach((p, i) => {
      const alt = p.uf === this.ufVista ? 0 : p.alt * Math.pow(this.fatorRenda, 2.2);
      this.tmp.compose(this.tmpV.set(p.x, p.y, p.z), this.tmpQ.identity(), this.tmpS.set(p.uf === this.ufVista ? 0 : p.larg, alt, p.larg));
      this.torres.setMatrixAt(i, this.tmp);
    });
    this.torres.instanceMatrix.needsUpdate = true;
  }

  private criarEstradas() {
    const mat = new THREE.MeshStandardMaterial({ color: "#a59c94", roughness: 0.95 });
    // Rodovias reais (Natural Earth); sem elas, ligações desenhadas entre as capitais.
    const tracados: [number, number][][] = RODOVIAS.length ? RODOVIAS.filter((l) => l.length >= 2) : ESTRADAS.map(([a, b]) => {
      const ua = POR_UF.get(a)!, ub = POR_UF.get(b)!;
      const sinal = ruido(ua.capitalPos[1], ub.capitalPos[0]) > 0 ? 1 : -1;
      const dLat = ub.capitalPos[0] - ua.capitalPos[0], dLon = ub.capitalPos[1] - ua.capitalPos[1];
      const len = Math.hypot(dLat, dLon) || 1;
      return Array.from({ length: 31 }, (_, i) => {
        const t = i / 30, curva = Math.sin(t * Math.PI) * 0.08 * len * sinal;
        return [ua.capitalPos[0] + dLat * t + (-dLon / len) * curva, ua.capitalPos[1] + dLon * t + (dLat / len) * curva] as [number, number];
      });
    });
    // Tudo numa malha só: centenas de traçados viram uma chamada de desenho.
    const geos: THREE.BufferGeometry[] = [];
    for (const linha of tracados) {
      const pontos = this.pontosSobreTerreno(linha, 0.014);
      if (pontos.length < 2) continue;
      const curva = new THREE.CatmullRomCurve3(pontos);
      if (curva.getLength() > 1.2) this.estradas.push(curva); // os carros só andam nas mais longas
      geos.push(new THREE.TubeGeometry(curva, Math.max(4, pontos.length * 2), 0.022, 3, false));
    }
    if (!geos.length) return;
    const fita = new THREE.Mesh(mergeGeometries(geos), mat);
    fita.receiveShadow = true;
    this.cena.add(fita);
    this.maquete(fita);
  }

  /** Pontos de um traçado [lat, lon] pousados no terreno, com pontos extras para acompanhar os degraus. */
  private pontosSobreTerreno(linha: [number, number][], acima: number): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < linha.length; i++) {
      const [lat, lon] = linha[i];
      const prox = linha[i + 1];
      const passos = prox ? Math.max(1, Math.ceil(Math.hypot(prox[0] - lat, prox[1] - lon) / (RAIO_HEX * 0.5))) : 1;
      for (let k = 0; k < passos; k++) {
        const t = k / passos;
        const la = prox ? lat + (prox[0] - lat) * t : lat, lo = prox ? lon + (prox[1] - lon) * t : lon;
        if (!dentroDoBrasil(la, lo)) continue;
        const [x, z] = projetar(la, lo);
        pts.push(new THREE.Vector3(x, this.alturaEm(la, lo) + acima, z));
      }
    }
    return pts;
  }

  /** Rios principais (Natural Earth): fitas azuis rasas sobre o terreno. */
  private criarRios() {
    if (!RIOS.length) return;
    const mat = new THREE.MeshStandardMaterial({ color: "#5fb8e8", roughness: 0.35, metalness: 0.05 });
    const geos: THREE.BufferGeometry[] = [];
    for (const linha of RIOS) {
      const pontos = this.pontosSobreTerreno(linha, 0.01);
      if (pontos.length < 2) continue;
      geos.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pontos), Math.max(4, pontos.length * 2), 0.034, 4, false));
    }
    if (!geos.length) return;
    const fita = new THREE.Mesh(mergeGeometries(geos), mat);
    fita.receiveShadow = true;
    this.cena.add(fita);
    this.maquete(fita);
  }

  private criarVeiculos() {
    const r = rng(19);
    const comp = this.estradas.map((c) => c.getLength());
    const total = comp.reduce((s, x) => s + x, 0);
    const max = 520;
    for (let i = 0; i < max; i++) {
      let alvo = r() * total, e = 0;
      while (alvo > comp[e]) { alvo -= comp[e]; e++; }
      this.veiculos.push({ estrada: e, t: r(), vel: (0.5 + r() * 0.7) / comp[e] * (r() < 0.5 ? 1 : -1), limiar: r(), caminhao: r() < 0.22 ? 1 : 0 });
    }
    this.malhasVeiculos = [P.carro(), P.caminhao()].map((geo, tipo) => {
      const n = this.veiculos.filter((v) => v.caminhao === tipo).length;
      const m = new THREE.InstancedMesh(geo, P.material({ flatShading: false, roughness: 0.5 }), n);
      m.castShadow = true;
      let j = 0;
      this.veiculos.forEach((v, i) => { if (v.caminhao === tipo) m.setColorAt(j++, this.tmpC.set(CARROS[i % CARROS.length])); });
      this.cena.add(m);
      this.gente.push(m);
      return m;
    });
  }

  private criarPessoas() {
    const r = rng(23);
    const max = 1800;
    const totalPop = UFS.reduce((s, u) => s + u.populacao, 0);
    for (const u of UFS) {
      const n = Math.max(14, Math.round((u.populacao / totalPop) * max));
      for (let i = 0; i < n; i++)
        this.pessoas.push({ cidade: u, raio: 0.15 + Math.sqrt(r()) * 0.6, angulo: r() * Math.PI * 2, vel: (r() - 0.5) * 0.3, fase: r() * 10, parada: r(), humorRuido: r() });
    }
    this.corpos = new THREE.InstancedMesh(P.corpo(), P.material({ flatShading: false, roughness: 0.6 }), this.pessoas.length);
    this.cabecas = new THREE.InstancedMesh(P.cabeca(), P.material({ flatShading: false, roughness: 0.6 }), this.pessoas.length);
    this.pessoas.forEach((_, i) => this.cabecas.setColorAt(i, this.tmpC.set(PELES[i % PELES.length])));
    this.corpos.castShadow = true;
    this.cena.add(this.corpos, this.cabecas);
    this.gente.push(this.corpos, this.cabecas);
  }

  private criarSirenes() {
    const r = rng(29);
    for (const u of UFS) {
      const [cx, cz] = projetar(u.capitalPos[0], u.capitalPos[1]);
      const n = Math.round(2 + Math.sqrt(u.populacao / 1e6) * 2);
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = 0.2 + r() * 0.45;
        const y = this.alturaEm(u.capitalPos[0] - Math.sin(a) * d, u.capitalPos[1] + Math.cos(a) * d);
        this.sirenesPos.push({ pos: new THREE.Vector3(cx + Math.cos(a) * d, y + 0.06, cz + Math.sin(a) * d), limiar: r(), fase: r() * 6 });
      }
    }
    this.sirenes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.03, 8, 6), new THREE.MeshBasicMaterial(), this.sirenesPos.length);
    this.cena.add(this.sirenes);
    this.gente.push(this.sirenes);
  }

  private criarNuvens() {
    const r = rng(31);
    const mat = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 1, flatShading: true, transparent: true, opacity: 0.85 });
    for (let i = 0; i < 9; i++) {
      const m = new THREE.Mesh(P.nuvem(r), mat);
      m.position.set((r() - 0.5) * 60, 9 + r() * 3, (r() - 0.5) * 44);
      m.scale.setScalar(0.45 + r() * 0.4);
      m.castShadow = true;
      this.cena.add(m);
      this.nuvens.push({ malha: m, vel: 0.15 + r() * 0.2 });
    }
  }

  private criarBarcos() {
    const r = rng(37);
    const costeiras = UFS.filter((u) => u.capitalPos[1] > -50 || u.uf === "PA" || u.uf === "AP");
    const malha = new THREE.InstancedMesh(P.barco(), P.material({ flatShading: false }), costeiras.length * 2);
    malha.castShadow = true;
    let i = 0;
    for (const u of costeiras) {
      for (let k = 0; k < 2; k++) {
        // Um pouco para o mar (leste, ou norte no Pará e Amapá).
        const [lat, lon] = u.uf === "PA" || u.uf === "AP" ? [u.capitalPos[0] + 1.6, u.capitalPos[1] + 0.5] : [u.capitalPos[0] - 0.5, u.capitalPos[1] + 1.4 + k * 0.6];
        if (dentroDoBrasil(lat, lon)) continue;
        const [cx, cz] = projetar(lat, lon);
        this.barcos.push({ malha, i, cx, cz, r: 0.4 + r() * 0.5, ang: r() * Math.PI * 2, vel: 0.08 + r() * 0.1 });
        malha.setColorAt(i, this.tmpC.set(CARROS[i % CARROS.length]));
        i++;
      }
    }
    malha.count = i;
    this.cena.add(malha);
  }

  /** Gotas para as capitais onde está chovendo agora (o tempo real vem de ui/clima.ts). */
  private criarChuva() {
    const r = rng(41);
    for (const u of UFS) {
      const [cx, cz] = projetar(u.capitalPos[0], u.capitalPos[1]);
      const y0 = this.alturaEm(u.capitalPos[0], u.capitalPos[1]);
      for (let k = 0; k < 36; k++) {
        const ang = r() * Math.PI * 2, d = Math.sqrt(r()) * 0.75;
        this.chuvaPos.push({ cx, cz, y0, dx: Math.cos(ang) * d, dz: Math.sin(ang) * d, fase: r(), vel: 0.9 + r() * 0.4, uf: u.uf });
      }
    }
    const geo = new THREE.CylinderGeometry(0.006, 0.006, 0.12, 4);
    this.gotas = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: "#5d8fd6", transparent: true, opacity: 0.75 }), this.chuvaPos.length);
    this.gotas.frustumCulled = false;
    this.cena.add(this.gotas);
  }

  /** Liga a chuva e a nuvem escura nas capitais com chuva agora (mm na última hora). */
  definirClima(chuva: Map<string, number>) {
    this.chovendo = new Set([...chuva].filter(([, mm]) => mm >= 0.1).map(([uf]) => uf));
    for (const [uf, m] of this.nuvensChuva) if (!this.chovendo.has(uf)) { this.cena.remove(m); this.nuvensChuva.delete(uf); }
    for (const uf of this.chovendo) {
      if (this.nuvensChuva.has(uf)) continue;
      const u = POR_UF.get(uf as Uf);
      if (!u) continue;
      const [x, z] = projetar(u.capitalPos[0], u.capitalPos[1]);
      const m = new THREE.Mesh(this.geoNuvem, this.matNuvemChuva);
      m.position.set(x, this.alturaEm(u.capitalPos[0], u.capitalPos[1]) + 1.9, z);
      m.scale.setScalar(0.32);
      m.castShadow = true;
      this.cena.add(m);
      this.nuvensChuva.set(uf, m);
    }
  }

  /** Pinta o chão de cada UF (camadas de violência, pobreza, renda, temperatura). null volta ao normal. */
  definirCamada(cores: Map<string, THREE.Color> | null) {
    this.camada = cores;
    this.camadaHex = null;
    this.escalaDesmatamento = null;
    this.pintarCamada();
  }

  /** Pinta cada hex pela área que perdeu árvores: medida (2001 até o último ano do dado) mais a projetada até o dia
   *  simulado. A escala vai de 0 a `max` (fração da área). null volta ao normal. */
  definirCamadaDesmatamento(escala: { de: THREE.Color; ate: THREE.Color; max: number } | null) {
    this.camada = null;
    this.escalaDesmatamento = escala;
    this.camadaHex = escala ? this.hexes.map((h, i) => {
      if (!h.perda) return null;
      const f = (h.perda.acumulada + (this.perdaFutura[i] ?? 0)) / escala.max;
      return escala.de.clone().lerp(escala.ate, Math.min(1, Math.sqrt(f)));
    }) : null;
    this.pintarCamada();
  }

  private pintarCamada() {
    this.pintarGrama();
    // As árvores cobrem quase todo o chão: elas também pegam a cor da camada, senão o mapa não muda.
    for (const p of this.plantas) {
      const c = this.camadaHex ? this.camadaHex[p.hex] : this.camada?.get(this.hexes[p.hex].uf);
      this.malhasPlantas[p.malha].setColorAt(p.j!, c ? this.tmpC.copy(c).multiplyScalar(1.15) : p.cor!);
    }
    for (const m of this.malhasPlantas) if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }

  get temCamada() { return this.camada !== null || this.camadaHex !== null; }

  /** Ponto no alto da capital da UF, onde os balões se prendem. */
  posicaoUf(uf: string, alto = 0.45): THREE.Vector3 | null {
    const u = POR_UF.get(uf as Uf);
    if (!u) return null;
    const [x, z] = projetar(u.capitalPos[0], u.capitalPos[1]);
    return new THREE.Vector3(x, this.alturaEm(u.capitalPos[0], u.capitalPos[1]) + alto, z);
  }

  /** Coordenadas na tela (px, relativas ao container) de um ponto da cena; visivel=false se atrás da câmera. */
  paraTela(p: THREE.Vector3): { x: number; y: number; visivel: boolean } {
    const v = this.tmpV.copy(p).project(this.camera);
    const { clientWidth: w, clientHeight: h } = this.container;
    return { x: (v.x + 1) / 2 * w, y: (1 - v.y) / 2 * h, visivel: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }

  // ---------------------------------------------------------------- estado

  /** Traduz os indicadores em coisas visíveis. As escalas são de visualização; o que vale é a direção. */
  definirEstado(estado: EstadoDia, inicial: Record<string, number>, inicio?: Date) {
    const ind = estado.indicadores;
    this.fatorRenda = inicial["renda_media"] ? (ind["renda_media"] ?? inicial["renda_media"]) / inicial["renda_media"] : 1;
    const amb = ind["meio_ambiente"] ?? 50;
    this.densidadeFloresta = THREE.MathUtils.clamp(0.1 + (amb / 50) * 0.8, 0.05, 1);
    // Depois do último ano medido, cada hex segue perdendo no seu ritmo recente (média 2020-2024), acelerado ou
    // freado pelo meio ambiente simulado: com o índice igual ao do início o ritmo é o real; a 100 a perda para.
    const amb0 = inicial["meio_ambiente"] ?? 50;
    const fator = THREE.MathUtils.clamp((100 - amb) / Math.max(1, 100 - amb0), 0, 3);
    // Do fim do dado até o início da simulação o ritmo é o real; dali em diante, o do cenário.
    const ANO = 365.25 * 864e5, fimDado = Date.UTC(ANOS_PERDA[ANOS_PERDA.length - 1] + 1, 0, 1);
    const t0 = Math.max(fimDado, inicio?.getTime() ?? fimDado), t = estado.data.getTime();
    const anos = Math.max(0, Math.min(t, t0) - fimDado) / ANO + Math.max(0, t - t0) / ANO * fator;
    // O ritmo do satélite (2020-2024) é corrigido pela queda medida pelo PRODES desde então (Amazônia e Cerrado).
    this.perdaFutura = this.hexes.map((h) => (h.perda ? h.perda.recente * TENDENCIA_ATUAL[h.bioma] * anos : 0));
    if (this.escalaDesmatamento) this.definirCamadaDesmatamento(this.escalaDesmatamento);
    this.queimadas = THREE.MathUtils.clamp(((inicial["meio_ambiente"] ?? 50) - amb) / 10, 0, 1) * 0.8 + 0.06;
    const desemprego = ind["desemprego"] ?? 6.5;
    this.fracaoParada = THREE.MathUtils.clamp(desemprego / 30, 0, 0.9);
    this.atividade = THREE.MathUtils.clamp(this.fatorRenda * (1 - (desemprego - (inicial["desemprego"] ?? 6.5)) / 15), 0.2, 1.6);
    this.inseguranca = THREE.MathUtils.clamp(1 - (ind["seguranca"] ?? 50) / 100, 0, 1);
    this.luzServicos = THREE.MathUtils.clamp((ind["servicos_publicos"] ?? 50) / 50, 0.3, 1.6);
    this.humorRegiao = {};
    for (const [k, v] of Object.entries(estado.bemEstar)) if (k.startsWith("regiao:")) this.humorRegiao[k.slice(7)] = v;
    this.atualizarPlantas();
    this.atualizarTorres();
    // a mancha urbana da cidade na tela cresce com a população estimada pelo IBGE para o dia simulado
    this.predios.definirData(estado.data);
  }

  /** Marcadores dos eventos recentes, como nos mapas de acompanhamento. */
  definirEventos(eventos: Evento[], agora: number) {
    const chave = (e: Evento) => e.id + e.data;
    const ids = new Set(eventos.map(chave));
    for (const p of this.pinos.filter((p) => !ids.has(chave(p.evento)))) this.grupoPinos.remove(p.marcador, p.anel);
    this.pinos = this.pinos.filter((p) => ids.has(chave(p.evento)));
    for (const e of eventos) {
      if (this.pinos.some((p) => chave(p.evento) === chave(e))) continue;
      const locais = (e.locais.length ? e.locais : ["DF"]) as Uf[];
      for (const uf of locais) {
        const u = POR_UF.get(uf);
        if (!u) continue;
        const [lat, lon] = [u.capitalPos[0] + 0.8, u.capitalPos[1] - 0.5];
        const [x, z] = projetar(lat, lon);
        const y = this.alturaEm(lat, lon);
        const cor = COR_TIPO_EVENTO[e.tipo] ?? COR_TIPO_EVENTO.lei;
        const marcador = new THREE.Mesh(this.geoMarcador, P.material({ color: cor, flatShading: false, roughness: 0.4, emissive: cor, emissiveIntensity: 0.25 }));
        marcador.scale.setScalar(0.35);
        marcador.castShadow = true;
        marcador.position.set(x, y, z);
        const anel = new THREE.Mesh(
          new THREE.RingGeometry(0.16, 0.22, 32).rotateX(-Math.PI / 2),
          new THREE.MeshBasicMaterial({ color: cor, transparent: true, depthWrite: false }),
        );
        anel.position.set(x, y + 0.01, z);
        this.grupoPinos.add(marcador, anel);
        this.pinos.push({ evento: e, x, y, z, marcador, anel, nascimento: agora });
      }
    }
  }

  private alvoCamera: THREE.Vector3 | null = null;

  /** Leva a câmera até a UF. Com aproximar, chega perto o bastante para ver as pessoas. */
  focar(uf: string | null, aproximar = false) {
    const u = uf ? POR_UF.get(uf as Uf) : null;
    const [x, z] = u ? projetar(u.capitalPos[0], u.capitalPos[1]) : [0, 0];
    this.alvoCamera = new THREE.Vector3(x, 0, z);
    this.controles.autoRotate = false;
    if (aproximar) {
      this.controles.target.set(x, 0.2, z);
      this.camera.position.set(x + 2.5, 4.2, z + 5.5);
      this.alvoCamera = null;
    }
  }

  /** Nível de detalhe pela distância: perto de uma capital, os prédios reais entram e as peças de maquete saem. */
  private detalhePorZoom() {
    const alvo = this.controles.target;
    const dist = this.camera.position.distanceTo(alvo);
    this.predios.atualizar(dist, alvo.x, alvo.z);
    // a UF cuja maquete dá lugar aos prédios é a da cidade já montada: enquanto a nova baixa, a maquete fica
    const uf = this.predios.ufPronta;
    // Perto de uma capital dá para descer até a rua; longe delas, o zoom para na maquete.
    this.controles.minDistance = this.predios.ufAtiva ? 0.006 : 4;
    if (uf !== this.ufVista) {
      this.ufVista = uf;
      this.atualizarCasas();
      this.atualizarTorres();
    }
  }

  /**
   * A câmera e a maquete acompanham o zoom a cada quadro, depois dos controles e antes de desenhar. Antes isso rodava a
   * cada 4 quadros e antes dos controles: a câmera era empurrada para cima do chão, descia de novo com a inércia do
   * zoom e tremia; o plano de corte próximo ficava 4 quadros atrasado.
   */
  private seguirZoom(dt: number) {
    const alvo = this.controles.target, cam = this.camera.position;
    const dist = cam.distanceTo(alvo);
    const near = THREE.MathUtils.clamp(dist * 0.02, 0.0001, 1);
    if (Math.abs(near - this.camera.near) / this.camera.near > 0.1) { this.camera.near = near; this.camera.updateProjectionMatrix(); }
    const lugar = this.predios.lugarAtivo;
    if (lugar && this.predios.ufPronta) {
      // O alvo desce até o chão da cidade na tela (o do morro sob ele, com o relevo real), aos poucos e levando a
      // câmera junto, para o ângulo não mudar no caminho.
      const dy = (this.predios.chaoEm(alvo.x, alvo.z) - alvo.y) * (1 - Math.exp(-dt * 9));
      alvo.y += dy; cam.y += dy;
      // bem de perto, a câmera nunca desce abaixo do chão (entrava no degrau do hexágono ou dentro do morro)
      const chao = Math.max(this.predios.chaoEm(alvo.x, alvo.z), this.predios.chaoEm(cam.x, cam.z));
      const minimo = chao + Math.max(0.0015, dist * 0.15);
      if (cam.y < minimo) cam.y = minimo;
    }
    // Árvores, rios e rodovias de maquete encolhem e somem aos poucos perto da cidade: perto deles, os prédios reais
    // parecem minúsculos. Gente, carros e marcadores (pequenos) saem no meio do caminho.
    const alvoTamanho = lugar ? THREE.MathUtils.smoothstep(dist, 5, 14) : 1;
    const t = this.tamanhoMaquete;
    // pelo tempo, não por quadro: some em uns 0,3 s também em máquina lenta
    t.value += (alvoTamanho - t.value) * (1 - Math.exp(-dt * 12));
    if (Math.abs(t.value - alvoTamanho) < 0.002) t.value = alvoTamanho;
    for (const o of this.miudezas) {
      o.visible = t.value > 0.01;
      if (o instanceof THREE.InstancedMesh || !(o instanceof THREE.Mesh)) continue;
      (o.material as THREE.MeshStandardMaterial).opacity = t.value;
    }
    for (const o of this.gente) o.visible = t.value > 0.5;
  }

  /** Nome do nível de detalhe e da cidade, para a legenda. */
  get detalhe() { return { nivel: this.predios.nivel, uf: this.predios.ufAtiva, fonte: this.predios.fonte }; }

  // ---------------------------------------------------------------- animação

  quadro(t: number) {
    if (this.perdido) return;
    const dt = 0.016;
    this.quadroN++;
    if (this.quadroN % 4 === 0) this.detalhePorZoom();
    // de perto, carros e pessoas reais andam pelas ruas da cidade (dt real, com teto para não pular quando a aba volta)
    this.dtZoom = Math.min(0.1, Math.max(0, t - this.tAnterior));
    this.predios.quadro(this.dtZoom);
    this.tAnterior = t;

    // Dia e noite em 90 s, começando de manhã. A noite é lilás, não preta.
    const fase = (t / 90 + 0.06) % 1;
    const ang = fase * Math.PI * 2;
    const altSol = Math.sin(ang);
    const noite = THREE.MathUtils.clamp(-altSol * 2 + 0.2, 0, 0.85);
    const aurora = altSol > -0.2 && altSol < 0.3 ? 1 - Math.abs(altSol - 0.05) / 0.25 : 0;
    this.sol.position.set(Math.cos(ang) * 60, Math.max(6, altSol * 60), 30);
    this.sol.intensity = THREE.MathUtils.lerp(2.3, 0.25, noite);
    this.sol.color.set("#fff1d6").lerp(new THREE.Color("#ffb38a"), aurora * 0.5);
    this.ceu.intensity = THREE.MathUtils.lerp(1.15, 0.55, noite);
    (this.oceano.material as THREE.MeshStandardMaterial).color.copy(MAR_DIA).lerp(MAR_NOITE, noite);
    this.materialJanelas.emissiveIntensity = noite * 0.7 * this.luzServicos;
    if (this.quadroN % 6 === 0) {
      const mix = (a: string, b: string, k: number) => "#" + new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString();
      const topo = mix(mix(CEU_DIA[0], CEU_NOITE[0], noite), CEU_AURORA[0], aurora * 0.4);
      const base = mix(mix(CEU_DIA[1], CEU_NOITE[1], noite), CEU_AURORA[1], aurora * 0.4);
      document.documentElement.style.setProperty("--ceu-topo", topo);
      document.documentElement.style.setProperty("--ceu-base", base);
    }

    // Pessoas: passeiam em volta da capital; quem está parado representa o desemprego.
    this.pessoas.forEach((p, i) => {
      const parada = p.parada < this.fracaoParada;
      if (!parada) p.angulo += p.vel * dt * (0.5 + this.atividade);
      const [cx, cz] = projetar(p.cidade.capitalPos[0], p.cidade.capitalPos[1]);
      const lat = p.cidade.capitalPos[0] - Math.sin(p.angulo) * p.raio, lon = p.cidade.capitalPos[1] + Math.cos(p.angulo) * p.raio;
      const y = this.alturaEm(lat, lon);
      const pulo = parada ? 0 : Math.abs(Math.sin(t * 9 + p.fase)) * 0.012;
      this.tmp.compose(this.tmpV.set(cx + Math.cos(p.angulo) * p.raio, y + pulo, cz + Math.sin(p.angulo) * p.raio),
        this.tmpQ.identity(), this.tmpS.setScalar(0.028));
      this.corpos.setMatrixAt(i, this.tmp);
      this.cabecas.setMatrixAt(i, this.tmp);
      const humor = this.humorRegiao[p.cidade.regiao] ?? 0;
      const k = THREE.MathUtils.clamp(humor / 0.03 + (p.humorRuido - 0.5) * 0.3, -1, 1);
      this.corpos.setColorAt(i, this.tmpC.copy(NEUTRO).lerp(k >= 0 ? FELIZ : TRISTE, Math.abs(k)));
    });
    this.corpos.instanceMatrix.needsUpdate = true;
    this.cabecas.instanceMatrix.needsUpdate = true;
    this.corpos.instanceColor!.needsUpdate = true;

    // Veículos: quantos rodam depende da atividade econômica.
    const ativos = 0.5 * this.atividade;
    const idx = [0, 0];
    for (const v of this.veiculos) {
      const malha = this.malhasVeiculos[v.caminhao];
      const j = idx[v.caminhao]++;
      if (v.limiar > ativos) { malha.setMatrixAt(j, this.tmp.makeScale(0, 0, 0)); continue; }
      v.t = (v.t + v.vel * dt + 1) % 1;
      const curva = this.estradas[v.estrada];
      curva.getPointAt(v.t, this.tmpV);
      const tan = curva.getTangentAt(v.t);
      const lado = v.vel > 0 ? 1 : -1;
      this.tmpV.x += -tan.z * 0.025 * lado;
      this.tmpV.z += tan.x * 0.025 * lado;
      this.tmpQ.setFromUnitVectors(EIXO_X, tan.multiplyScalar(lado).setY(0).normalize());
      this.tmp.compose(this.tmpV, this.tmpQ, this.tmpS.setScalar(v.caminhao ? 0.075 : 0.06));
      malha.setMatrixAt(j, this.tmp);
    }
    this.malhasVeiculos.forEach((m) => (m.instanceMatrix.needsUpdate = true));

    // Queimadas tremulam; aparecem mais quando o meio ambiente piora.
    this.focosPos.forEach((p, i) => {
      const on = i / this.focosPos.length < this.queimadas;
      const s = on ? 0.08 + Math.abs(Math.sin(t * 7 + i * 1.3)) * 0.05 : 0;
      this.tmp.compose(p, this.tmpQ.identity(), this.tmpS.set(s, s * (1 + Math.sin(t * 11 + i) * 0.2), s));
      this.focos.setMatrixAt(i, this.tmp);
    });
    this.focos.instanceMatrix.needsUpdate = true;

    // Sirenes: mais viaturas piscando quando a segurança cai.
    this.sirenesPos.forEach((s, i) => {
      const on = s.limiar < this.inseguranca * 0.8;
      this.tmp.compose(s.pos, this.tmpQ.identity(), this.tmpS.setScalar(on ? 1 : 0));
      this.sirenes.setMatrixAt(i, this.tmp);
      this.sirenes.setColorAt(i, Math.sin(t * 10 + s.fase) > 0 ? AZUL : VERMELHO);
    });
    this.sirenes.instanceMatrix.needsUpdate = true;
    this.sirenes.instanceColor!.needsUpdate = true;

    // Nuvens atravessam o mapa devagar; barcos fazem círculos no mar.
    for (const n of this.nuvens) {
      n.malha.position.x += n.vel * dt;
      if (n.malha.position.x > 34) n.malha.position.x = -34;
    }
    for (const b of this.barcos) {
      b.ang += b.vel * dt;
      const x = b.cx + Math.cos(b.ang) * b.r, z = b.cz + Math.sin(b.ang) * b.r;
      this.tmpQ.setFromAxisAngle(new THREE.Vector3(0, 1, 0), -b.ang - Math.PI / 2);
      this.tmp.compose(this.tmpV.set(x, NIVEL_MAR + Math.sin(t * 2 + b.i) * 0.01, z), this.tmpQ, this.tmpS.setScalar(0.12));
      b.malha.setMatrixAt(b.i, this.tmp);
    }
    if (this.barcos.length) this.barcos[0].malha.instanceMatrix.needsUpdate = true;

    // Chuva de verdade nas capitais (Open-Meteo): gotas caem da nuvem escura até o chão.
    if (this.quadroN % 2 === 0) {
      this.chuvaPos.forEach((g, i) => {
        if (!this.chovendo.has(g.uf)) { this.gotas.setMatrixAt(i, this.tmp.makeScale(0, 0, 0)); return; }
        const k = (t * g.vel + g.fase) % 1;
        this.tmp.compose(this.tmpV.set(g.cx + g.dx, g.y0 + 1.75 * (1 - k), g.cz + g.dz), this.tmpQ.identity(), this.tmpS.setScalar(1));
        this.gotas.setMatrixAt(i, this.tmp);
      });
      this.gotas.instanceMatrix.needsUpdate = true;
    }
    for (const m of this.nuvensChuva.values()) m.rotation.y = t * 0.05;

    // Marcadores de eventos: flutuam e soltam um anel.
    for (const p of this.pinos) {
      p.marcador.position.y = p.y + 0.05 + Math.sin(t * 2.5 + p.x) * 0.04;
      p.marcador.rotation.y = t * 0.8;
      const k = ((t - p.nascimento) % 2) / 2;
      p.anel.scale.setScalar(1 + k * 2.5);
      (p.anel.material as THREE.MeshBasicMaterial).opacity = 0.8 * (1 - k);
    }

    if (this.alvoCamera) {
      this.controles.target.lerp(this.alvoCamera, 0.05);
      if (this.controles.target.distanceTo(this.alvoCamera) < 0.05) this.alvoCamera = null;
    }
    this.controles.update();
    this.seguirZoom(this.dtZoom);
    this.renderer.render(this.cena, this.camera);
  }
}
