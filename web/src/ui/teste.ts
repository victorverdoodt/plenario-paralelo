// Teste de 12 eixos no site. As respostas ficam só neste navegador (localStorage). Para votar, só a faixa de cada
// eixo (ex. "centro") vai para o servidor, e só com o consentimento da pessoa (ui/perfil.ts, ADR-9).

import { iconeEl } from "./icones";
import { AFIRMACOES, EIXOS, ORDEM, ORDEM_CURTO, ORDEM_RESTO, pontuar, type Resposta } from "../sim/eixos";
import { FIGURAS, IDEOLOGIAS, METODOS, comparar, maisProximos, type Afinidade, type Arquetipo, type Figura, type Metodo } from "../sim/ideologias";
import { cardResultado, compartilhar } from "./compartilhar";

const CHAVE = "plenario.teste12.v1";

/** curto: 36 afirmações; completo: 60; resto: as 24 que faltam a quem fez o curto. Salvo antigo, sem modo, é completo. */
type Modo = "curto" | "completo" | "resto";
interface Salvo { respostas: Resposta[]; atual: number; concluido?: string; modo?: Modo }

const ORDENS: Record<Modo, number[]> = { curto: ORDEM_CURTO, completo: ORDEM, resto: ORDEM_RESTO };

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

  constructor(private comoVoce: (alvo: Record<string, number>) => void, private verMetodo?: (m: Metodo) => void) {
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

  private get ordem() { return ORDENS[this.s.modo ?? "completo"]; }

  private comecar(modo: Modo) {
    this.s = { respostas: AFIRMACOES.map(() => null), atual: 0, modo };
    gravar(this.s);
    this.pergunta();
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
      el("p", "", "Afirmações sobre temas do Brasil: para cada uma, diga o quanto concorda. O resultado mostra onde você fica em 12 eixos, de economia a quem deve decidir."),
      el("p", "explica", "Nenhum polo é o certo, e os nomes dos polos não dão nota a ninguém. As respostas ficam só neste navegador: nada é enviado ao servidor, nem com login."),
    );
    const escolha = el("div", "escolha-teste");
    const opcao = (modo: Modo, titulo: string, detalhe: string) => {
      const b = el("button", "opcao-teste");
      b.append(el("strong", "", titulo), el("span", "", detalhe));
      b.onclick = () => this.comecar(modo);
      escolha.append(b);
    };
    opcao("curto", "Curto", "36 afirmações, cerca de 5 minutos. Dá a faixa de cada eixo; dá para completar depois.");
    opcao("completo", "Completo, mais preciso", "60 afirmações, cerca de 8 minutos. Cinco por eixo em vez de três: o resultado erra menos.");
    r.append(escolha);
  }

  private pergunta() {
    const k = this.s.atual, ordem = this.ordem;
    if (k >= ordem.length) { this.concluir(); return; }
    const a = AFIRMACOES[ordem[k]];
    const r = this.raiz;
    r.replaceChildren(this.cabecalho("Teste de 12 eixos"));
    const prog = el("div", "progresso");
    const barra = el("i");
    barra.style.width = `${((k + 1) / ordem.length) * 100}%`;
    prog.append(barra);
    r.append(prog, el("p", "contador", `${k + 1} de ${ordem.length}`));
    const q = el("div", "pergunta");
    q.append(el("p", "afirmacao", a.texto));
    const ops = el("div", "opcoes");
    OPCOES.forEach(([v, rot], i) => {
      const b = el("button", "opcao" + (this.s.respostas[ordem[k]] === v ? " marcada" : ""));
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
    this.s.respostas[this.ordem[this.s.atual]] = v;
    this.s.atual++;
    gravar(this.s);
    this.pergunta();
  }

  private concluir() {
    this.s.concluido = new Date().toISOString().slice(0, 10);
    if (this.s.modo === "resto") this.s.modo = "completo";
    gravar(this.s);
    this.resultado();
    if (this.aoConcluir) { const f = this.aoConcluir; this.aoConcluir = null; this.fechar(); f(); }
  }

  /** Card do topo: a ideologia mais perto, o jeito de decidir e a figura mais parecida, com o botão de compartilhar. */
  private destaque(ideo: Afinidade<Arquetipo>, metodo: Afinidade<Metodo> | undefined, fig: Afinidade<Figura> | undefined,
    comp: HTMLElement, msg: HTMLElement): HTMLElement {
    const card = el("section", "destaque");
    const topo = el("div", "destaque-topo");
    const titulo = el("div", "destaque-titulo");
    titulo.append(el("small", "", "Você fica mais perto de"), el("strong", "", ideo.item.nome), el("span", "pct", `${ideo.afinidade}% de afinidade`));
    topo.append(titulo);
    card.append(topo);
    const linhas = el("div", "destaque-linhas");
    if (metodo) {
      const m = el("div", "destaque-linha");
      const ic = iconeEl(metodo.item.atalho ?? (metodo.item.sociedade === "congresso" ? "indireta" : "direta"), 44);
      if (ic) m.append(ic);
      const t = el("span");
      t.append(el("small", "", "Seu jeito de decidir"), el("b", "", metodo.item.nome));
      m.append(t);
      linhas.append(m);
    }
    if (fig) {
      const f = el("div", "destaque-linha");
      const t = el("span");
      t.append(el("small", "", "Suas respostas lembram"), el("b", "", fig.item.nome));
      f.append(t);
      linhas.append(f);
      retratoDe(fig.item).then((r) => { if (r) f.prepend(r.img); });
    }
    card.append(linhas, comp, msg);
    return card;
  }

  private resultado() {
    const p = pontuar(this.s.respostas);
    const r = this.raiz;
    r.replaceChildren(this.cabecalho("Seu resultado"));
    // Ideologias e método mais próximos: arquétipos públicos em sim/ideologias.ts, conta feita aqui no navegador.
    const ideos = maisProximos(p, IDEOLOGIAS, 3);
    const [metodo] = maisProximos(p, METODOS, 1);
    const figs = maisProximos(p, FIGURAS, 3);
    const comp = el("button", "compartilhar", "Compartilhar meu resultado");
    const msgComp = el("p", "msg");
    comp.onclick = async () => {
      const nome = ideos[0]?.item.nome ?? null;
      msgComp.textContent = await compartilhar({
        imagem: cardResultado(p, nome, metodo?.item.nome ?? null, figs[0]?.item.nome ?? null), arquivo: "meu-resultado-12-eixos.png",
        texto: nome ? `Deu ${nome} no teste de 12 eixos do Plenário Paralelo. E você?` : "Fiz o teste de 12 eixos do Plenário Paralelo. E você?",
        url: `${location.origin}/#teste`,
      });
    };
    if (ideos.length) r.append(this.destaque(ideos[0], metodo, figs[0], comp, msgComp));
    r.append(el("p", "explica", "Cada barra vai de um polo ao outro. O ponto marca onde você ficou; eixos com menos de 3 respostas ficam em branco."));
    if (this.s.modo === "curto") r.append(el("p", "explica", "Você fez o teste curto, com 3 afirmações por eixo. Completando as outras 24, o resultado fica mais preciso."));
    const lista = el("div", "eixos");
    for (const e of EIXOS) {
      const v = p[e.id];
      const linha = el("div", "eixo");
      const nome = el("span", "nome", e.nome);
      const ic = iconeEl(e.id, 20);
      if (ic) nome.prepend(ic);
      linha.append(nome);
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

    if (ideos.length) {
      const bloco = el("div", "afinidades");
      bloco.append(el("h4", "", "Ideologias mais perto de você"));
      const ol = el("ol");
      for (const a of ideos) {
        const li = el("li");
        const topo = el("div", "afinidade-topo");
        topo.append(el("b", "", a.item.nome), el("span", "pct", `${a.afinidade}%`));
        li.append(topo, barraAfinidade(a.afinidade), el("span", "", a.item.descricao), pertoLonge(p, a.item));
        ol.append(li);
      }
      bloco.append(ol);
      if (metodo) {
        bloco.append(el("h4", "", "Seu jeito de decidir"));
        const m = el("p", "metodo");
        const icm = iconeEl(metodo.item.atalho ?? (metodo.item.sociedade === "congresso" ? "indireta" : "direta"), 40);
        if (icm) m.append(icm);
        const tm = el("span");
        tm.append(el("b", "", metodo.item.nome), document.createTextNode(`: ${metodo.item.descricao}`));
        m.append(tm);
        bloco.append(m);
        if (this.verMetodo) {
          const ver = el("button", "link", `Ver o Brasil decidido por ${metodo.item.nome.toLowerCase()}`);
          ver.onclick = () => { this.fechar(); this.verMetodo!(metodo.item); };
          bloco.append(ver);
        }
      }
      if (figs.length) {
        bloco.append(el("h4", "", "Suas respostas lembram as de"));
        const ul = el("ol", "figuras");
        for (const f of figs) {
          const li = el("li");
          const topo = el("div", "afinidade-topo");
          topo.append(el("b", "", `${f.item.nome} (${f.item.anos})`), el("span", "pct", `${f.afinidade}%`));
          const texto = el("div", "figura-texto");
          texto.append(topo, barraAfinidade(f.afinidade), el("span", "", f.item.descricao), pertoLonge(p, f.item), el("small", "fonte", `Base: ${f.item.fonte}`));
          li.append(texto);
          ul.append(li);
          // Ilustração (pipe em web/scripts/figuras), só para quem já tem; o crédito do retrato vai junto.
          retratoDe(f.item).then((r) => {
            if (!r) return;
            const c = r.credito;
            li.classList.add("com-retrato");
            li.prepend(r.img);
            const cred = el("small", "fonte");
            cred.append("Ilustração feita por IA a partir de ");
            const a = el("a", "", "retrato");
            a.href = c.retrato; a.target = "_blank"; a.rel = "noopener";
            const autor = /unknown|desconhecid/i.test(c.autor) ? "autor desconhecido" : c.autor;
            const licenca = /public domain/i.test(c.licenca) ? "domínio público" : c.licenca;
            cred.append(a, ` de ${autor} (${licenca})`);
            texto.append(cred);
          });
        }
        bloco.append(ul);
      }
      bloco.append(el("p", "explica", "São arquétipos, não partidos: cada um fixa só os eixos que o definem. Os pensadores são figuras históricas, lidas pela obra citada. A porcentagem é a proximidade nesses eixos: 100% é igual, 0% é o oposto."));
      r.append(bloco);
    }
    if (!ideos.length) r.append(comp, msgComp);
    const alvo = Object.fromEntries(Object.entries(p).filter(([, v]) => v !== null)) as Record<string, number>;
    const usar = el("button", "primario", "Ver o Brasil decidido por quem pensa como você");
    usar.disabled = Object.keys(alvo).length === 0;
    usar.onclick = () => { this.fechar(); this.comoVoce(alvo); };
    const acoes = el("div", "pe");
    if (this.s.modo === "curto") {
      const completar = el("button", "link", "Completar o teste (mais 24)");
      completar.onclick = () => { this.s = { ...this.s, atual: 0, concluido: undefined, modo: "resto" }; gravar(this.s); this.pergunta(); };
      acoes.append(completar);
    }
    const refazer = el("button", "link", "Refazer o teste");
    refazer.onclick = () => { this.s = { respostas: AFIRMACOES.map(() => null), atual: 0 }; gravar(this.s); this.inicio(); };
    const apagar = el("button", "link", "Apagar minhas respostas");
    apagar.onclick = () => { gravar(null); this.s = { respostas: AFIRMACOES.map(() => null), atual: 0 }; this.inicio(); };
    acoes.append(refazer, apagar);
    r.append(usar, acoes);
  }
}

/** Retrato ilustrado da figura, se já houver um (pipe em web/scripts/figuras); `null` enquanto não houver. */
export async function retratoDe(f: Figura): Promise<{ img: HTMLImageElement; credito: CreditoFigura } | null> {
  const c = (await creditosFiguras())[f.id];
  if (!c) return null;
  const img = el("img", "retrato");
  img.src = `${import.meta.env.BASE_URL}figuras/${f.id}.svg`;
  img.alt = `Ilustração de ${f.nome}`;
  img.loading = "lazy";
  return { img, credito: c };
}

interface CreditoFigura { retrato: string; autor: string; licenca: string }
let creditos: Promise<Record<string, CreditoFigura>> | null = null;
/** Créditos das ilustrações prontas (public/figuras/creditos.json); vazio se ainda não houver nenhuma. */
function creditosFiguras(): Promise<Record<string, CreditoFigura>> {
  creditos ??= fetch(`${import.meta.env.BASE_URL}figuras/creditos.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return creditos;
}

function barraAfinidade(pct: number): HTMLElement {
  const b = el("span", "barra-afinidade");
  const i = el("i");
  i.style.width = `${pct}%`;
  b.append(i);
  return b;
}

/** "Perto em" e "longe em", com o ícone de cada eixo: diz de onde vem a porcentagem. */
function pertoLonge(p: Record<string, number | null>, item: Parameters<typeof comparar>[1]): HTMLElement {
  const { perto, longe } = comparar(p, item);
  const caixa = el("div", "perto-longe");
  for (const [rot, lista, cls] of [["Perto em", perto, "perto"], ["Longe em", longe, "longe"]] as const) {
    if (!lista.length) continue;
    const linha = el("div", cls);
    linha.append(el("small", "", rot));
    for (const id of lista.slice(0, 4)) {
      const chip = el("span", "chip-eixo", EIXOS.find((e) => e.id === id)?.nome ?? id);
      const ic = iconeEl(id, 16);
      if (ic) chip.prepend(ic);
      linha.append(chip);
    }
    caixa.append(linha);
  }
  return caixa;
}
