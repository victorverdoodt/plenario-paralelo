import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

/**
 * Peças de brinquedo do diorama. Cada peça é uma geometria só, com a cor de cada parte nos vértices,
 * para ser desenhada em lote (InstancedMesh). A cor da instância tinge a peça inteira de leve.
 */

type Parte = { geo: THREE.BufferGeometry; cor: string; pos?: [number, number, number]; rot?: [number, number, number]; esc?: [number, number, number] };

export function montar(partes: Parte[]): THREE.BufferGeometry {
  const geos = partes.map(({ geo, cor, pos, rot, esc }) => {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    g.deleteAttribute("uv");
    if (esc) g.scale(...esc);
    if (rot) g.rotateX(rot[0]).rotateY(rot[1]).rotateZ(rot[2]);
    if (pos) g.translate(...pos);
    const c = new THREE.Color(cor);
    const n = g.getAttribute("position").count;
    const cores = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) cores.set([c.r, c.g, c.b], i * 3);
    g.setAttribute("color", new THREE.BufferAttribute(cores, 3));
    g = g.toNonIndexed();
    return g;
  });
  const r = mergeGeometries(geos, false)!;
  r.computeVertexNormals();
  return r;
}

export const material = (extra: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, flatShading: true, ...extra });

// Árvores (altura 1, base em y = 0).
export const arvoreRedonda = () => montar([
  { geo: new THREE.CylinderGeometry(0.07, 0.1, 0.4, 6), cor: "#8a5a3b", pos: [0, 0.2, 0] },
  { geo: new THREE.IcosahedronGeometry(0.36, 0), cor: "#5cbf60", pos: [0, 0.62, 0] },
  { geo: new THREE.IcosahedronGeometry(0.24, 0), cor: "#6fd06f", pos: [0.14, 0.82, 0.06] },
]);

export const araucaria = () => montar([
  { geo: new THREE.CylinderGeometry(0.05, 0.07, 0.8, 6), cor: "#7b4f33", pos: [0, 0.4, 0] },
  { geo: new THREE.CylinderGeometry(0.42, 0.3, 0.1, 8), cor: "#3f8f5a", pos: [0, 0.85, 0] },
  { geo: new THREE.CylinderGeometry(0.3, 0.2, 0.1, 8), cor: "#4aa066", pos: [0, 0.96, 0] },
]);

export const cacto = () => montar([
  { geo: new THREE.CapsuleGeometry(0.09, 0.5, 2, 6), cor: "#6aa86b", pos: [0, 0.34, 0] },
  { geo: new THREE.CapsuleGeometry(0.05, 0.16, 2, 6), cor: "#77b577", pos: [0.14, 0.42, 0] },
  { geo: new THREE.CapsuleGeometry(0.05, 0.14, 2, 6), cor: "#77b577", pos: [-0.13, 0.32, 0] },
]);

export const palmeira = () => montar([
  { geo: new THREE.CylinderGeometry(0.035, 0.06, 0.8, 5), cor: "#a87b4f", pos: [0.05, 0.4, 0], rot: [0, 0, -0.12] },
  { geo: new THREE.ConeGeometry(0.4, 0.16, 7), cor: "#4fbf6a", pos: [0.1, 0.84, 0], rot: [Math.PI, 0, 0] },
  { geo: new THREE.SphereGeometry(0.06, 6, 4), cor: "#8a5a3b", pos: [0.1, 0.8, 0] },
]);

export const arbusto = () => montar([
  { geo: new THREE.IcosahedronGeometry(0.22, 0), cor: "#a3b85c", pos: [0, 0.16, 0], esc: [1.2, 0.8, 1.2] },
]);

// Construções (base em y = 0, altura 1 para as torres serem esticadas).
export const casaParedes = () => montar([{ geo: new THREE.BoxGeometry(1, 0.7, 0.8), cor: "#fff6e6", pos: [0, 0.35, 0] }]);
export const casaTelhado = () => montar([
  { geo: new THREE.ConeGeometry(0.78, 0.45, 4), cor: "#ffffff", pos: [0, 0.92, 0], rot: [0, Math.PI / 4, 0], esc: [1, 1, 0.85] },
]);
export const torre = () => montar([
  { geo: new RoundedBoxGeometry(1, 1, 1, 2, 0.12), cor: "#f4f1ea", pos: [0, 0.5, 0] },
  { geo: new RoundedBoxGeometry(0.7, 0.08, 0.7, 2, 0.03), cor: "#cfd8dc", pos: [0, 1.02, 0] },
]);

