import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import {
  UFS, POR_UF, ESTRADAS, projetar, dentroDoBrasil, ufDoPonto, biomaDoPonto, type Bioma, type Uf, type InfoUf,
} from "../dados/geografia";
import { rng, ruido } from "./aleatorio";
import type { EstadoDia, Evento } from "../tipos";

const RAIO_HEX = 0.3;

const COR_BIOMA: Record<Bioma, THREE.Color> = {
  amazonia: new THREE.Color("#3f8f4a"),
  cerrado: new THREE.Color("#b8b162"),
  caatinga: new THREE.Color("#d3b27a"),
  mata_atlantica: new THREE.Color("#5fa65a"),
  pantanal: new THREE.Color("#7fb39a"),
  pampa: new THREE.Color("#9cc46a"),
};
const COR_DESMATADO = new THREE.Color("#b08a5a");
const FELIZ = new THREE.Color("#3ad27a"), TRISTE = new THREE.Color("#ff5a4e"), NEUTRO = new THREE.Color("#f4d35e");
const AZUL = new THREE.Color("#3b82ff"), VERMELHO = new THREE.Color("#ff2d2d");
const CEU_DIA = new THREE.Color("#9fd3ff"), CEU_NOITE = new THREE.Color("#0b1330"), CEU_AURORA = new THREE.Color("#ffb38a");
const MAR_DIA = new THREE.Color("#2c7fb8"), MAR_NOITE = new THREE.Color("#0b2545");
const EIXO_X = new THREE.Vector3(1, 0, 0);
const COR_TIPO_EVENTO: Record<string, THREE.Color> = {
  lei: new THREE.Color("#4ea1ff"),
  ato: new THREE.Color("#b07cff"),
  choque: new THREE.Color("#ff8a3d"),
};

interface Hex { lat: number; lon: number; x: number; z: number; h: number; uf: Uf; bioma: Bioma; cor: THREE.Color }
interface Arvore { hex: number; limiar: number; matriz: THREE.Matrix4 }
interface Pessoa { cidade: InfoUf; raio: number; angulo: number; vel: number; fase: number; parada: number; corBase: number }
interface Veiculo { estrada: number; t: number; vel: number; limiar: number; caminhao: boolean }
interface Pino { evento: Evento; x: number; z: number; feixe: THREE.Mesh; anel: THREE.Mesh; nascimento: number }

/** Altura do terreno num ponto (lat, lon): planalto central mais alto, litoral e Amazônia mais baixos. */
function altura(lat: number, lon: number): number {
  const planalto = Math.exp(-(((lat + 16) / 9) ** 2 + ((lon + 47) / 10) ** 2)) * 0.35;
  const serra = lat < -18 && lon > -50 ? Math.exp(-(((lon + 44.5 - (lat + 22) * 0.4) / 1.6) ** 2)) * 0.3 : 0;
  return 0.12 + planalto + serra + ruido(lon * 0.6, lat * 0.6) * 0.04;
}

export class Mundo {
  readonly renderer: THREE.WebGLRenderer;
  readonly cena = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  readonly controles: OrbitControls;

  private sol = new THREE.DirectionalLight("#fff2d6", 2.2);
  private ceu = new THREE.HemisphereLight("#cfe8ff", "#4a5a3a", 0.9);
  private oceano!: THREE.Mesh;
  private hexes: Hex[] = [];
  private malhaHex!: THREE.InstancedMesh;
  private arvores: Arvore[] = [];
  private malhaArvores!: THREE.InstancedMesh;
  private focos!: THREE.InstancedMesh;
  private focosPos: THREE.Vector3[] = [];
  private predios!: THREE.InstancedMesh;
  private prediosBase: { cidade: Uf; x: number; z: number; y0: number; larg: number; alt: number }[] = [];
  private materialPredio!: THREE.MeshStandardMaterial;
  private estradas: THREE.CatmullRomCurve3[] = [];
  private veiculos: Veiculo[] = [];
  private malhaVeiculos!: THREE.InstancedMesh;
  private pessoas: Pessoa[] = [];
  private malhaPessoas!: THREE.InstancedMesh;
  private sirenes!: THREE.InstancedMesh;
  private sirenesPos: { pos: THREE.Vector3; limiar: number; fase: number }[] = [];
  private pinos: Pino[] = [];
  private grupoPinos = new THREE.Group();

