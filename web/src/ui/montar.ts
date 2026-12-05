// Painel "Monte a sua sociedade": escolhe quem decide e como os votos contam, e o site recalcula na hora.

import { iconeEl } from "./icones";
import { ATALHOS, ESPECTROS, aplicar, regraDe, type Regra, type Urna } from "../sim/sociedade";
import { EIXOS, NOME_FAIXA } from "../sim/eixos";
import { NOME_AREA } from "../sim/areas";
import { lerResultado } from "./teste";
import type { Resultado } from "../tipos";

const NOMES: Record<string, string> = {
  regiao: "Região", renda_quintil: "Renda", faixa_etaria: "Idade", escolaridade: "Escolaridade", area: "Área",
  ...Object.fromEntries(EIXOS.map((e) => [e.id === "economica" ? "espectro_economico" : "espectro_" + e.id, e.nome])),
};
const LARGURA_COMO_VOCE = 0.35;
const VALORES: Record<string, string> = {
  N: "Norte", NE: "Nordeste", CO: "Centro-Oeste", SE: "Sudeste", S: "Sul",
  q1: "20% mais pobres", q2: "2º quinto", q3: "3º quinto", q4: "4º quinto", q5: "20% mais ricos",
  "16_29": "16 a 29", "30_44": "30 a 44", "45_59": "45 a 59", "60_mais": "60 ou mais",
  ate_fundamental: "Até fundamental", medio: "Médio", superior: "Superior",
  ...NOME_FAIXA,
  ...NOME_AREA,
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

export class Montador {
  private urna: Promise<Urna | null> | null = null;
  private raiz = el("aside", "modal montar");
  private fundo = el("div", "fundo");

  constructor(private r: Resultado, private urlUrna: string, private aoAplicar: (id: string) => void) {
    this.raiz.setAttribute("role", "dialog");
    this.raiz.setAttribute("aria-label", "Monte a sua sociedade");
    this.fundo.onclick = () => this.fechar();
    document.body.append(this.fundo, this.raiz);
    document.addEventListener("keydown", (e) => { if (e.key === "Escape") this.fechar(); });
  }

  /** Aplica direto o atalho "como você", a partir do resultado do teste. */
  async comoVoce(alvo: Record<string, number>) {
    const u = await this.carregarUrna();
    if (!u) { this.abrir(); return; }
    const regra: Regra = { id: "sua", nome: "Como você", filtro: {}, peso: null, posEstratificacao: [], quorum: 0.5, afinidade: { alvo, largura: LARGURA_COMO_VOCE } };
    aplicar(this.r, u, regra);
    this.aoAplicar("sua");
  }

  /** Aplica direto um atalho do Monte a sua (o método sugerido pelo teste de eixos). */
  async aplicarAtalho(id: string) {
    const a = ATALHOS.find((x) => x.id === id);
    const u = await this.carregarUrna();
    if (!a || !u) { this.abrir(); return; }
    aplicar(this.r, u, { ...structuredClone(a.regra), id: "sua", nome: a.nome });
    this.aoAplicar("sua");
  }

  private carregarUrna() {
    return (this.urna ??= fetch(this.urlUrna).then((x) => (x.ok ? x.json() : null)).catch(() => null));
  }

  async abrir() {
    this.raiz.classList.add("aberta");
    this.fundo.classList.add("aberta");
    this.raiz.replaceChildren(el("p", "explica", "Carregando…"));
    const u = await this.carregarUrna();
    if (!u) { this.raiz.replaceChildren(el("p", "explica", "Os dados para montar sociedades ainda não foram publicados.")); return; }
    this.desenhar(u);
  }

  fechar() { this.raiz.classList.remove("aberta"); this.fundo.classList.remove("aberta"); }

  private desenhar(u: Urna) {
    const r = this.raiz;
    r.replaceChildren();
    const cab = el("header");
    cab.append(el("h3", "", "Monte a sua sociedade"));
    const x = el("button", "fechar", "×");
    x.setAttribute("aria-label", "Fechar");
    x.onclick = () => this.fechar();
    cab.append(x);
    r.append(cab, el("p", "explica",
      "Escolha quem decide e como os votos contam. O site refaz cada votação com os mesmos eleitores simulados e mostra como o Brasil teria ficado. É um cenário hipotético do modelo, não uma previsão."));

    // Estado do formulário
    let regra: Regra = { id: "sua", nome: "Sua sociedade", filtro: {}, peso: null, posEstratificacao: [], quorum: 0.5 };

    const atalhos = el("select");
    atalhos.append(new Option("Começar de um atalho…", ""));
    const grupos = new Map<string, HTMLOptGroupElement>();
    const add = (grupo: string, id: string, nome: string) => {
      if (!grupos.has(grupo)) { const g = document.createElement("optgroup"); g.label = grupo; grupos.set(grupo, g); atalhos.append(g); }
      grupos.get(grupo)!.append(new Option(nome, id));
    };
    for (const ru of u.regras) add("Democracia direta e variações", "regra:" + ru.id, ru.nome);
    const meu = lerResultado();
    if (meu) add("Do seu teste de eixos", "como-voce", "Como você");
    for (const a of ATALHOS) add(a.grupo, a.id, a.nome);
    const desc = el("p", "descricao");
    // Atalhos em grade com ícone; o select continua com a lista completa (inclui as regras do cenário).
    const grade = el("div", "atalhos-grade");
    for (const a of ATALHOS) {
      const b = el("button", "atalho", a.nome);
      b.type = "button";
      b.title = a.descricao ?? a.nome;
      const ic = iconeEl(a.id, 30);
      if (ic) b.prepend(ic);
      b.onclick = () => {
        atalhos.value = a.id;
        atalhos.dispatchEvent(new Event("change"));
        grade.querySelectorAll(".atalho").forEach((x) => x.classList.toggle("escolhido", x === b));
      };
      grade.append(b);
    }
    r.append(grade, atalhos, desc);

    const form = el("div", "controles");
    r.append(form);
    const preencher = () => {
      form.replaceChildren();
      const eixos = Object.keys(ESPECTROS).filter((k) => u.continuos[ESPECTROS[k].continuo]);
      const quem = el("fieldset");
      quem.append(el("legend", "", "Quem decide"));
      const maisEixos = el("details", "mais-eixos");
      maisEixos.append(el("summary", "", `Por posição nos eixos (${eixos.length})`));
      maisEixos.open = eixos.some((k) => (regra.filtro[k] ?? []).length > 0);
      for (const attr of [...u.atributos, ...eixos]) {
        const vals = attr in ESPECTROS ? [...ESPECTROS[attr].valores] : u.valores[attr];
        const linha = el("div", "linha");
        linha.append(el("span", "rotulo", NOMES[attr] ?? attr));
        const chips = el("div", "chips");
        for (const v of vals) {
          const lab = el("label", "chip");
          const cb = el("input");
          cb.type = "checkbox";
          const sel = regra.filtro[attr] ?? [];
          cb.checked = sel.length === 0 || sel.includes(v);
          cb.onchange = () => {
            const marcados = [...chips.querySelectorAll<HTMLInputElement>("input")].filter((i) => i.checked).map((i) => i.dataset.v!);
            if (marcados.length === 0) { cb.checked = true; return; } // alguém tem de decidir
            regra.filtro[attr] = marcados.length === vals.length ? [] : marcados;
          };
          cb.dataset.v = v;
          lab.append(cb, document.createTextNode(VALORES[v] ?? v));
          chips.append(lab);
        }
        linha.append(chips);
        (attr in ESPECTROS ? maisEixos : quem).append(linha);
      }
      if (eixos.length) quem.append(maisEixos);
      if (regra.afinidade) quem.append(el("p", "explica", "Com o atalho Como você, o peso de cada voto também depende da distância até o seu resultado."));
      form.append(quem);

      const como = el("fieldset");
      como.append(el("legend", "", "Como os votos contam"));
      const peso = el("select");
      peso.append(new Option("1 pessoa, 1 voto", "igual"), new Option("Peso pelo score", "score"));
      peso.value = regra.peso ? "score" : "igual";
      const sliders = el("div", "sliders");
      const desenharSliders = () => {
        sliders.replaceChildren();
        if (!regra.peso) return;
        for (const [nome, rotulo] of [["score_raciocinio", "Raciocínio"], ["score_conhecimento_politico", "Conhecimento político"]]) {
          const lab = el("label", "", `${rotulo}: `);
          const s = el("input");
          s.type = "range"; s.min = "0"; s.max = "3"; s.step = "0.25";
          s.value = String(regra.peso.termos[nome] ?? 0);
          const v = el("span", "", s.value);
          s.oninput = () => { regra.peso!.termos[nome] = Number(s.value); v.textContent = s.value; };
          lab.append(s, v);
          sliders.append(lab);
        }
      };
      peso.onchange = () => {
        regra.peso = peso.value === "score" ? { base: 0.25, termos: { score_raciocinio: 1, score_conhecimento_politico: 1 }, min: 0.1, max: 3 } : null;
        desenharSliders();
      };
      desenharSliders();
      const quorum = el("select");
      quorum.append(new Option("Maioria simples", "0.5"), new Option("Três quintos (3/5)", "0.6"), new Option("Dois terços (2/3)", String(2 / 3)));
      quorum.value = [0.5, 0.6, 2 / 3].includes(regra.quorum) ? String(regra.quorum) : "0.5";
      quorum.onchange = () => { regra.quorum = Number(quorum.value); };
      const corrigir = el("label", "check");
      const cc = el("input"); cc.type = "checkbox"; cc.checked = regra.posEstratificacao.length > 0;
      cc.onchange = () => { regra.posEstratificacao = cc.checked ? ["regiao", "renda_quintil"] : []; };
      corrigir.append(cc, document.createTextNode(" Corrigir a amostra pela população (região e renda)"));
      const fed = el("label", "check");
      const fc = el("input"); fc.type = "checkbox"; fc.checked = Boolean(regra.porRegiao);
      fc.onchange = () => { regra.porRegiao = fc.checked; };
      fed.append(fc, document.createTextNode(" Contar por região (passa se a maioria das regiões aprovar)"));
      const l1 = el("label", "", "Peso do voto "); l1.append(peso);
      const l2 = el("label", "", "Para aprovar "); l2.append(quorum);
      como.append(l1, sliders, l2, corrigir, fed);
      form.append(como);
    };
    preencher();

    atalhos.onchange = () => {
      const id = atalhos.value;
      const ru = u.regras.find((x) => "regra:" + x.id === id);
      const a = ATALHOS.find((x) => x.id === id);
      if (id === "como-voce" && meu) {
        regra = { id: "sua", nome: "Como você", filtro: {}, peso: null, posEstratificacao: [], quorum: 0.5, afinidade: { alvo: meu, largura: LARGURA_COMO_VOCE } };
        desc.textContent = "Todos votam, mas o voto pesa mais para quem ficou perto de você nos 12 eixos do teste. Seu resultado não sai deste navegador.";
      } else if (ru) { regra = { ...regraDe(ru), id: "sua", nome: ru.nome }; desc.textContent = ""; }
      else if (a) { regra = { ...structuredClone(a.regra), id: "sua", nome: a.nome }; desc.textContent = a.descricao; }
      preencher();
    };

    const rodar = el("button", "aplicar", "Ver como o Brasil teria ficado");
    const msg = el("p", "msg");
    rodar.onclick = () => {
      const nome = atalhos.selectedOptions[0]?.value ? atalhos.selectedOptions[0].text : "Sua sociedade";
      regra.nome = nome;
      const s = aplicar(this.r, u, structuredClone(regra));
      const aprovadas = this.r.decisoes.filter((d) => d.porSociedade[s.id]?.aprovada).length;
      msg.textContent = `${aprovadas} de ${this.r.decisoes.length} proposições aprovadas.`;
      this.aoAplicar(s.id);
      setTimeout(() => this.fechar(), 700);
    };
    r.append(rodar, msg);
  }
}
