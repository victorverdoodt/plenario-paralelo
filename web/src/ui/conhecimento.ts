// Teste de conhecimento político dentro do passo a passo. Respostas só neste navegador; só a faixa vai ao servidor.
import { PERGUNTAS, VERSAO_CONHECIMENTO, acertosConhecimento, faixaConhecimento, type FaixaConhecimento } from "../sim/conhecimento";

const CHAVE = `plenario.conhecimento.v${VERSAO_CONHECIMENTO}`;
interface Salvo { respostas: (number | null)[]; atual: number; concluido?: string }

function ler(): Salvo | null {
  try { return JSON.parse(localStorage.getItem(CHAVE) ?? "null"); } catch { return null; }
}
function gravar(s: Salvo | null) {
  try { if (s) localStorage.setItem(CHAVE, JSON.stringify(s)); else localStorage.removeItem(CHAVE); } catch { /* modo privado */ }
}
export function lerFaixaConhecimento(): FaixaConhecimento | null {
  const s = ler();
  return s?.concluido ? faixaConhecimento(acertosConhecimento(s.respostas)) : null;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

export class TesteConhecimento {
  private s: Salvo = ler() ?? { respostas: PERGUNTAS.map(() => null), atual: 0 };
  private caixa = el("div", "teste-conhecimento");

  constructor(private aoMudar: () => void) {
    document.addEventListener("keydown", (e) => {
      const n = Number(e.key);
      if (this.caixa.isConnected && this.caixa.querySelector(".pergunta-conhecimento") && n >= 1 && n <= 4) this.responder(n - 1);
    });
  }

  desenhar(): HTMLElement {
    const c = this.caixa;
    c.replaceChildren();
    if (this.s.concluido) return this.resultado();
    if (this.s.atual === 0 && this.s.respostas.every((r) => r === null) && !c.dataset.comecou) {
      c.append(
        el("p", "", "12 perguntas sobre as regras do jogo: Congresso, Constituição, orçamento e impostos. Nada de nomes, partidos ou notícias."),
        el("p", "explica", "Uns 4 minutos. Responda sem pesquisar: o que importa é o que você já sabe. Só a faixa sai daqui."),
      );
      const ir = el("button", "entrar", "Começar");
      ir.onclick = () => { c.dataset.comecou = "1"; this.pergunta(); };
      c.append(ir);
      return c;
    }
    this.pergunta();
    return c;
  }

  private pergunta() {
    const c = this.caixa;
    c.replaceChildren();
    const i = this.s.atual;
    const p = PERGUNTAS[i];
    const topo = el("div", "progresso-teste");
    topo.append(el("span", "", `Pergunta ${i + 1} de ${PERGUNTAS.length}`));
    const barra = el("div", "barra");
    const cheio = el("i");
    cheio.style.width = `${((i + 1) / PERGUNTAS.length) * 100}%`;
    barra.append(cheio);
    topo.append(barra);
    c.append(topo, el("p", "pergunta-conhecimento", p.texto));
    const ops = el("div", "opcoes-conhecimento");
    p.opcoes.forEach((o, k) => {
      const b = el("button", "opcao-conhecimento" + (this.s.respostas[i] === k ? " marcada" : ""));
      b.append(el("span", "", String(k + 1)), document.createTextNode(o));
      b.onclick = () => this.responder(k);
      ops.append(b);
    });
    c.append(ops);
    const voltar = el("button", "link", "← Pergunta anterior");
    voltar.disabled = i === 0;
    voltar.onclick = () => { this.s.atual = Math.max(0, i - 1); gravar(this.s); this.pergunta(); };
    c.append(voltar);
  }

  private responder(k: number) {
    const i = this.s.atual;
    this.s.respostas[i] = k;
    if (i + 1 < PERGUNTAS.length) this.s.atual = i + 1;
    else this.s.concluido = new Date().toISOString().slice(0, 10);
    gravar(this.s);
    if (this.s.concluido) { this.desenhar(); this.aoMudar(); } else this.pergunta();
  }

  private resultado(): HTMLElement {
    const c = this.caixa;
    const n = acertosConhecimento(this.s.respostas);
    const nome = { inicial: "inicial", intermediaria: "intermediária", avancada: "avançada" }[faixaConhecimento(n)];
    c.append(el("p", "", `Teste de conhecimento feito: ${n} de ${PERGUNTAS.length}. Faixa ${nome}.`));
    // Depois de terminar, mostra o gabarito com a fonte: o teste também ensina.
    const lista = el("ol", "gabarito");
    PERGUNTAS.forEach((p, i) => {
      const ok = this.s.respostas[i] === p.certa;
      const li = el("li", ok ? "certa" : "errada");
      li.append(el("b", "", (ok ? "✓ " : "✗ ") + p.texto), el("span", "", ` ${p.opcoes[p.certa]} (${p.fonte})`));
      lista.append(li);
    });
    const det = el("details");
    det.append(el("summary", "", "Ver o gabarito com as fontes"), lista);
    const refazer = el("button", "link", "Refazer o teste de conhecimento");
    refazer.onclick = () => { this.s = { respostas: PERGUNTAS.map(() => null), atual: 0 }; gravar(null); delete c.dataset.comecou; this.desenhar(); this.aoMudar(); };
    c.append(el("p", "explica", "Só a faixa vai com o perfil. Na sociedade ponderada ela muda o peso do voto."), det, refazer);
    return c;
  }
}