  // Parâmetros vindos do estado da sociedade (0..1 ou fatores em torno de 1).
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
  private corCeu = new THREE.Color();

  constructor(private container: HTMLElement) {
    this.renderer = new THREE.WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    container.appendChild(this.renderer.domElement);

    this.camera = new THREE.PerspectiveCamera(38, 1, 0.1, 400);
    this.camera.position.set(3, 40, 42);
    this.controles = new OrbitControls(this.camera, this.renderer.domElement);
    this.controles.target.set(-1, 0, 1);
    this.controles.enableDamping = true;
    this.controles.autoRotate = true;
    this.controles.autoRotateSpeed = 0.25;
    this.controles.maxPolarAngle = Math.PI * 0.42;
    this.controles.minDistance = 6;
    this.controles.maxDistance = 80;

    this.cena.fog = new THREE.Fog("#9fd3ff", 60, 140);
    this.cena.add(this.ceu);
    this.sol.castShadow = true;
    this.sol.shadow.mapSize.set(2048, 2048);
    const cam = this.sol.shadow.camera;
    cam.left = -28; cam.right = 28; cam.top = 28; cam.bottom = -28; cam.near = 1; cam.far = 120;
    this.cena.add(this.sol, this.sol.target);

    this.criarOceano();
    this.criarTerreno();
    this.criarArvores();
    this.criarFocos();
    this.criarCidades();
    this.criarEstradas();
    this.criarVeiculos();
    this.criarPessoas();
    this.criarSirenes();
    this.cena.add(this.grupoPinos);

    new ResizeObserver(() => this.redimensionar()).observe(container);
    this.redimensionar();
  }

  private redimensionar() {
    const { clientWidth: w, clientHeight: h } = this.container;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / Math.max(1, h);
    this.camera.updateProjectionMatrix();
  }

  // ---------------------------------------------------------------- construção

