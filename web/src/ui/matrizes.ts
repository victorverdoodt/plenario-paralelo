// Teste de matrizes (raciocínio) dentro do passo a passo. As respostas ficam só neste navegador (localStorage);
// para votar, só a faixa (inicial, intermediária ou avançada) vai para o servidor, com o consentimento (ADR-9).
import { ITENS, VERSAO_MATRIZES, acertos, gerarItem, faixaRaciocinio, type Celula, type FaixaRaciocinio } from "../sim/matrizes";

const CHAVE = `plenario.matrizes.v${VERSAO_MATRIZES}`;
const NS = "http://www.w3.org/2000/svg";
/** Quadro de exemplo, fora dos 12 que contam. */
const EXEMPLO = gerarItem(0, 1, 7);

interface Salvo { respostas: (number | null)[]; atual: number; concluido?: string }

function ler(): Salvo | null {
  try { return JSON.parse(localStorage.getItem(CHAVE) ?? "null"); } catch { return null; }
}
function gravar(s: Salvo | null) {
  try { if (s) localStorage.setItem(CHAVE, JSON.stringify(s)); else localStorage.removeItem(CHAVE); } catch { /* modo privado */ }
}

/** Faixa do teste já feito neste navegador, ou null. */
export function lerFaixaRaciocinio(): FaixaRaciocinio | null {
  const s = ler();
  return s?.concluido ? faixaRaciocinio(acertos(s.respostas)) : null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function svg<K extends keyof SVGElementTagNameMap>(tag: K, at: Record<string, string | number>): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(at)) e.setAttribute(k, String(v));
  return e;
}

/** Hachura usada no preenchimento "listrado"; criada uma vez para a página toda. */
function garantirHachura() {
  if (document.getElementById("hachura-matriz")) return;
  const s = svg("svg", { width: 0, height: 0, "aria-hidden": "true" });
  s.style.position = "absolute";
  const p = svg("pattern", { id: "hachura-matriz", width: 6, height: 6, patternUnits: "userSpaceOnUse", patternTransform: "rotate(45)" });
  p.append(svg("rect", { width: 6, height: 6, fill: "#fff" }), svg("line", { x1: 0, y1: 0, x2: 0, y2: 6, stroke: "#1f3a5f", "stroke-width": 2.4 }));
  const defs = svg("defs", {});
  defs.append(p);
  s.append(defs);
  document.body.append(s);
}

const POSICOES: Record<1 | 2 | 3, [number, number][]> = {
  1: [[50, 50]],
  2: [[29, 50], [71, 50]],
  3: [[50, 28], [28, 70], [72, 70]],
};
const RAIOS = [8, 12.5, 17];

export function desenharCelula(c: Celula): SVGSVGElement {
  garantirHachura();
  const s = svg("svg", { viewBox: "0 0 100 100", "aria-hidden": "true" });
  const r = RAIOS[c.tamanho];
  const fill = c.preenchimento === "cheio" ? "#1f3a5f" : c.preenchimento === "listrado" ? "url(#hachura-matriz)" : "#fff";
  const estilo = { fill, stroke: "#1f3a5f", "stroke-width": 2.5, "stroke-linejoin": "round" };
  for (const [x, y] of POSICOES[c.quantidade]) {
    if (c.forma === "circulo") s.append(svg("circle", { cx: x, cy: y, r, ...estilo }));
    else if (c.forma === "quadrado") { const l = r * 1.7; s.append(svg("rect", { x: x - l / 2, y: y - l / 2, width: l, height: l, ...estilo })); }
    else if (c.forma === "triangulo") {
      const h = r * 1.15;
      s.append(svg("polygon", { points: `${x},${y - h} ${x + h},${y + h * 0.8} ${x - h},${y + h * 0.8}`, ...estilo }));
    } else s.append(svg("polygon", { points: `${x},${y - r * 1.2} ${x + r},${y} ${x},${y + r * 1.2} ${x - r},${y}`, ...estilo }));
  }
  return s;
}

/** Desenha o teste dentro de um contêiner e avisa quando a pessoa termina. */
export class TesteMatrizes {
  private s: Salvo = ler() ?? { respostas: ITENS.map(() => null), atual: 0 };
  private teclado = (e: KeyboardEvent) => {
    const n = Number(e.key);
    if (this.caixa.isConnected && this.caixa.querySelector(".matriz") && n >= 1 && n <= 8) this.responder(n - 1);
  };
  private caixa = el("div", "teste-matrizes");

