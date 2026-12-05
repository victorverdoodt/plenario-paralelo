// Cards para compartilhar (resultado do teste e voto). A imagem é desenhada neste navegador; nada vai ao servidor.
// O link do card não leva dado pessoal: só a página do site (e, no voto, a proposição).

import { EIXOS } from "../sim/eixos";

const COR = { fundo: "#fdf6e3", marca: "#1f3a5f", destaque: "#ffcf4a", texto: "#1d2433", apagado: "#6b7280", trilho: "#e7e1cf" };
const FONTE = "Nunito Variable, Nunito, system-ui, sans-serif";

function tela(l: number, a: number) {
  const c = document.createElement("canvas");
  c.width = l; c.height = a;
  const g = c.getContext("2d")!;
  g.fillStyle = COR.fundo;
  g.fillRect(0, 0, l, a);
  return { c, g };
}

/** Quebra o texto em linhas que cabem na largura. */
function linhas(g: CanvasRenderingContext2D, texto: string, largura: number): string[] {
  const out: string[] = [];
  let atual = "";
  for (const p of texto.split(/\s+/)) {
    const t = atual ? atual + " " + p : p;
    if (g.measureText(t).width > largura && atual) { out.push(atual); atual = p; } else atual = t;
  }
  if (atual) out.push(atual);
  return out;
}

function rodape(g: CanvasRenderingContext2D, l: number, a: number) {
  g.fillStyle = COR.marca;
  g.fillRect(0, a - 110, l, 110);
  g.fillStyle = "#fff";
  g.font = `800 40px ${FONTE}`;
  g.fillText("Plenário Paralelo", 64, a - 45);
  g.fillStyle = COR.destaque;
  g.font = `600 30px ${FONTE}`;
  const site = location.host;
  g.fillText(site, l - 64 - g.measureText(site).width, a - 47);
}

/** Card do teste de 12 eixos: ideologia mais próxima, método e as 12 réguas. */
export function cardResultado(p: Record<string, number | null>, ideologia: string | null, metodo: string | null, figura: string | null = null): HTMLCanvasElement {
  const L = 1080, A = 1350;
  const { c, g } = tela(L, A);
  g.fillStyle = COR.apagado;
  g.font = `700 34px ${FONTE}`;
  g.fillText("MEU RESULTADO NO TESTE DE 12 EIXOS", 64, 100);
  g.fillStyle = COR.texto;
  g.font = `800 68px ${FONTE}`;
  let y = 190;
  for (const ln of linhas(g, ideologia ?? "Meu perfil político", L - 128)) { g.fillText(ln, 64, y); y += 78; }
  if (metodo) {
    g.fillStyle = COR.marca;
    g.font = `600 36px ${FONTE}`;
    g.fillText(`Como decidir: ${metodo}`, 64, y);
    y += 30;
  }
  if (figura) {
    y += metodo ? 22 : 0;
    g.fillStyle = COR.apagado;
    g.font = `500 32px ${FONTE}`;
    g.fillText(`Respostas parecidas com as de ${figura}`, 64, y);
    y += 30;
  }
  y += 40;
  const x0 = 330, x1 = L - 64, passo = (A - 150 - y) / EIXOS.length;
  for (const e of EIXOS) {
    const v = p[e.id];
    const cy = y + passo / 2;
    g.fillStyle = COR.texto;
    g.font = `700 30px ${FONTE}`;
    g.fillText(e.nome, 64, cy - 4);
    g.fillStyle = COR.apagado;
    g.font = `400 22px ${FONTE}`;
    g.fillText(`${e.polos[0]} ↔ ${e.polos[1]}`, 64, cy + 26);
    g.fillStyle = COR.trilho;
    g.beginPath(); g.roundRect(x0, cy - 9, x1 - x0, 18, 9); g.fill();
    if (v !== null && v !== undefined) {
      const px = x0 + ((v + 1) / 2) * (x1 - x0);
      g.fillStyle = COR.destaque;
      g.beginPath(); g.arc(px, cy, 20, 0, Math.PI * 2); g.fill();
      g.fillStyle = COR.marca;
      g.beginPath(); g.arc(px, cy, 12, 0, Math.PI * 2); g.fill();
    }
    y += passo;
  }
  rodape(g, L, A);
  return c;
}

/** Card do voto: "Votei SIM no PL X". */
export function cardVoto(voto: string, sigla: string, titulo: string, situacao: string): HTMLCanvasElement {
  const L = 1080, A = 1080;
  const { c, g } = tela(L, A);
  g.fillStyle = COR.apagado;
  g.font = `700 34px ${FONTE}`;
  g.fillText("EU VOTEI ANTES DOS DEPUTADOS", 64, 110);
  g.fillStyle = COR.texto;
  g.font = `800 96px ${FONTE}`;
  g.fillText(voto, 64, 240);
  g.fillStyle = COR.marca;
  g.font = `800 54px ${FONTE}`;
  g.fillText(sigla, 64, 330);
  g.fillStyle = COR.texto;
  g.font = `500 42px ${FONTE}`;
  let y = 420;
  for (const ln of linhas(g, titulo, L - 128).slice(0, 6)) { g.fillText(ln, 64, y); y += 56; }
  g.fillStyle = COR.apagado;
  g.font = `600 36px ${FONTE}`;
  g.fillText(situacao, 64, A - 220);
  g.fillStyle = COR.texto;
  g.font = `800 44px ${FONTE}`;
  g.fillText("E você, votaria como?", 64, A - 160);
  rodape(g, L, A);
  return c;
}

/**
 * Compartilha pelo menu do celular (com a imagem, quando o navegador aceita arquivo). Sem esse menu, baixa a imagem
 * e copia o texto com o link. Devolve uma frase curta para mostrar à pessoa.
 */
export async function compartilhar(o: { texto: string; url: string; imagem?: HTMLCanvasElement; arquivo: string }): Promise<string> {
  const blob = o.imagem ? await new Promise<Blob | null>((ok) => o.imagem!.toBlob(ok, "image/png")) : null;
  const file = blob ? new File([blob], o.arquivo, { type: "image/png" }) : null;
  try {
    if (file && navigator.canShare?.({ files: [file] })) { await navigator.share({ files: [file], text: `${o.texto} ${o.url}` }); return ""; }
    if (navigator.share) { await navigator.share({ text: o.texto, url: o.url }); return ""; }
  } catch (e) {
    if ((e as Error).name === "AbortError") return "";
  }
  if (blob) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = o.arquivo;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  try { await navigator.clipboard.writeText(`${o.texto} ${o.url}`); return blob ? "Imagem baixada e texto com o link copiado." : "Texto com o link copiado."; }
  catch { return blob ? "Imagem baixada." : o.url; }
}