  private criarOceano() {
    const geo = new THREE.PlaneGeometry(260, 260, 1, 1);
    geo.rotateX(-Math.PI / 2);
    this.oceano = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: "#2c7fb8", roughness: 0.35, metalness: 0.1 }));
    this.oceano.position.y = 0.02;
    this.oceano.receiveShadow = true;
    this.cena.add(this.oceano);
  }

  private criarTerreno() {
    const larg = Math.sqrt(3) * RAIO_HEX;
    const passoLat = 1.5 * RAIO_HEX;
    const r = rng(7);
    let linha = 0;
    for (let lat = 5.5; lat > -34; lat -= passoLat, linha++) {
      for (let lon = -74 + (linha % 2 ? larg / 2 : 0); lon < -34; lon += larg) {
        if (!dentroDoBrasil(lat, lon)) continue;
        const [x, z] = projetar(lat, lon);
        const bioma = biomaDoPonto(lat, lon);
        const cor = COR_BIOMA[bioma].clone().offsetHSL((r() - 0.5) * 0.02, (r() - 0.5) * 0.08, (r() - 0.5) * 0.06);
        this.hexes.push({ lat, lon, x, z, h: altura(lat, lon), uf: ufDoPonto(lat, lon), bioma, cor });
      }
    }
    const geo = new THREE.CylinderGeometry(RAIO_HEX * 0.97, RAIO_HEX * 0.97, 1, 6);
    geo.translate(0, 0.5, 0);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.9, flatShading: true });
    this.malhaHex = new THREE.InstancedMesh(geo, mat, this.hexes.length);
    this.malhaHex.receiveShadow = true;
    this.malhaHex.castShadow = true;
    this.hexes.forEach((h, i) => {
      this.tmp.compose(this.tmpV.set(h.x, 0, h.z), this.tmpQ.identity(), this.tmpS.set(1, h.h, 1));
      this.malhaHex.setMatrixAt(i, this.tmp);
      this.malhaHex.setColorAt(i, h.cor);
    });
    this.cena.add(this.malhaHex);
  }

  private criarArvores() {
    const r = rng(11);
    const porBioma: Partial<Record<Bioma, number>> = { amazonia: 3, mata_atlantica: 2, cerrado: 1, pantanal: 1, pampa: 0.3, caatinga: 0.5 };
    this.hexes.forEach((h, i) => {
      const n = porBioma[h.bioma] ?? 0;
      const qtd = Math.floor(n) + (r() < n % 1 ? 1 : 0);
      for (let k = 0; k < qtd; k++) {
        const ang = r() * Math.PI * 2;
        const dist = r() * RAIO_HEX * 0.6;
        const alt = (h.bioma === "amazonia" ? 0.32 : 0.22) * (0.7 + r() * 0.6);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(h.x + Math.cos(ang) * dist, h.h, h.z + Math.sin(ang) * dist),
          new THREE.Quaternion(),
          new THREE.Vector3(alt * 0.55, alt, alt * 0.55),
        );
        this.arvores.push({ hex: i, limiar: r(), matriz: m });
      }
    });
    const geo = new THREE.ConeGeometry(0.5, 1, 6);
    geo.translate(0, 0.5, 0);
    this.malhaArvores = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.8, flatShading: true }), this.arvores.length);
    this.malhaArvores.castShadow = true;
    const verde = new THREE.Color();
    this.arvores.forEach((a, i) => {
      this.malhaArvores.setMatrixAt(i, a.matriz);
      verde.setHSL(0.3 + (a.limiar - 0.5) * 0.06, 0.55, 0.22 + a.limiar * 0.1);
      this.malhaArvores.setColorAt(i, verde);
    });
    this.cena.add(this.malhaArvores);
  }

  private criarFocos() {
    const r = rng(13);
    const amazonia = this.hexes.filter((h) => h.bioma === "amazonia" || h.bioma === "cerrado");
    for (let i = 0; i < 160; i++) {
      const h = amazonia[Math.floor(r() * amazonia.length)];
      this.focosPos.push(new THREE.Vector3(h.x, h.h + 0.05, h.z));
    }
    this.focos = new THREE.InstancedMesh(
      new THREE.OctahedronGeometry(0.07),
      new THREE.MeshBasicMaterial({ color: "#ff7a1a", transparent: true, opacity: 0.9 }),
      this.focosPos.length,
    );
    this.cena.add(this.focos);
  }

  private criarCidades() {
    const r = rng(17);
    for (const u of UFS) {
      const [cx, cz] = projetar(u.capitalPos[0], u.capitalPos[1]);
      const y0 = altura(u.capitalPos[0], u.capitalPos[1]);
      const n = Math.round(6 + Math.sqrt(u.populacao / 1e6) * 9);
      for (let i = 0; i < n; i++) {
        // Espiral: os prédios mais altos ficam no centro.
        const ang = i * 2.4;
        const dist = 0.06 + Math.sqrt(i) * 0.075;
        const centro = 1 - Math.min(1, dist / 0.7);
        this.prediosBase.push({
          cidade: u.uf,
          x: cx + Math.cos(ang) * dist,
          z: cz + Math.sin(ang) * dist,
          y0,
          larg: 0.05 + r() * 0.04,
          alt: (0.08 + r() * 0.12) * (0.5 + centro * 1.5) * (0.6 + Math.sqrt(u.populacao / 1e7)),
        });
      }
    }
    this.materialPredio = new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: new THREE.Color("#ffcf73"), emissiveIntensity: 0 });
    const geo = new THREE.BoxGeometry(1, 1, 1);
    geo.translate(0, 0.5, 0);
    this.predios = new THREE.InstancedMesh(geo, this.materialPredio, this.prediosBase.length);
    this.predios.castShadow = true;
    this.predios.receiveShadow = true;
    const paleta = ["#f1efe8", "#e3e0d6", "#cfd8dc", "#f5e6c8", "#d9c7b8", "#bfcbd6"];
    this.prediosBase.forEach((_, i) => this.predios.setColorAt(i, new THREE.Color(paleta[Math.floor(r() * paleta.length)])));
    this.atualizarPredios();
    this.cena.add(this.predios);
  }

  private atualizarPredios() {
    this.prediosBase.forEach((p, i) => {
      const alt = p.alt * Math.pow(this.fatorRenda, 2.2);
      this.tmp.compose(this.tmpV.set(p.x, p.y0, p.z), this.tmpQ.identity(), this.tmpS.set(p.larg, alt, p.larg));
      this.predios.setMatrixAt(i, this.tmp);
    });
    this.predios.instanceMatrix.needsUpdate = true;
  }

  private criarEstradas() {
    const mat = new THREE.MeshStandardMaterial({ color: "#5b5b5b", roughness: 0.9 });
    for (const [a, b] of ESTRADAS) {
      const ua = POR_UF.get(a)!, ub = POR_UF.get(b)!;
      const pontos: THREE.Vector3[] = [];
      const n = 24;
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        // Leve curva lateral para as estradas não ficarem retas demais.
        const curva = Math.sin(t * Math.PI) * 0.6 * (ruido(ua.capitalPos[1], ub.capitalPos[0]) > 0 ? 1 : -1);
        const lat = ua.capitalPos[0] + (ub.capitalPos[0] - ua.capitalPos[0]) * t;
        const lon = ua.capitalPos[1] + (ub.capitalPos[1] - ua.capitalPos[1]) * t;
        const dLat = ub.capitalPos[0] - ua.capitalPos[0], dLon = ub.capitalPos[1] - ua.capitalPos[1];
        const len = Math.hypot(dLat, dLon) || 1;
        const la = lat + (-dLon / len) * curva * 0.15 * len / 5;
        const lo = lon + (dLat / len) * curva * 0.15 * len / 5;
        const [x, z] = projetar(la, lo);
        pontos.push(new THREE.Vector3(x, altura(la, lo) + 0.02, z));
      }
      const curva = new THREE.CatmullRomCurve3(pontos);
      this.estradas.push(curva);
      const tubo = new THREE.Mesh(new THREE.TubeGeometry(curva, 80, 0.025, 4, false), mat);
      tubo.receiveShadow = true;
      this.cena.add(tubo);
    }
  }

  private criarVeiculos() {
    const r = rng(19);
    const comprimentos = this.estradas.map((c) => c.getLength());
    const total = comprimentos.reduce((s, x) => s + x, 0);
    const max = 700;
    for (let i = 0; i < max; i++) {
      let alvo = r() * total, e = 0;
      while (alvo > comprimentos[e]) { alvo -= comprimentos[e]; e++; }
      this.veiculos.push({ estrada: e, t: r(), vel: (0.6 + r() * 0.8) / comprimentos[e] * (r() < 0.5 ? 1 : -1), limiar: r(), caminhao: r() < 0.25 });
    }
    this.malhaVeiculos = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ roughness: 0.4 }), max);
    this.malhaVeiculos.castShadow = true;
    const cores = ["#e63946", "#f1faee", "#ffb703", "#219ebc", "#2a9d8f", "#8338ec", "#fb8500"];
    this.veiculos.forEach((v, i) => this.malhaVeiculos.setColorAt(i, new THREE.Color(v.caminhao ? "#ececec" : cores[i % cores.length])));
    this.cena.add(this.malhaVeiculos);
  }

  private criarPessoas() {
    const r = rng(23);
    const max = 2200;
    const totalPop = UFS.reduce((s, u) => s + u.populacao, 0);
    for (const u of UFS) {
      const n = Math.max(12, Math.round((u.populacao / totalPop) * max));
      for (let i = 0; i < n; i++)
        this.pessoas.push({ cidade: u, raio: 0.12 + Math.sqrt(r()) * 0.75, angulo: r() * Math.PI * 2, vel: (r() - 0.5) * 0.25, fase: r() * 10, parada: r(), corBase: r() });
    }
    const geo = new THREE.CapsuleGeometry(0.018, 0.04, 2, 6);
    geo.translate(0, 0.04, 0);
    this.malhaPessoas = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), this.pessoas.length);
    this.cena.add(this.malhaPessoas);
  }

  private criarSirenes() {
    const r = rng(29);
    for (const u of UFS) {
      const [cx, cz] = projetar(u.capitalPos[0], u.capitalPos[1]);
      const y = altura(u.capitalPos[0], u.capitalPos[1]);
      const n = Math.round(2 + Math.sqrt(u.populacao / 1e6) * 2);
      for (let i = 0; i < n; i++) {
        const a = r() * Math.PI * 2, d = 0.15 + r() * 0.5;
        this.sirenesPos.push({ pos: new THREE.Vector3(cx + Math.cos(a) * d, y + 0.08, cz + Math.sin(a) * d), limiar: r(), fase: r() * 6 });
      }
    }
    this.sirenes = new THREE.InstancedMesh(new THREE.SphereGeometry(0.035, 8, 6), new THREE.MeshBasicMaterial(), this.sirenesPos.length);
    this.cena.add(this.sirenes);
  }

  // ---------------------------------------------------------------- estado

  /**
   * Traduz os indicadores da sociedade em coisas visíveis. As escalas são escolhas de visualização:
   * o que importa é a direção (mais renda, prédios mais altos; menos meio ambiente, menos árvores e mais queimadas).
   */
  definirEstado(estado: EstadoDia, inicial: Record<string, number>) {
    const ind = estado.indicadores;
    const rel = (k: string, padrao = 1) => (inicial[k] ? (ind[k] ?? inicial[k]) / inicial[k] : padrao);

    this.fatorRenda = rel("renda_media");
    const amb = ind["meio_ambiente"] ?? 50;
    this.densidadeFloresta = THREE.MathUtils.clamp(0.1 + (amb / 50) * 0.75, 0.05, 1);
    this.queimadas = THREE.MathUtils.clamp(((inicial["meio_ambiente"] ?? 50) - amb) / 10, 0, 1) * 0.8 + 0.08;
    const desemprego = ind["desemprego"] ?? 6.5;
    this.fracaoParada = THREE.MathUtils.clamp(desemprego / 30, 0, 0.9);
    this.atividade = THREE.MathUtils.clamp(this.fatorRenda * (1 - (desemprego - (inicial["desemprego"] ?? 6.5)) / 15), 0.2, 1.6);
    this.inseguranca = THREE.MathUtils.clamp(1 - (ind["seguranca"] ?? 50) / 100, 0, 1);
    this.luzServicos = THREE.MathUtils.clamp((ind["servicos_publicos"] ?? 50) / 50, 0.3, 1.6);
    this.humorRegiao = {};
    for (const [k, v] of Object.entries(estado.bemEstar)) if (k.startsWith("regiao:")) this.humorRegiao[k.slice(7)] = v;

    // Árvores: as que ficam acima da densidade somem; o hex com mais árvores perdidas fica marrom.
    const perdidas = new Map<number, number>();
    this.arvores.forEach((a, i) => {
      const visivel = a.limiar < this.densidadeFloresta;
      if (visivel) this.malhaArvores.setMatrixAt(i, a.matriz);
      else {
        this.malhaArvores.setMatrixAt(i, this.tmp.makeScale(0, 0, 0));
        perdidas.set(a.hex, (perdidas.get(a.hex) ?? 0) + 1);
      }
    });
    this.malhaArvores.instanceMatrix.needsUpdate = true;
    this.hexes.forEach((h, i) => {
      const p = Math.min(1, (perdidas.get(i) ?? 0) / 3);
      this.tmpC.copy(h.cor).lerp(COR_DESMATADO, p * 0.7);
      this.malhaHex.setColorAt(i, this.tmpC);
    });
    this.malhaHex.instanceColor!.needsUpdate = true;
    this.atualizarPredios();
  }

  /** Marca no mapa os eventos recentes, como nos mapas de acompanhamento de conflitos. */
  definirEventos(eventos: Evento[], agora: number) {
    const ids = new Set(eventos.map((e) => e.id + e.data));
    for (const p of this.pinos.filter((p) => !ids.has(p.evento.id + p.evento.data))) {
      this.grupoPinos.remove(p.feixe, p.anel);
    }
    this.pinos = this.pinos.filter((p) => ids.has(p.evento.id + p.evento.data));
    for (const e of eventos) {
      if (this.pinos.some((p) => p.evento.id === e.id && p.evento.data === e.data)) continue;
      const locais = (e.locais.length ? e.locais : ["DF"]) as Uf[];
      for (const uf of locais) {
        const u = POR_UF.get(uf);
        if (!u) continue;
        const [x, z] = projetar(u.capitalPos[0] + 0.6, u.capitalPos[1] - 0.4);
        const cor = COR_TIPO_EVENTO[e.tipo] ?? COR_TIPO_EVENTO.lei;
        const feixe = new THREE.Mesh(
          new THREE.CylinderGeometry(0.04, 0.04, 3, 8, 1, true),
          new THREE.MeshBasicMaterial({ color: cor, transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false }),
        );
        feixe.position.set(x, 1.5 + altura(u.capitalPos[0], u.capitalPos[1]), z);
        const anel = new THREE.Mesh(
          new THREE.RingGeometry(0.2, 0.26, 32),
          new THREE.MeshBasicMaterial({ color: cor, transparent: true, side: THREE.DoubleSide, depthWrite: false }),
        );
        anel.rotation.x = -Math.PI / 2;
        anel.position.set(x, altura(u.capitalPos[0], u.capitalPos[1]) + 0.05, z);
        this.grupoPinos.add(feixe, anel);
        this.pinos.push({ evento: e, x, z, feixe, anel, nascimento: agora });
      }
    }
  }

  /** Leva a câmera até a UF (ou ao centro). Com aproximar, chega perto o bastante para ver as pessoas. */
  focar(uf: string | null, aproximar = false) {
    const u = uf ? POR_UF.get(uf as Uf) : null;
    const [x, z] = u ? projetar(u.capitalPos[0], u.capitalPos[1]) : [0, 0];
    this.alvoCamera = new THREE.Vector3(x, 0, z);
    this.controles.autoRotate = false;
    if (aproximar) {
      this.controles.target.set(x, 0, z);
      this.camera.position.set(x + 1.5, 2.2, z + 3);
      this.alvoCamera = null;
    }
  }
  private alvoCamera: THREE.Vector3 | null = null;

  // ---------------------------------------------------------------- animação

  quadro(t: number) {
    // Ciclo de dia e noite de 80 s, começando de manhã. A noite não fica escura demais para o mapa continuar legível.
    const fase = (t / 80 + 0.08) % 1;
    const ang = fase * Math.PI * 2;
    const altSol = Math.sin(ang);
    const noite = THREE.MathUtils.clamp(-altSol * 2 + 0.2, 0, 0.8);
    this.sol.position.set(Math.cos(ang) * 50, Math.max(4, altSol * 50), 20);
    this.sol.intensity = THREE.MathUtils.lerp(2.4, 0.15, noite);
    this.ceu.intensity = THREE.MathUtils.lerp(1.0, 0.45, noite);
    this.corCeu.copy(CEU_DIA).lerp(CEU_NOITE, noite);
    if (altSol > -0.15 && altSol < 0.25) this.corCeu.lerp(CEU_AURORA, 0.35 * (1 - Math.abs(altSol - 0.05) / 0.2));
    this.cena.background = this.corCeu;
    (this.cena.fog as THREE.Fog).color.copy(this.corCeu);
    (this.oceano.material as THREE.MeshStandardMaterial).color.copy(MAR_DIA).lerp(MAR_NOITE, noite);
    this.materialPredio.emissiveIntensity = noite * 0.9 * this.luzServicos;

    // Pessoas: andam em volta da capital; parte fica parada (desemprego). A cor é o humor da região.
    this.pessoas.forEach((p, i) => {
      const parada = p.parada < this.fracaoParada;
      if (!parada) p.angulo += p.vel * 0.016 * (0.5 + this.atividade);
      const [cx, cz] = projetar(p.cidade.capitalPos[0], p.cidade.capitalPos[1]);
      const y = altura(p.cidade.capitalPos[0], p.cidade.capitalPos[1]);
      const bob = parada ? 0 : Math.abs(Math.sin(t * 8 + p.fase)) * 0.015;
      this.tmp.compose(
        this.tmpV.set(cx + Math.cos(p.angulo) * p.raio, y + bob, cz + Math.sin(p.angulo) * p.raio),
        this.tmpQ.identity(), this.tmpS.set(1, 1, 1));
      this.malhaPessoas.setMatrixAt(i, this.tmp);
      const humor = this.humorRegiao[p.cidade.regiao] ?? 0;
      const k = THREE.MathUtils.clamp(humor / 0.03, -1, 1);
      this.tmpC.copy(NEUTRO).lerp(k >= 0 ? FELIZ : TRISTE, Math.abs(k)).offsetHSL((p.corBase - 0.5) * 0.05, 0, 0);
      this.malhaPessoas.setColorAt(i, this.tmpC);
    });
    this.malhaPessoas.instanceMatrix.needsUpdate = true;
    this.malhaPessoas.instanceColor!.needsUpdate = true;

    // Veículos: quantos rodam depende da atividade econômica.
    const ativos = 0.45 * this.atividade;
    this.veiculos.forEach((v, i) => {
      if (v.limiar > ativos) { this.malhaVeiculos.setMatrixAt(i, this.tmp.makeScale(0, 0, 0)); return; }
      v.t = (v.t + v.vel * 0.016 + 1) % 1;
      const curva = this.estradas[v.estrada];
      curva.getPointAt(v.t, this.tmpV);
      const tan = curva.getTangentAt(v.t);
      const lado = v.vel > 0 ? 1 : -1;
      this.tmpV.x += -tan.z * 0.03 * lado;
      this.tmpV.z += tan.x * 0.03 * lado;
      this.tmpQ.setFromUnitVectors(EIXO_X, tan.multiplyScalar(lado).setY(0).normalize());
      this.tmp.compose(this.tmpV.setY(this.tmpV.y + 0.03), this.tmpQ,
        v.caminhao ? this.tmpS.set(0.13, 0.06, 0.05) : this.tmpS.set(0.08, 0.04, 0.045));
      this.malhaVeiculos.setMatrixAt(i, this.tmp);
    });
    this.malhaVeiculos.instanceMatrix.needsUpdate = true;

    // Queimadas: piscam mais quando o meio ambiente piora.
    this.focosPos.forEach((p, i) => {
      const on = (i / this.focosPos.length) < this.queimadas;
      const s = on ? 0.6 + Math.abs(Math.sin(t * 6 + i)) * 0.8 : 0;
      this.tmp.compose(this.tmpV.copy(p).setY(p.y + s * 0.05), this.tmpQ.identity(), this.tmpS.set(s, s * 1.6, s));
      this.focos.setMatrixAt(i, this.tmp);
    });
    this.focos.instanceMatrix.needsUpdate = true;

    // Sirenes: mais viaturas piscando quando a segurança cai.
    this.sirenesPos.forEach((s, i) => {
      const on = s.limiar < this.inseguranca * 0.8;
      const pisca = Math.sin(t * 10 + s.fase) > 0;
      this.tmp.compose(s.pos, this.tmpQ.identity(), this.tmpS.setScalar(on ? 1 : 0));
      this.sirenes.setMatrixAt(i, this.tmp);
      this.sirenes.setColorAt(i, pisca ? AZUL : VERMELHO);
    });
    this.sirenes.instanceMatrix.needsUpdate = true;
    this.sirenes.instanceColor!.needsUpdate = true;

    // Pinos de eventos: anel que pulsa.
    for (const p of this.pinos) {
      const k = ((t - p.nascimento) % 2) / 2;
      p.anel.scale.setScalar(1 + k * 3);
      (p.anel.material as THREE.MeshBasicMaterial).opacity = 0.9 * (1 - k);
    }

    if (this.alvoCamera) {
      this.controles.target.lerp(this.alvoCamera, 0.05);
      if (this.controles.target.distanceTo(this.alvoCamera) < 0.05) this.alvoCamera = null;
    }
    this.controles.update();
    this.renderer.render(this.cena, this.camera);
  }
}
