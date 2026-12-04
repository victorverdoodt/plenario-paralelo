// Teste de 12 eixos no site. As respostas ficam só neste navegador (localStorage). Para votar, só a faixa de cada
// eixo (ex. "centro") vai para o servidor, e só com o consentimento da pessoa (ui/perfil.ts, ADR-9).

import { AFIRMACOES, EIXOS, ORDEM, pontuar, type Resposta } from "../sim/eixos";

const CHAVE = "plenario.teste12.v1";

interface Salvo { respostas: Resposta[]; atual: number; concluido?: string }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

export function lerResultado(): Record<string, number> | null {
  const s = ler();
  if (!s?.concluido) return null;
  const p = pontuar(s.respostas);
  const r = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== null)) as Record<string, number>;
  return Object.keys(r).length ? r : null;
}

function ler(): Salvo | null {
  try { return JSON.parse(localStorage.getItem(CHAVE) ?? "null"); } catch { return null; }
}
function gravar(s: Salvo | null) {
  try { if (s) localStorage.setItem(CHAVE, JSON.stringify(s)); else localStorage.removeItem(CHAVE); } catch { /* modo privado */ }
}

const OPCOES: [Exclude<Resposta, null>, string][] = [
  [2, "Concordo totalmente"], [1, "Concordo"], [0, "Nem concordo nem discordo"], [-1, "Discordo"], [-2, "Discordo totalmente"],
];

export class Teste {
  private raiz = el("div", "modal teste");
  private fundo = el("div", "fundo");
  private s: Salvo = ler() ?? { respostas: AFIRMACOES.map(() => null), atual: 0 };
  /** Chamado quando a pessoa termina o teste (o perfil para votar continua daí). */
  aoConcluir: (() => void) | null = null;

  constructor(private comoVoce: (alvo: Record<string, number>) => void) {
    this.raiz.setAttribute("role", "dialog");
    this.raiz.setAttribute("aria-modal", "true");
    this.raiz.setAttribute("aria-label", "Teste de 12 eixos");
    this.fundo.onclick = () => this.fechar();
    document.body.append(this.fundo, this.raiz);
    document.addEventListener("keydown", (e) => {
      if (!this.raiz.classList.contains("aberta")) return;
      if (e.key === "Escape") this.fechar();
      const n = Number(e.key);
      if (this.raiz.querySelector(".pergunta") && n >= 1 && n <= 5) this.responder(OPCOES[n - 1][0]);
    });
  }

  abrir() {
    this.raiz.classList.add("aberta");
    this.fundo.classList.add("aberta");
    if (this.s.concluido) this.resultado();
    else if (this.s.atual > 0) this.pergunta();
    else this.inicio();
  }

  fechar() { this.raiz.classList.remove("aberta"); this.fundo.classList.remove("aberta"); }

  private cabecalho(titulo: string) {
    const cab = el("header");
    cab.append(el("h3", "", titulo));
    const x = el("button", "fechar", "×");
    x.setAttribute("aria-label", "Fechar");
    x.onclick = () => this.fechar();
    cab.append(x);
    return cab;
  }

  private inicio() {
    const r = this.raiz;
    r.replaceChildren(this.cabecalho("Teste de 12 eixos"));
    r.append(
      el("p", "", "São 60 afirmações sobre temas do Brasil, cerca de 8 minutos. Para cada uma, diga o quanto concorda. O resultado mostra onde você fica em 12 eixos, de economia a quem deve decidir."),
      el("p", "explica", "Nenhum polo é o certo, e os nomes dos polos não dão nota a ninguém. As respostas ficam só neste navegador: nada é enviado ao servidor, nem com login."),
    );
    const ir = el("button", "primario", "Começar");
    ir.onclick = () => this.pergunta();
    r.append(ir);
    ir.focus();
  }

  private pergunta() {
    const k = this.s.atual;
    if (k >= ORDEM.length) { this.concluir(); return; }
    const a = AFIRMACOES[ORDEM[k]];
    const r = this.raiz;
    r.replaceChildren(this.cabecalho("Teste de 12 eixos"));
    const prog = el("div", "progresso");
    const barra = el("i");
    barra.style.width = `${(k / ORDEM.length) * 100}%`;
    prog.append(barra);
    r.append(prog, el("p", "contador", `${k + 1} de ${ORDEM.length}`));
    const q = el("div", "pergunta");
    q.append(el("p", "afirmacao", a.texto));
    const ops = el("div", "opcoes");
    OPCOES.forEach(([v, rot], i) => {
      const b = el("button", "opcao" + (this.s.respostas[ORDEM[k]] === v ? " marcada" : ""));
      b.append(el("kbd", "", String(i + 1)), document.createTextNode(rot));
      b.onclick = () => this.responder(v);
      ops.append(b);
    });
    q.append(ops);
    r.append(q);
    const pe = el("div", "pe");
    const voltar = el("button", "link", "← Voltar");
    voltar.disabled = k === 0;
    voltar.onclick = () => { this.s.atual = Math.max(0, k - 1); gravar(this.s); this.pergunta(); };
    const pular = el("button", "link", "Não sei / prefiro não responder");
    pular.onclick = () => this.responder(null);
    pe.append(voltar, pular);
    r.append(pe);
  }

  private responder(v: Resposta) {
    this.s.respostas[ORDEM[this.s.atual]] = v;
    this.s.atual++;
    gravar(this.s);
    this.pergunta();
  }

  private concluir() {
    this.s.concluido = new Date().toISOString().slice(0, 10);
    gravar(this.s);
    this.resultado();
    if (this.aoConcluir) { const f = this.aoConcluir; this.aoConcluir = null; this.fechar(); f(); }
  }

  private resultado() {
    const p = pontuar(this.s.respostas);
    const r = this.raiz;
    r.replaceChildren(this.cabecalho("Seu resultado"));
    r.append(el("p", "explica", "Cada barra vai de um polo ao outro. O ponto marca onde você ficou; eixos com menos de 3 respostas ficam em branco."));
    const lista = el("div", "eixos");
    for (const e of EIXOS) {
      const v = p[e.id];
      const linha = el("div", "eixo");
      linha.append(el("span", "nome", e.nome));
      const regua = el("div", "regua");
      regua.append(el("span", "polo", e.polos[0]));
      const trilho = el("div", "trilho");
      if (v !== null) {
        const ponto = el("i");
        ponto.style.left = `${((v + 1) / 2) * 100}%`;
        trilho.append(ponto);
        trilho.title = `${e.nome}: ${Math.round(v * 100)} (de −100 a +100)`;
      } else trilho.classList.add("vazio");
      regua.append(trilho, el("span", "polo", e.polos[1]));
      linha.append(regua);
      lista.append(linha);
    }
    r.append(lista);
    const alvo = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== null)) as Record<string, number>;
    const usar = el("button", "primario", "Ver o Brasil decidido por quem pensa como você");
    usar.disabled = Object.keys(alvo).length === 0;
    usar.onclick = () => { this.fechar(); this.comoVoce(alvo); };
    const acoes = el("div", "pe");
    const refazer = el("button", "link", "Refazer o teste");
    refazer.onclick = () => { this.s = { respostas: AFIRMACOES.map(() => null), atual: 0 }; gravar(this.s); this.pergunta(); };
    const apagar = el("button", "link", "Apagar minhas respostas");
    apagar.onclick = () => { gravar(null); this.s = { respostas: AFIRMACOES.map(() => null), atual: 0 }; this.inicio(); };
    acoes.append(refazer, apagar);
    r.append(usar, acoes);
  }
}
