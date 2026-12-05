// Ícones dos eixos, dos atalhos do Monte a sua e das abas de sociedade, no estilo das ilustrações dos pensadores:
// círculo amarelo da marca e figuras chapadas nas cores do site. Desenhados à mão num quadro de 48×48.
const N = "#1f3a5f", B = "#3b6ea5", S = "#e7e1cf", C = "#fdf6e3";

const pessoa = (x: number, y: number, cor = N, e = 1) =>
  `<circle cx="${x}" cy="${y}" r="${3.2 * e}" fill="${cor}"/><path d="M${x - 5 * e} ${y + 11 * e}a${5 * e} ${5.5 * e} 0 0 1 ${10 * e} 0z" fill="${cor}"/>`;
const quadrantes = (q: number) => [0, 1, 2, 3].map((i) =>
  `<rect x="${i % 2 ? 25 : 13}" y="${i < 2 ? 13 : 25}" width="10" height="10" rx="2" fill="${i === q ? N : C}"/>`).join("");
const texto = (t: string, tam = 13) =>
  `<text x="24" y="${24 + tam * 0.36}" text-anchor="middle" font-family="Nunito,system-ui,sans-serif" font-weight="800" font-size="${tam}" fill="${N}">${t}</text>`;

const DESENHOS: Record<string, string> = {
  // Eixos do teste
  economica: `<ellipse cx="24" cy="31" rx="10" ry="3.5" fill="${N}"/><rect x="14" y="24" width="20" height="7" fill="${N}"/><ellipse cx="24" cy="24" rx="10" ry="3.5" fill="${B}"/><rect x="14" y="17" width="20" height="7" fill="${B}"/><ellipse cx="24" cy="17" rx="10" ry="3.5" fill="${C}"/>`,
  distribuicao: `<rect x="23" y="12" width="2.4" height="22" fill="${N}"/><rect x="15" y="34" width="18" height="3" rx="1.5" fill="${N}"/><rect x="11" y="16" width="26" height="2.4" rx="1.2" fill="${N}"/><path d="M9 26h10l-5-8z" fill="${B}"/><path d="M29 26h10l-5-8z" fill="${C}"/>`,
  social: `${pessoa(18, 16, N)}${pessoa(30, 16, B)}${pessoa(24, 24, C, 0.75)}`,
  liberdades: `<path d="M12 14h24a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H22l-6 5v-5h-4a3 3 0 0 1-3-3V17a3 3 0 0 1 3-3z" fill="${N}"/><circle cx="18" cy="23" r="2" fill="${C}"/><circle cx="24" cy="23" r="2" fill="${C}"/><circle cx="30" cy="23" r="2" fill="${C}"/>`,
  seguranca: `<path d="M24 10l12 4v9c0 8-5 13-12 16-7-3-12-8-12-16v-9z" fill="${N}"/><path d="M24 14v21c-5-2.5-8-6.5-8-12v-6z" fill="${B}"/>`,
  ambiente: `<path d="M13 35c0-14 9-22 23-23-1 14-9 23-23 23z" fill="${N}"/><path d="M15 33c5-7 10-11 17-16" stroke="${C}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  federacao: `<circle cx="24" cy="14" r="5" fill="${N}"/><circle cx="14" cy="32" r="5" fill="${B}"/><circle cx="34" cy="32" r="5" fill="${B}"/><path d="M24 19l-8 9M24 19l8 9M19 32h10" stroke="${N}" stroke-width="2.2"/>`,
  mundo: `<circle cx="24" cy="24" r="12" fill="${B}"/><path d="M12 24h24M24 12c-6 6-6 18 0 24M24 12c6 6 6 18 0 24" stroke="${C}" stroke-width="1.8" fill="none"/><circle cx="24" cy="24" r="12" stroke="${N}" stroke-width="2.4" fill="none"/>`,
  religiao: `<rect x="19" y="22" width="10" height="15" rx="2" fill="${N}"/><path d="M24 9c4 5 5 8 0 12-5-4-4-7 0-12z" fill="${B}"/><path d="M24 14c2 3 2 4.5 0 6-2-1.5-2-3 0-6z" fill="${C}"/>`,
  mudanca: `<path d="M14 22a10 10 0 0 1 18-5" stroke="${N}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M34 11v8h-8z" fill="${N}"/><path d="M34 26a10 10 0 0 1-18 5" stroke="${B}" stroke-width="3" fill="none" stroke-linecap="round"/><path d="M14 37v-8h8z" fill="${B}"/>`,
  decisao: `<rect x="12" y="22" width="24" height="15" rx="2" fill="${N}"/><rect x="18" y="22" width="12" height="2.5" fill="${C}"/><path d="M19 10h10v13H19z" fill="${C}"/><path d="M21.5 16l2 2 3.5-4" stroke="${B}" stroke-width="2" fill="none"/>`,
  orcamento: `<rect x="14" y="10" width="20" height="28" rx="3" fill="${N}"/><rect x="17" y="13" width="14" height="7" rx="1" fill="${C}"/>${[0, 1, 2].flatMap((l) => [0, 1, 2].map((c) => `<rect x="${17 + c * 5}" y="${23 + l * 5}" width="3.6" height="3.4" rx="0.8" fill="${l === 2 && c === 2 ? "#ffcf4a" : B}"/>`)).join("")}`,

  // Atalhos do Monte a sua
  "quad-ep": quadrantes(2), "quad-ec": quadrantes(0), "quad-dp": quadrantes(3), "quad-dc": quadrantes(1),
  centro: `${quadrantes(-1)}<circle cx="24" cy="24" r="4.5" fill="${N}"/>`,
  extremos: `<rect x="11" y="22.5" width="26" height="3" rx="1.5" fill="${C}"/><circle cx="13" cy="24" r="4.5" fill="${N}"/><circle cx="35" cy="24" r="4.5" fill="${N}"/>`,
  "dir-direta": `${pessoa(15, 20, B, 0.8)}${pessoa(24, 18, N, 0.9)}${pessoa(33, 20, B, 0.8)}<path d="M24 9v5" stroke="${N}" stroke-width="2.5" stroke-linecap="round"/>`,
  "dir-repr": `${pessoa(24, 13, N)}<path d="M14 28h20l-3 9H17z" fill="${B}"/><rect x="13" y="26" width="22" height="3" rx="1" fill="${N}"/>`,
  tecnocracia: `<path d="M24 13l14 6-14 6-14-6z" fill="${N}"/><path d="M16 22v6c0 3 4 5 8 5s8-2 8-5v-6l-8 3.5z" fill="${B}"/><path d="M36 20v8" stroke="${N}" stroke-width="2"/><circle cx="36" cy="29" r="1.8" fill="${N}"/>`,
  "tecnocracia-area": `<path d="M20 11l10 4.3-10 4.3-10-4.3z" fill="${N}"/><path d="M14 17.5v4c0 2 3 3.5 6 3.5s6-1.5 6-3.5v-4l-6 2.6z" fill="${B}"/><circle cx="31" cy="31" r="6" fill="${N}"/><circle cx="31" cy="31" r="2.4" fill="${C}"/><path d="M31 22.5v3M31 36.5v3M22.5 31h3M36.5 31h3" stroke="${N}" stroke-width="2.6"/>`,
  epistocracia: `<circle cx="24" cy="21" r="9" fill="${C}" stroke="${N}" stroke-width="2.4"/><rect x="20" y="30" width="8" height="6" rx="1.5" fill="${N}"/><path d="M21 21l2 3 2-5 2 4" stroke="${B}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  consenso: `<circle cx="24" cy="24" r="12" fill="${C}"/><path d="M24 24V12a12 12 0 1 1-10.4 18z" fill="${N}"/>`,
  federativo: `<path d="M11 15l9-3 8 3 9-3v21l-9 3-8-3-9 3z" fill="${C}"/><path d="M20 12v21M28 15v21" stroke="${B}" stroke-width="1.6"/><path d="M11 15l9-3v21l-9 3z" fill="${N}"/>`,
  jovens: texto("16–29", 11.5),
  "60mais": texto("60+", 15),
  pobres: `<rect x="11" y="17" width="26" height="17" rx="3" fill="${N}"/><rect x="28" y="22" width="9" height="7" rx="2" fill="${B}"/><rect x="14" y="29" width="4" height="2.5" rx="1" fill="${C}"/>`,
  ricos: `<rect x="11" y="17" width="26" height="17" rx="3" fill="${N}"/><rect x="28" y="22" width="9" height="7" rx="2" fill="${B}"/><rect x="14" y="22" width="11" height="2.5" rx="1" fill="${C}"/><rect x="14" y="26" width="11" height="2.5" rx="1" fill="${C}"/><rect x="14" y="30" width="11" height="2.5" rx="1" fill="${C}"/>`,

  // Indicadores da simulação
  renda_media: `<rect x="9" y="16" width="30" height="17" rx="2.5" fill="${N}"/><circle cx="24" cy="24.5" r="5" fill="${C}"/><circle cx="13.5" cy="20.5" r="1.6" fill="${B}"/><circle cx="34.5" cy="28.5" r="1.6" fill="${B}"/>`,
  desemprego: `<rect x="11" y="17" width="26" height="18" rx="3" fill="${N}"/><path d="M19 17v-3a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v3" stroke="${N}" stroke-width="2.4" fill="none"/><rect x="11" y="24" width="26" height="2.4" fill="${B}"/><rect x="22" y="22.5" width="4" height="5" rx="1" fill="${C}"/>`,
  inflacao: `<path d="M9 14h4l3 14h15l3-10H15" stroke="${N}" stroke-width="2.6" fill="none" stroke-linejoin="round"/><circle cx="18" cy="33" r="2.4" fill="${N}"/><circle cx="29" cy="33" r="2.4" fill="${N}"/><path d="M33 13l5-5 5 5M38 8v9" stroke="${B}" stroke-width="2.6" fill="none" stroke-linecap="round" transform="translate(-4 2)"/>`,
  desigualdade: `<rect x="11" y="31" width="6" height="6" rx="1" fill="${B}"/><rect x="19" y="27" width="6" height="10" rx="1" fill="${B}"/><rect x="27" y="11" width="10" height="26" rx="1" fill="${N}"/>`,
  divida_publica: `<path d="M13 22c0-6 5-9 11-9s11 3 11 9c0 4-2 7-5 9v4h-4v-2.5h-4V35h-4v-4c-3-2-5-5-5-9z" fill="${N}"/><rect x="20" y="13.5" width="8" height="2.5" rx="1" fill="${C}"/><circle cx="29.5" cy="20" r="1.6" fill="${C}"/><path d="M35 21h3" stroke="${N}" stroke-width="2.6" stroke-linecap="round"/>`,
  servicos_publicos: `<rect x="12" y="12" width="24" height="24" rx="4" fill="${C}"/><path d="M21 16h6v5h5v6h-5v5h-6v-5h-5v-6h5z" fill="${N}"/>`,
  carga_tributaria: `<path d="M14 10h14l7 7v21H14z" fill="${C}"/><path d="M28 10v7h7" fill="${B}"/><circle cx="20" cy="22" r="2.6" fill="${N}"/><circle cx="29" cy="32" r="2.6" fill="${N}"/><path d="M30 20L19 34" stroke="${N}" stroke-width="2.4" stroke-linecap="round"/>`,
  produtividade: `<circle cx="24" cy="24" r="8" fill="${N}"/><circle cx="24" cy="24" r="3.2" fill="#ffcf4a"/>${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<rect x="22" y="11" width="4" height="5" rx="1" fill="${N}" transform="rotate(${a} 24 24)"/>`).join("")}`,
  burocracia: `<rect x="10" y="17" width="18" height="21" rx="2" fill="${B}"/><rect x="13" y="13" width="18" height="21" rx="2" fill="${C}" stroke="${N}" stroke-width="1.6"/><circle cx="33" cy="31" r="7.5" fill="${N}"/><path d="M33 27v4.5l3 2" stroke="${C}" stroke-width="2" fill="none" stroke-linecap="round"/>`,
  idh: `<rect x="10" y="29" width="7" height="8" rx="1" fill="${B}"/><rect x="20" y="24" width="7" height="13" rx="1" fill="${B}"/><rect x="30" y="18" width="7" height="19" rx="1" fill="${N}"/><circle cx="33.5" cy="12" r="3.2" fill="${N}"/><path d="M11 25l9-6 6 3 9-8" stroke="${N}" stroke-width="2.2" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`,
  saneamento: `<rect x="9" y="14" width="18" height="7" rx="2" fill="${N}"/><rect x="21" y="14" width="7" height="16" rx="2" fill="${N}"/><rect x="7" y="12" width="4" height="11" rx="1" fill="${B}"/><path d="M24.5 32c-3 4-4.5 6.2-4.5 7.8a4.5 4.5 0 0 0 9 0c0-1.6-1.5-3.8-4.5-7.8z" fill="${C}" stroke="${N}" stroke-width="1.6"/><path d="M33 20h6" stroke="${B}" stroke-width="2.4" stroke-linecap="round"/>`,
  educacao: `<path d="M24 12L6 20l18 8 18-8z" fill="${N}"/><path d="M13 24v7c0 3 5 5.5 11 5.5S35 34 35 31v-7l-11 5z" fill="${B}"/><path d="M40 20v10" stroke="${N}" stroke-width="2.2" stroke-linecap="round"/><circle cx="40" cy="32" r="2" fill="${N}"/>`,
  mortalidade_infantil: `<circle cx="24" cy="17" r="7" fill="${C}" stroke="${N}" stroke-width="2"/><circle cx="21.5" cy="16.5" r="1.1" fill="${N}"/><circle cx="26.5" cy="16.5" r="1.1" fill="${N}"/><path d="M21.5 20c1.5 1.2 3.5 1.2 5 0" stroke="${N}" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="M13 38c0-7 5-12 11-12s11 5 11 12z" fill="${B}"/><path d="M24 29c-2-2.5-6-1-4.5 2.2L24 35l4.5-3.8C30 28 26 26.5 24 29z" fill="${C}"/>`,

  // Abas de sociedade
  indireta: `<path d="M10 20l14-8 14 8z" fill="${N}"/><rect x="12" y="34" width="24" height="3" fill="${N}"/>${[15, 21, 27, 33].map((x) => `<rect x="${x - 1.5}" y="21" width="3" height="12" fill="${B}"/>`).join("")}`,
  direta: `${pessoa(14, 22, B, 0.75)}${pessoa(24, 22, N, 0.75)}${pessoa(34, 22, B, 0.75)}<path d="M14 15v-4M24 15v-4M34 15v-4" stroke="${N}" stroke-width="2.2" stroke-linecap="round"/>`,
  ponderada: `${pessoa(16, 20, B, 0.7)}${pessoa(30, 15, N, 1.25)}`,
  direta_reponderada: `${pessoa(17, 18, N, 0.8)}${pessoa(31, 18, B, 0.8)}<path d="M12 37h24" stroke="${N}" stroke-width="2.4"/><path d="M24 31v6" stroke="${N}" stroke-width="2.4"/><path d="M18 33h12" stroke="${C}" stroke-width="2" stroke-linecap="round"/>`,
  sua: `<path d="M14 34l2.5-8L31 11.5l5.5 5.5L22 31.5z" fill="${N}"/><path d="M28.5 14l5.5 5.5" stroke="${C}" stroke-width="2"/><path d="M14 34l2.5-8 5.5 5.5z" fill="${B}"/>`,
};

// Indicadores com o mesmo tema de um eixo usam o mesmo ícone.
DESENHOS.meio_ambiente = DESENHOS.ambiente;

export const IDS_ICONES = Object.keys(DESENHOS);

/** SVG do ícone `id` no tamanho pedido, ou "" se não houver desenho para ele. */
export function icone(id: string, tamanho = 28): string {
  const d = DESENHOS[id];
  return d ? `<svg class="icone" width="${tamanho}" height="${tamanho}" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="24" fill="#ffcf4a"/>${d}</svg>` : "";
}

/** O ícone como elemento, para pôr antes de um rótulo; null se não houver desenho. */
export function iconeEl(id: string, tamanho = 28): Element | null {
  const svg = icone(id, tamanho);
  if (!svg) return null;
  const t = document.createElement("template");
  t.innerHTML = svg;
  return t.content.firstElementChild;
}
