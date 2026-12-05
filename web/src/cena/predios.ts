// Prédios reais das capitais e das cidades com 100 mil habitantes ou mais (Overture Maps, scripts/geo/predios),
// carregados só quando a câmera chega perto.
// Três níveis de detalhe, como num mapa de ruas: de longe, a mancha da cidade em células de ~1 km; mais perto, células
// de ~280 m no centro; bem perto, os prédios um a um. Cada nível só existe na memória da cidade que está na tela.
import * as THREE from "three";
import { projetar, UFS, type Uf } from "../dados/geografia";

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

/** O nível de detalhe para esta distância da câmera ao alvo. */
export function nivelPara(distancia: number): Nivel {
  return distancia > 26 ? "longe" : distancia > 3 ? "cidade" : distancia > 0.6 ? "bairro" : "rua";
}

interface Cidade {
  id: string;
  grupos: Record<"cidadeFora" | "cidadeDentro" | "bairroFora" | "bairroDentro" | "rua", THREE.InstancedMesh>;
  /** Base plana sob a cidade, na altura do chão dela. */
  base: THREE.Mesh;
}

export class PrediosReais {
  readonly grupo = new THREE.Group();
  private escala = { value: exagero(50) * METRO };
  private material: THREE.MeshStandardMaterial;
  private materialBase = new THREE.MeshStandardMaterial({ color: "#d8d2c4", roughness: 1, flatShading: true });
  /** Altura do chão da cidade na tela (a câmera mira nele). */
  centroChao = 0;
  private geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  private arquivos = new Map<string, Promise<Arquivo | null>>();
  private ruas = new Map<string, Promise<Int16Array | null>>();
  private cidade: Cidade | null = null;
  private carregando: string | null = null;
  private lugares: Lugar[] = [...CAPITAIS];
  /** O lugar na tela (capital ou cidade) e a UF dele. */
  lugarAtivo: Lugar | null = null;
  ufAtiva: Uf | null = null;
  nivel: Nivel = "longe";

  constructor(private base: string, private alturaEm: (lat: number, lon: number) => number) {
    this.material = new THREE.MeshStandardMaterial({ roughness: 0.85, flatShading: true });
    // A altura de cada prédio vai na matriz em metros; o shader a converte com o exagero do momento, sem refazer as matrizes.
    this.material.onBeforeCompile = (s) => {
      s.uniforms.uEscala = this.escala;
      s.vertexShader = "uniform float uEscala;\n" + s.vertexShader.replace(
        "#include <begin_vertex>", "#include <begin_vertex>\ntransformed.y *= uEscala;");
    };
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
    const nivel = nivelPara(distancia);
    let lugar = nivel === "longe" ? null : PrediosReais.maisPerto(this.lugares, alvoX, alvoZ);
    // Histerese: com o alvo ainda dentro da cidade atual, ela fica, mesmo que o centro de outra (numa região
    // metropolitana, há várias a poucos km) esteja um pouco mais perto. Sem isso, a cidade trocava e sumia no zoom.
    const atual = this.lugarAtivo;
    if (lugar && atual && lugar.id !== atual.id && Math.hypot(atual.pos[0] - alvoX, atual.pos[1] - alvoZ) < 0.25) lugar = atual;
    this.escala.value = exagero(distancia) * METRO;
    this.nivel = lugar ? nivel : "longe";
    this.ufAtiva = lugar?.uf ?? null;
    if (lugar?.id !== this.lugarAtivo?.id) {
      this.lugarAtivo = lugar;
      // A cidade anterior só sai quando a nova estiver pronta (em montar); saindo de todas, sai já.
      if (!lugar) this.descartar();
      else if (this.carregando !== lugar.id) void this.montar(lugar);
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
      this.cidade.base.visible = n !== "longe";
    }
  }

  get fonte() { return "Prédios: Overture Maps Foundation (ODbL; inclui © colaboradores do OpenStreetMap)"; }

  private ler(l: Lugar) {
    if (!this.arquivos.has(l.id))
      this.arquivos.set(l.id, fetch(`${this.base}predios/${l.arquivo}`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    return this.arquivos.get(l.id)!;
  }

  /** Os prédios um a um do centro (predios/r/<id>.bin): contorno real como retângulo orientado, todos, não só os maiores. */
  private lerRua(l: Lugar) {
    if (!this.ruas.has(l.id))
      this.ruas.set(l.id, fetch(`${this.base}predios/r/${l.id}.bin`)
        .then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b && b.byteLength % 12 === 0 ? new Int16Array(b) : null)).catch(() => null));
    return this.ruas.get(l.id)!;
  }

  private descartar() {
    if (!this.cidade) return;
    for (const m of Object.values(this.cidade.grupos)) { this.grupo.remove(m); m.dispose(); }
    this.grupo.remove(this.cidade.base); this.cidade.base.geometry.dispose();
    this.cidade = null;
  }

