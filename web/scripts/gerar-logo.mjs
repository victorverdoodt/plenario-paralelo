// Gera o logo do Plenário Paralelo: o hemiciclo do plenário feito de hexágonos (os blocos da maquete).
// Metade esquerda cheia, em azul-petróleo: o plenário real. Metade direita em amarelo-urna: o paralelo.
// Rodar: node scripts/gerar-logo.mjs (grava public/logo.svg e public/favicon.svg).
import { writeFileSync } from "node:fs";

const PETROLEO = "#1f3a5f", URNA = "#ffcf4a";
const cx = 50, cy = 46;

function hexagono(x, y, s) {
  const pts = [];
  for (let k = 0; k < 6; k++) {
    const a = (Math.PI / 3) * k + Math.PI / 6;
    pts.push(`${(x + s * Math.cos(a)).toFixed(2)},${(y + s * Math.sin(a)).toFixed(2)}`);
  }
  return pts.join(" ");
}

function hemiciclo({ contorno = false, fileiras = [{ r: 17, n: 6 }, { r: 26, n: 8 }, { r: 35, n: 10 }], lado = 3.6 } = {}) {
  let out = "";
  for (const { r, n } of fileiras) {
    for (let i = 0; i < n; i++) {
      // De 180° (esquerda) a 0° (direita), com uma folga nas pontas.
      const a = Math.PI - (Math.PI * (i + 0.5)) / n;
      const x = cx + r * Math.cos(a), y = cy - r * Math.sin(a);
      const real = i < n / 2;
      out += `<polygon points="${hexagono(x, y, lado)}" fill="${real ? PETROLEO : URNA}"${contorno && !real ? ` stroke="${PETROLEO}" stroke-width="0.8"` : ""}/>`;
    }
  }
  // Tribuna: a mesa no centro, metade de cada cor.
  out += `<rect x="41" y="43" width="9" height="6" rx="1.6" fill="${PETROLEO}"/><rect x="50" y="43" width="9" height="6" rx="1.6" fill="${URNA}"/>`;
  return out;
}

const logo = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="8 6 84 46" role="img" aria-label="Plenário Paralelo">${hemiciclo()}</svg>\n`;
// No favicon, menos cadeiras e maiores, para ler em 16 px.
const favicon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="#fdf6e3"/><g transform="translate(-9 16) scale(1.18)">${hemiciclo({ fileiras: [{ r: 19, n: 4 }, { r: 33, n: 6 }], lado: 6.2 })}</g></svg>\n`;
writeFileSync(new URL("../public/logo.svg", import.meta.url), logo);
writeFileSync(new URL("../public/favicon.svg", import.meta.url), favicon);
console.log("public/logo.svg e public/favicon.svg gravados");