  constructor(private aoMudar: () => void) {
    document.addEventListener("keydown", this.teclado);
  }

  get concluido() { return Boolean(this.s.concluido); }

  desenhar(): HTMLElement {
    const c = this.caixa;
    c.replaceChildren();
    if (this.s.concluido) return this.resultado();
    if (this.s.atual === 0 && this.s.respostas.every((r) => r === null)) {
      c.append(
        el("p", "", "12 quadros com um padrão. Em cada um falta a figura de baixo à direita: escolha qual das 8 opções completa o padrão nas linhas e nas colunas."),
        el("p", "explica", "Começa fácil e fica difícil. Leva uns 8 minutos, sem cronômetro. Não é um teste de QI: é um teste curto, com itens nossos e abertos, que mede uma parte do raciocínio. Só a faixa sai daqui."),
      );
      const exemplo = el("div", "matriz exemplo");
      for (const cel of EXEMPLO.grade) { const d = el("div", "celula"); d.append(desenharCelula(cel)); exemplo.append(d); }
      exemplo.append(el("div", "celula falta", "?"));
      c.append(exemplo);
      const ir = el("button", "entrar", "Começar");
      ir.onclick = () => { this.s.atual = 0; this.s.respostas[0] = this.s.respostas[0] ?? null; gravar(this.s); this.item(); };
      c.append(ir);
      return c;
    }
    this.item();
    return c;
  }

  private item() {
    const c = this.caixa;
    c.replaceChildren();
    const i = this.s.atual;
    const it = ITENS[i];
    const topo = el("div", "progresso-teste");
    topo.append(el("span", "", `Quadro ${i + 1} de ${ITENS.length}`));
    const barra = el("div", "barra");
    const cheio = el("i");
    cheio.style.width = `${((i + 1) / ITENS.length) * 100}%`;
    barra.append(cheio);
    topo.append(barra);
    c.append(topo);

    const grade = el("div", "matriz");
    grade.setAttribute("role", "img");
    grade.setAttribute("aria-label", `Quadro ${i + 1}: grade de 3 por 3 com a última figura faltando`);
    for (const cel of it.grade) { const d = el("div", "celula"); d.append(desenharCelula(cel)); grade.append(d); }
    grade.append(el("div", "celula falta", "?"));
    c.append(grade);

    const ops = el("div", "opcoes-matriz");
    it.opcoes.forEach((o, k) => {
      const b = el("button", "opcao-matriz" + (this.s.respostas[i] === k ? " marcada" : ""));
      b.setAttribute("aria-label", `Opção ${k + 1}`);
      b.append(desenharCelula(o), el("span", "", String(k + 1)));
      b.onclick = () => this.responder(k);
      ops.append(b);
    });
    c.append(ops);

    const pe = el("div", "pe");
    const voltar = el("button", "link", "← Quadro anterior");
    voltar.disabled = i === 0;
    voltar.onclick = () => { this.s.atual = Math.max(0, i - 1); gravar(this.s); this.item(); };
    pe.append(voltar, el("span", "explica", "Dica: as teclas 1 a 8 também escolhem."));
    c.append(pe);
  }

  private responder(k: number) {
    const i = this.s.atual;
    this.s.respostas[i] = k;
    if (i + 1 < ITENS.length) this.s.atual = i + 1;
    else this.s.concluido = new Date().toISOString().slice(0, 10);
    gravar(this.s);
    if (this.s.concluido) { this.desenhar(); this.aoMudar(); } else this.item();
  }

  private resultado(): HTMLElement {
    const c = this.caixa;
    const n = acertos(this.s.respostas);
    const f = faixaRaciocinio(n);
    const nome = { inicial: "inicial", intermediaria: "intermediária", avancada: "avançada" }[f];
    c.append(
      el("p", "", `Teste de matrizes feito: ${n} de ${ITENS.length}. Faixa ${nome}.`),
      el("p", "explica", "Só a faixa vai junto com o perfil, nunca as respostas nem os acertos. Na sociedade ponderada ela muda o peso do voto; nas outras, não muda nada."),
    );
    const refazer = el("button", "link", "Refazer o teste de matrizes");
    refazer.onclick = () => { this.s = { respostas: ITENS.map(() => null), atual: 0 }; gravar(null); this.desenhar(); this.aoMudar(); };
    c.append(refazer);
    return c;
  }
}