  private async montar(l: Lugar) {
    this.carregando = l.id;
    const [a, ruaReal] = await Promise.all([this.ler(l), this.lerRua(l)]);
    this.carregando = null;
    if (!a || this.lugarAtivo?.id !== l.id) return;
    const [lat0, lon0] = a.centro;
    const { cidade, bairro, rua } = a.niveis;
    const tmp = new THREE.Matrix4(), pos = new THREE.Vector3(), esc = new THREE.Vector3(), q = new THREE.Quaternion(), cor = new THREE.Color();
    const malha = (n: number) => {
      const m = new THREE.InstancedMesh(this.geo, this.material, Math.max(1, n));
      m.count = 0; m.receiveShadow = true; m.frustumCulled = false; m.visible = false;
      return m;
    };
    const azul = new THREE.Color("#c9d4e3");
    // A cidade inteira assenta num chão só: o mapa é de hexágonos de ~33 km, cada um um degrau, e uma cidade cobre
    // dois a quatro deles. Prédio a prédio no degrau de cada hex deixava parte da cidade no ar, na beira do degrau.
    // O chão é o degrau mais alto sob a cidade (nenhum prédio fica enterrado num degrau vizinho mais alto), e uma
    // base preenche até o degrau mais baixo (nenhum prédio fica no ar).
    // as células da cidade cobrem um quadrado de lado 2 x raio em volta do centro: a base é esse quadrado
    const raioCidade = cidade.raio;
    let chao = -Infinity, fundo = Infinity;
    for (let a = -4; a <= 4; a++) for (let b = -4; b <= 4; b++) {
      const h = this.alturaEm(lat0 + (a / 4) * raioCidade, lon0 + (b / 4) * raioCidade);
      chao = Math.max(chao, h); fundo = Math.min(fundo, h);
    }
    this.centroChao = chao;
    const por = (m: THREE.InstancedMesh, lat: number, lon: number, lado: number, altura: number, semente: number, largura = lado, giro?: number) => {
      const [x, z] = projetar(lat, lon);
      // Sem altura registrada (a maioria fora de SP, DF, Rio e Fortaleza): de 1 a 4 andares, sorteados por prédio.
      const alt = altura || ALTURA_PADRAO * (0.5 + sorteio(semente, 7) * 1.6);
      // giro real (do contorno do prédio) quando há; senão, um pequeno giro sorteado
      q.setFromAxisAngle(EIXO_Y, giro ?? (sorteio(semente, 11) - 0.5) * 0.5);
      m.setMatrixAt(m.count, tmp.compose(pos.set(x, chao, z), q, esc.set(lado, alt, largura)));
      // cores variadas como numa cidade real; torres altas puxam para o cinza azulado do vidro e do concreto
      cor.set(PALETA[Math.floor(sorteio(semente, 3) * PALETA.length)]).lerp(azul, Math.min(0.8, alt / 90));
      m.setColorAt(m.count, cor);
      m.count++;
    };
    // Uma célula vira um quarteirão: alguns prédios de tamanhos diferentes espalhados nela, e não uma caixa só.
    const POR_CELULA = 4;
    const celulas = (c: Celulas, raioDentro: number, fora: THREE.InstancedMesh, dentro: THREE.InstancedMesh) => {
      for (const [i, j, cob, media, , ] of c.celulas) {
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
      }
    };
    const g = {
      cidadeFora: malha(cidade.celulas.length * POR_CELULA), cidadeDentro: malha(cidade.celulas.length * POR_CELULA),
      bairroFora: malha(bairro.celulas.length * POR_CELULA), bairroDentro: malha(bairro.celulas.length * POR_CELULA), rua: malha(ruaReal ? ruaReal.length / 6 : rua.predios.length),
    };
    celulas(cidade, bairro.raio, g.cidadeFora, g.cidadeDentro);
    celulas(bairro, rua.raio, g.bairroFora, g.bairroDentro);
    if (ruaReal) {
      // [dx, dy, comprimento, largura, ângulo a partir do leste, altura]: o leste é +x e o norte é -z na cena
      for (let k = 0; k < ruaReal.length; k += 6) {
        const [dx, dy, c, w, ang, h] = ruaReal.subarray(k, k + 6);
        por(g.rua, lat0 + dy / 1e5, lon0 + dx / 1e5, c * METRO, h, k + 17, w * METRO, (ang * Math.PI) / 180);
      }
    } else {
      rua.predios.forEach(([dx, dy, lado, altura], n) => por(g.rua, lat0 + dy / 1e5, lon0 + dx / 1e5, lado * METRO, altura, n * 31 + 17));
    }
    const [bx, bz] = projetar(lat0, lon0);
    const espessura = Math.max(0.004, chao - fundo);
    const base = new THREE.Mesh(new THREE.BoxGeometry(raioCidade * 2.04, espessura, raioCidade * 2.04), this.materialBase);
    base.position.set(bx, chao - espessura / 2 - 0.00002, bz);
    base.receiveShadow = true;
    for (const m of Object.values(g)) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.grupo.add(m);
    }
    this.descartar();
    this.grupo.add(base);
    this.cidade = { id: l.id, grupos: g, base };
    this.aplicarNivel();
  }
}