export const carro = () => montar([
  { geo: new RoundedBoxGeometry(1, 0.45, 0.6, 2, 0.15), cor: "#ffffff", pos: [0, 0.3, 0] },
  { geo: new RoundedBoxGeometry(0.55, 0.35, 0.52, 2, 0.12), cor: "#dff3ff", pos: [-0.05, 0.62, 0] },
  { geo: new THREE.CylinderGeometry(0.12, 0.12, 0.64, 8), cor: "#333333", pos: [0.28, 0.1, 0], rot: [Math.PI / 2, 0, 0] },
  { geo: new THREE.CylinderGeometry(0.12, 0.12, 0.64, 8), cor: "#333333", pos: [-0.28, 0.1, 0], rot: [Math.PI / 2, 0, 0] },
]);

export const caminhao = () => montar([
  { geo: new RoundedBoxGeometry(0.4, 0.55, 0.6, 2, 0.12), cor: "#ffffff", pos: [0.45, 0.38, 0] },
  { geo: new RoundedBoxGeometry(0.85, 0.65, 0.62, 2, 0.08), cor: "#f2f2f2", pos: [-0.2, 0.43, 0] },
  { geo: new THREE.CylinderGeometry(0.12, 0.12, 0.66, 8), cor: "#333333", pos: [0.45, 0.1, 0], rot: [Math.PI / 2, 0, 0] },
  { geo: new THREE.CylinderGeometry(0.12, 0.12, 0.66, 8), cor: "#333333", pos: [-0.4, 0.1, 0], rot: [Math.PI / 2, 0, 0] },
]);

export const barco = () => montar([
  { geo: new RoundedBoxGeometry(1, 0.25, 0.4, 2, 0.1), cor: "#ffffff", pos: [0, 0.12, 0] },
  { geo: new THREE.CylinderGeometry(0.02, 0.02, 0.8, 4), cor: "#8a5a3b", pos: [0, 0.6, 0] },
  { geo: new THREE.ConeGeometry(0.3, 0.65, 3), cor: "#fff3d6", pos: [0.12, 0.62, 0], esc: [1, 1, 0.15] },
]);

export const corpo = () => montar([{ geo: new THREE.CapsuleGeometry(0.5, 0.5, 3, 8), cor: "#ffffff", pos: [0, 0.75, 0] }]);
export const cabeca = () => montar([{ geo: new THREE.SphereGeometry(0.42, 10, 8), cor: "#ffffff", pos: [0, 1.75, 0] }]);

export const nuvem = (r: () => number) => {
  const partes: Parte[] = [];
  const n = 4 + Math.floor(r() * 3);
  for (let i = 0; i < n; i++)
    partes.push({ geo: new THREE.IcosahedronGeometry(0.6 + r() * 0.5, 1), cor: "#ffffff", pos: [(i - n / 2) * 0.7, r() * 0.3, (r() - 0.5) * 0.6] });
  return montar(partes);
};

export const fogo = () => montar([
  { geo: new THREE.ConeGeometry(0.5, 1.2, 6), cor: "#ff8a3d", pos: [0, 0.6, 0] },
  { geo: new THREE.ConeGeometry(0.28, 0.8, 6), cor: "#ffd23d", pos: [0, 0.45, 0] },
]);

export const marcador = () => montar([
  { geo: new THREE.SphereGeometry(0.5, 14, 10), cor: "#ffffff", pos: [0, 1.4, 0] },
  { geo: new THREE.ConeGeometry(0.32, 0.9, 12), cor: "#ffffff", pos: [0, 0.7, 0], rot: [Math.PI, 0, 0] },
  { geo: new THREE.SphereGeometry(0.2, 10, 8), cor: "#ffffff", pos: [0, 1.42, 0.38] },
]);
