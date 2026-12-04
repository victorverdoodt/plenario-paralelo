// Prédios reais das capitais (Overture Maps, scripts/geo/predios), carregados só quando a câmera chega perto.
// Três níveis de detalhe, como num mapa de ruas: de longe, a mancha da cidade em células de ~1 km; mais perto, células
// de ~280 m no centro; bem perto, os prédios um a um. Cada nível só existe na memória da cidade que está na tela.
import * as THREE from "three";
import { projetar, UFS, type Uf } from "../dados/geografia";

interface Celulas { raio: number; passo: number; celulas: number[][] }
interface Arquivo {
  uf: Uf; centro: [number, number]; fonte: string;
  niveis: { cidade: Celulas; bairro: Celulas; rua: { raio: number; predios: number[][] } };
}

export type Nivel = "longe" | "cidade" | "bairro" | "rua";

/** Altura usada quando o prédio não tem altura registrada (a maioria fora de SP, DF, Fortaleza e Rio): dois andares. */
const ALTURA_PADRAO = 6;
/** Metros em unidades da cena (1 unidade = 1 grau). */
const METRO = 1 / 111_000;

const CAPITAIS = UFS.map((u) => ({ uf: u.uf, pos: projetar(u.capitalPos[0], u.capitalPos[1]) }));

/** Quanto a altura é exagerada: muito de longe (senão a cidade some), quase nada de perto. */
export function exagero(distancia: number): number {
  return THREE.MathUtils.clamp(Math.pow(distancia, 1.3) * 40, 1.5, 600);
}

/** O nível de detalhe para esta distância da câmera ao alvo. */
export function nivelPara(distancia: number): Nivel {
  return distancia > 26 ? "longe" : distancia > 3 ? "cidade" : distancia > 0.6 ? "bairro" : "rua";
}

interface Cidade {
  uf: Uf;
  grupos: Record<"cidadeFora" | "cidadeDentro" | "bairroFora" | "bairroDentro" | "rua", THREE.InstancedMesh>;
}

export class PrediosReais {
  readonly grupo = new THREE.Group();
  private escala = { value: exagero(50) * METRO };
  private material: THREE.MeshStandardMaterial;
  private geo = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
  private arquivos = new Map<Uf, Promise<Arquivo | null>>();
  private cidade: Cidade | null = null;
  private carregando: Uf | null = null;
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
  }

  /** A capital mais próxima do ponto (x, z) da cena, se estiver a menos de `raio`. */
  static capitalPerto(x: number, z: number, raio = 1): Uf | null {
    let melhor: Uf | null = null, menor = raio;
    for (const c of CAPITAIS) {
      const d = Math.hypot(c.pos[0] - x, c.pos[1] - z);
      if (d < menor) { menor = d; melhor = c.uf; }
    }
    return melhor;
  }

  /** Chamado com a distância da câmera e o alvo: escolhe a cidade e o nível, carrega o que faltar. */
  atualizar(distancia: number, alvoX: number, alvoZ: number) {
    const nivel = nivelPara(distancia);
    const uf = nivel === "longe" ? null : PrediosReais.capitalPerto(alvoX, alvoZ);
    this.escala.value = exagero(distancia) * METRO;
    this.nivel = uf ? nivel : "longe";
    if (uf !== this.ufAtiva) {
      this.ufAtiva = uf;
      if (this.cidade && this.cidade.uf !== uf) this.descartar();
      if (uf && this.carregando !== uf) void this.montar(uf);
    }
    if (this.cidade) {
      const g = this.cidade.grupos, n = this.nivel;
      g.cidadeFora.visible = n !== "longe";
      g.cidadeDentro.visible = n === "cidade";
      g.bairroFora.visible = n === "bairro" || n === "rua";
      g.bairroDentro.visible = n === "bairro";
      g.rua.visible = n === "rua";
    }
  }

  get fonte() { return "Prédios: Overture Maps Foundation (ODbL; inclui © colaboradores do OpenStreetMap)"; }

  private ler(uf: Uf) {
    if (!this.arquivos.has(uf))
      this.arquivos.set(uf, fetch(`${this.base}predios/${uf}.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    return this.arquivos.get(uf)!;
  }

  private descartar() {
    if (!this.cidade) return;
    for (const m of Object.values(this.cidade.grupos)) { this.grupo.remove(m); m.dispose(); }
    this.cidade = null;
  }

  private async montar(uf: Uf) {
    this.carregando = uf;
    const a = await this.ler(uf);
    this.carregando = null;
    if (!a || this.ufAtiva !== uf) return;
    const [lat0, lon0] = a.centro;
    const { cidade, bairro, rua } = a.niveis;
    const tmp = new THREE.Matrix4(), pos = new THREE.Vector3(), esc = new THREE.Vector3(), q = new THREE.Quaternion(), cor = new THREE.Color();
    const malha = (n: number) => {
      const m = new THREE.InstancedMesh(this.geo, this.material, Math.max(1, n));
      m.count = 0; m.receiveShadow = true; m.frustumCulled = false; m.visible = false;
      return m;
    };
    const por = (m: THREE.InstancedMesh, lat: number, lon: number, lado: number, altura: number) => {
      const [x, z] = projetar(lat, lon);
      const alt = altura || ALTURA_PADRAO;
      m.setMatrixAt(m.count, tmp.compose(pos.set(x, this.alturaEm(lat, lon), z), q, esc.set(lado, alt, lado)));
      // mais alto, mais frio: casas em tons quentes, torres em cinza azulado
      m.setColorAt(m.count, cor.set("#f1e6d6").lerp(new THREE.Color("#c9d4e3"), Math.min(1, alt / 80)));
      m.count++;
    };
    const celulas = (c: Celulas, raioDentro: number, fora: THREE.InstancedMesh, dentro: THREE.InstancedMesh) => {
      for (const [i, j, cob, media, , ] of c.celulas) {
        const lon = lon0 + (i + 0.5) * c.passo, lat = lat0 + (j + 0.5) * c.passo;
        const ehDentro = Math.abs(lon - lon0) < raioDentro && Math.abs(lat - lat0) < raioDentro;
        por(ehDentro ? dentro : fora, lat, lon, c.passo * Math.sqrt(cob / 1000) * 0.92, media);
      }
    };
    const g = {
      cidadeFora: malha(cidade.celulas.length), cidadeDentro: malha(cidade.celulas.length),
      bairroFora: malha(bairro.celulas.length), bairroDentro: malha(bairro.celulas.length), rua: malha(rua.predios.length),
    };
    celulas(cidade, bairro.raio, g.cidadeFora, g.cidadeDentro);
    celulas(bairro, rua.raio, g.bairroFora, g.bairroDentro);
    for (const [dx, dy, lado, altura] of rua.predios) por(g.rua, lat0 + dy / 1e5, lon0 + dx / 1e5, lado * METRO, altura);
    for (const m of Object.values(g)) {
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      this.grupo.add(m);
    }
    this.cidade = { uf, grupos: g };
  }
}
