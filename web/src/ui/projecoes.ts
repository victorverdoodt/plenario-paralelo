// Gráficos de projeção: para cada indicador, o caminho de cada sociedade até hoje (linha cheia) e a projeção
// daqui em diante (tracejada), com a faixa de incerteza que vem do erro de validação da calibração.
// Paleta categórica validada (skill dataviz, slots em ordem fixa por sociedade, nunca reciclados).
import type { Auditoria, IndicadorInfo, Resultado, SerieSociedade } from "../tipos";
import { data } from "../estado";
import { formatar, rotulo } from "./painel";

const CORES = ["#257de0", "#f47230", "#00b894", "#f2a600"];
const NS = "http://www.w3.org/2000/svg";
const MES = 30.44 * 86_400_000;
/** z de 80% (P10 a P90). */
const Z80 = 1.2816;
const fmtMes = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "2-digit", timeZone: "UTC" });
const fmtDia = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}
function svg<K extends keyof SVGElementTagNameMap>(tag: K, attrs: Record<string, string | number> = {}): SVGElementTagNameMap[K] {
  const e = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
  return e;
}

/** Meia largura da faixa P10–P90 depois de t ms desde hoje: cresce com a raiz do tempo. */
export function meiaFaixa(erro: number, mesesRef: number, t: number): number {
  if (t <= 0 || !(erro > 0)) return 0;
  return Z80 * erro * Math.sqrt(t / MES / Math.max(1, mesesRef));
}

export class Projecoes {
  private fundo = el("div", "fundo");
  private raiz = el("section", "modal projecoes");
  private horizonte = 24;
  private foco: string | null = null;
  /** Conferência das projeções antigas com o dado oficial; carrega na primeira abertura e é opcional. */
  private auditoria: Auditoria | null = null;
  private pedidoAuditoria: Promise<void> | null = null;

  constructor(private r: Resultado, private socAtual: () => string, private urlAuditoria?: string) {
    this.raiz.setAttribute("role", "dialog");
    this.raiz.setAttribute("aria-label", "Projeções por indicador");
    this.fundo.onclick = () => this.fechar();
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && this.raiz.classList.contains("aberta")) this.fechar(); });
    document.body.append(this.fundo, this.raiz);
  }

  abrir(indicador: string | null = null) {
    this.foco = indicador;
    this.desenhar();
    this.fundo.classList.add("aberta");
    this.raiz.classList.add("aberta");
    if (indicador) this.raiz.querySelector(`[data-ind="${indicador}"]`)?.scrollIntoView({ block: "center" });
    if (this.urlAuditoria && !this.pedidoAuditoria) {
      this.pedidoAuditoria = fetch(this.urlAuditoria).then((x) => (x.ok ? x.json() : null)).catch(() => null)
        .then((a: Auditoria | null) => {
          if (!a?.indicadores) return;
          this.auditoria = a;
          if (this.raiz.classList.contains("aberta")) this.desenhar();
        });
    }
  }

  fechar() {
    this.fundo.classList.remove("aberta");
    this.raiz.classList.remove("aberta");
  }

  private get hoje(): number {
    return this.r.hoje ? data(this.r.hoje).getTime() : data(this.r.fim).getTime();
  }

  private desenhar() {
    const r = this.r;
    this.raiz.replaceChildren();
    const cab = el("header");
    const titulo = el("div");
    titulo.append(el("h2", "", "Projeções"), el("p", "explica",
      r.hoje
        ? `Até ${fmtDia.format(data(r.hoje))}, o caminho simulado com os dados reais; depois, a projeção de cada sociedade. A faixa em volta da sociedade escolhida vai do cenário pessimista ao otimista (80% de chance), a partir do erro do modelo quando testado contra meses que ele não viu.`
        : "Este resultado não tem data de hoje: tudo é passado simulado."));
    const fechar = el("button", "fechar", "✕");
    fechar.setAttribute("aria-label", "Fechar");
    fechar.onclick = () => this.fechar();
    cab.append(titulo, fechar);

    const filtros = el("div", "filtros");
    filtros.append(el("span", "rotulo", "Horizonte"));
    for (const m of [6, 12, 24]) {
      const b = el("button", m === this.horizonte ? "ativa" : "", `${m} meses`);
      b.onclick = () => { this.horizonte = m; this.desenhar(); };
      filtros.append(b);
    }
    const legenda = el("div", "legenda-series");
    r.sociedades.forEach((s, i) => {
      const item = el("span");
      const amostra = el("i");
      amostra.style.background = CORES[i % CORES.length];
      item.append(amostra, document.createTextNode(nomeSoc(s)));
      legenda.append(item);
    });
    filtros.append(legenda);

    const grade = el("div", "grade-projecoes");
    for (const ind of r.indicadores) grade.append(this.grafico(ind));
    this.raiz.append(cab, filtros, grade);
  }

  private grafico(ind: IndicadorInfo): HTMLElement {
    const r = this.r;
    const card = el("article", "grafico" + (this.foco === ind.id ? " foco" : ""));
    card.dataset.ind = ind.id;
    const hoje = this.hoje;
    const ini = Math.max(data(r.inicio).getTime(), hoje - 12 * MES);
    const fim = Math.min(data(r.fim).getTime(), hoje + this.horizonte * MES);
    const erro = r.incerteza?.[ind.id] ?? 0;
    const mesesRef = r.mesesIncerteza ?? 6;

    // Pontos dentro da janela, por sociedade.
    const series = r.sociedades.map((s, i) => ({
      s, cor: CORES[i % CORES.length],
      pts: s.serie.map((p) => ({ t: data(p.data).getTime(), v: p.indicadores[ind.id] }))
        .filter((p) => p.t >= ini - 20 * 86_400_000 && p.t <= fim + 20 * 86_400_000 && Number.isFinite(p.v)),
    }));
    let min = Infinity, max = -Infinity;
    for (const { pts } of series) for (const p of pts) {
      const f = meiaFaixa(erro, mesesRef, p.t - hoje);
      min = Math.min(min, p.v - f); max = Math.max(max, p.v + f);
    }
    // Dado oficial já conferido contra projeções guardadas: entra na escala para não sumir do gráfico.
    const aud = this.auditoria?.indicadores[ind.id];
    const reais = new Map<number, number>();
    for (const c of aud?.comparacoes ?? []) reais.set(data(c.mes).getTime(), c.real);
    for (const [t, v] of reais) if (t >= ini && t <= fim) { min = Math.min(min, v); max = Math.max(max, v); }
    if (!Number.isFinite(min)) { min = ind.inicial - 1; max = ind.inicial + 1; }
    const folga = Math.max((max - min) * 0.12, Math.abs(max) * 0.002, 1e-6);
    min -= folga; max += folga;

    const W = 420, H = 160, E = 50, D = 116, T = 10, B = 22;
    const x = (t: number) => E + ((t - ini) / Math.max(1, fim - ini)) * (W - E - D);
    const y = (v: number) => T + (1 - (v - min) / (max - min)) * (H - T - B);

    const g = svg("svg", { viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": `${ind.nome}: projeção por sociedade` });
    // Grade horizontal recessiva com três valores.
    for (const k of [0, 0.5, 1]) {
      const v = min + (max - min) * k;
      g.append(svg("line", { x1: E, x2: W - D, y1: y(v), y2: y(v), class: "grade" }));
      const tx = svg("text", { x: E - 6, y: y(v) + 3, class: "eixo", "text-anchor": "end" });
      tx.textContent = formatar(ind, v);
      g.append(tx);
    }
    // Meses no eixo x: início, hoje e fim.
    for (const [t, ancora] of [[ini, "start"], [fim, "end"]] as [number, string][]) {
      const tx = svg("text", { x: x(t), y: H - 6, class: "eixo", "text-anchor": ancora });
      tx.textContent = fmtMes.format(new Date(t));
      g.append(tx);
    }
    if (r.hoje && hoje > ini && hoje < fim) {
      g.append(svg("rect", { x: x(hoje), y: T, width: W - D - x(hoje), height: H - T - B, class: "futuro" }));
      g.append(svg("line", { x1: x(hoje), x2: x(hoje), y1: T - 4, y2: H - B, class: "hoje" }));
      const tx = svg("text", { x: x(hoje), y: H - 6, class: "eixo hoje-rotulo", "text-anchor": "middle" });
      tx.textContent = "hoje";
      g.append(tx);
    }
    // Faixa só da sociedade escolhida (atrás das linhas): várias faixas sobrepostas viram uma mancha sem cor.
    const atual = this.socAtual();
    if (erro > 0 && r.hoje) for (const { s, pts, cor } of series) {
      if (s.id !== atual) continue;
      const fut = pts.filter((p) => p.t >= hoje);
      if (fut.length < 2) continue;
      const cima = fut.map((p) => `${x(p.t).toFixed(1)},${y(p.v + meiaFaixa(erro, mesesRef, p.t - hoje)).toFixed(1)}`);
      const baixo = fut.map((p) => `${x(p.t).toFixed(1)},${y(p.v - meiaFaixa(erro, mesesRef, p.t - hoje)).toFixed(1)}`).reverse();
      g.append(svg("polygon", { points: [...cima, ...baixo].join(" "), fill: cor, class: "faixa" }));
    }
    // Linhas: passado cheio, futuro tracejado. A sociedade escolhida fica por cima.
    const ordem = [...series].sort((a, b) => Number(a.s.id === atual) - Number(b.s.id === atual));
    for (const { s, pts, cor } of ordem) {
      const caminho = (lista: typeof pts) => lista.map((p, k) => `${k ? "L" : "M"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join("");
      const passado = pts.filter((p) => p.t <= hoje), futuro = pts.filter((p) => p.t >= hoje);
      const largura = s.id === atual ? 2.5 : 2;
      if (passado.length > 1) g.append(svg("path", { d: caminho(passado), stroke: cor, "stroke-width": largura, class: "linha" }));
      if (futuro.length > 1) g.append(svg("path", { d: caminho(futuro), stroke: cor, "stroke-width": largura, class: "linha projetada" }));
    }
    // Dado oficial já conferido (o Brasil real): pontos vazados, para ver a projeção antiga contra o que aconteceu.
    for (const [t, v] of reais) {
      if (t < ini || t > fim) continue;
      const pt = svg("circle", { cx: x(t), cy: y(v), r: 2.6, class: "real" });
      const tt = svg("title");
      tt.textContent = `Dado oficial de ${fmtMes.format(new Date(t))}: ${formatar(ind, v)}`;
      pt.append(tt);
      g.append(pt);
    }
    // Rótulos diretos no fim de cada linha (≤ 4 séries), com o valor, afastados para não colidir.
    const finais = series.map(({ s, pts, cor }) => ({ s, cor, v: pts[pts.length - 1]?.v })).filter((f) => f.v !== undefined)
      .sort((a, b) => y(a.v!) - y(b.v!));
    let ultimoY = -Infinity;
    for (const f of finais) {
      const yy = Math.max(y(f.v!) + 3, ultimoY + 11);
      ultimoY = yy;
      g.append(svg("circle", { cx: x(fim), cy: y(f.v!), r: 3, fill: f.cor, class: "ponta" }));
      const tx = svg("text", { x: W - D + 6, y: yy, class: "rotulo-fim" });
      tx.textContent = `${rotuloCurto(f.s)} ${formatar(ind, f.v!)}`;
      g.append(tx);
    }
    // Decisões que separaram as sociedades: marca no eixo, com o resumo ao passar o mouse.
    for (const d of r.decisoes) {
      const t = data(d.data).getTime();
      if (t < ini || t > fim) continue;
      const res = Object.values(d.porSociedade);
      if (res.every((x) => x.aprovada === res[0].aprovada)) continue;
      const m = svg("path", { d: `M${x(t) - 4},${H - B + 1}L${x(t) + 4},${H - B + 1}L${x(t)},${H - B - 6}Z`, class: "marca-decisao" });
      const tt = svg("title");
      tt.textContent = `${d.titulo}: ` + r.sociedades.map((s) => `${rotuloCurto(s)} ${d.porSociedade[s.id]?.aprovada ? "aprovou" : "rejeitou"}`).join(", ");
      m.append(tt);
      g.append(m);
    }
    // Camada de hover: linha vertical e valores no dia sob o cursor.
    const cursor = svg("line", { y1: T, y2: H - B, class: "cursor" });
    cursor.style.display = "none";
    const alvo = svg("rect", { x: E, y: T, width: W - D - E, height: H - T - B, class: "alvo" });
    g.append(cursor, alvo);
    const dica = el("div", "dica");
    dica.hidden = true;
    const mover = (ev: PointerEvent) => {
      const caixa = g.getBoundingClientRect();
      const px = ((ev.clientX - caixa.left) / caixa.width) * W;
      const t = ini + ((px - E) / (W - E - D)) * (fim - ini);
      if (t < ini || t > fim) return;
      cursor.setAttribute("x1", String(px)); cursor.setAttribute("x2", String(px));
      cursor.style.display = "";
      dica.hidden = false;
      dica.replaceChildren(el("strong", "", fmtDia.format(new Date(t)) + (r.hoje && t > hoje ? " · projeção" : "")));
      for (const { s, pts, cor } of series) {
        const p = pts.reduce((a, b) => (Math.abs(b.t - t) < Math.abs(a.t - t) ? b : a), pts[0]);
        if (!p) continue;
        const f = meiaFaixa(erro, mesesRef, p.t - hoje);
        const linha = el("span");
        const amostra = el("i"); amostra.style.background = cor;
        linha.append(amostra, document.createTextNode(`${rotuloCurto(s)}: ${formatar(ind, p.v)}${f ? ` (${formatar(ind, p.v - f)} a ${formatar(ind, p.v + f)})` : ""}`));
        dica.append(linha);
      }
      dica.style.left = `${Math.min(70, Math.max(0, (px / W) * 100 - 20))}%`;
    };
    alvo.addEventListener("pointermove", mover);
    alvo.addEventListener("pointerleave", () => { cursor.style.display = "none"; dica.hidden = true; });

    // Cabeçalho: nome e a diferença no fim do horizonte entre a sociedade escolhida e a de referência.
    const cabeca = el("header");
    cabeca.append(el("h3", "", ind.nome));
    const refId = atual === "indireta" ? "direta" : "indireta";
    const a = series.find((x) => x.s.id === atual)?.pts.at(-1)?.v, b = series.find((x) => x.s.id === refId)?.pts.at(-1)?.v;
    if (a !== undefined && b !== undefined) {
      const dlt = a - b;
      const sa = r.sociedades.find((x) => x.id === atual)!, sb = r.sociedades.find((x) => x.id === refId)!;
      const quando = fmtMes.format(new Date(fim));
      const igual = Math.abs(dlt) < Math.max(1e-6, Math.abs(b) * 1e-4);
      const bom = dlt * ind.sentido > 0;
      cabeca.append(el("p", "diferenca " + (igual ? "" : bom ? "bom" : "ruim"), igual
        ? `${quando}: ${rotuloCurto(sa)} igual ao ${rotuloCurto(sb)}`
        : `${quando}: ${rotuloCurto(sa)} ${dlt > 0 ? "+" : "−"}${formatar(ind, Math.abs(dlt))} vs ${rotuloCurto(sb)} ${bom ? "▲ melhor" : "▼ pior"}`));
    }
    if (!erro) cabeca.append(el("p", "sem-faixa", "Sem série oficial para medir o erro: a projeção não tem faixa."));
    const caixa = el("div", "plot");
    caixa.append(g, dica);
    card.append(cabeca, caixa);
    const conferencia = this.conferencia(ind);
    if (conferencia) card.append(conferencia);
    return card;
  }

  /**
   * "Projetamos X, aconteceu Y": a conferência mais recente da projeção do Congresso real com o dado oficial e o
   * resumo de todas. Sem comparação ainda, diz desde quando a projeção está guardada.
   */
  private conferencia(ind: IndicadorInfo): HTMLElement | null {
    const a = this.auditoria, aud = a?.indicadores[ind.id];
    if (!a || !aud || a.safras.length === 0) return null;
    const caixa = el("p", "conferencia");
    const cs = aud.comparacoes;
    if (cs.length === 0) {
      caixa.textContent = `Projeção guardada desde ${fmtDia.format(data(a.safras[0]))}. A conferência com o dado oficial aparece aqui quando ele sair.`;
      return caixa;
    }
    // O mês mais recente com dado, pela projeção mais antiga para ele (a que olhou mais longe).
    const ultimoMes = cs.reduce((m, c) => (c.mes > m ? c.mes : m), cs[0].mes);
    const c = cs.filter((x) => x.mes === ultimoMes).sort((p, q) => (p.feitaEm < q.feitaEm ? -1 : 1))[0];
    const dentro = c.dentro === true ? " · dentro da faixa" : c.dentro === false ? " · fora da faixa" : "";
    caixa.append(el("strong", "", "Projetamos × aconteceu: "),
      document.createTextNode(`em ${fmtMes.format(data(c.feitaEm))}, projetamos ${formatar(ind, c.projetado)} para ${fmtMes.format(data(c.mes))} no Congresso real; o dado oficial foi ${formatar(ind, c.real)}${dentro}.`));
    const comFaixa = cs.filter((x) => x.dentro !== null && x.dentro !== undefined);
    const media = cs.reduce((s, x) => s + Math.abs(x.erro), 0) / cs.length;
    const resumo = `${cs.length} ${cs.length === 1 ? "conferência" : "conferências"}, erro médio de ${fmtErro(ind, media)}` +
      (comFaixa.length ? `; ${Math.round((100 * comFaixa.filter((x) => x.dentro).length) / comFaixa.length)}% dentro da faixa de 80%` : "") + ".";
    caixa.append(el("span", "resumo", " " + resumo));
    caixa.title = aud.resumo.map((h) => `${h.faixa} à frente: ${h.n} × erro médio ${fmtErro(ind, h.erroMedio)}` +
      (h.cobertura != null ? `, ${Math.round(h.cobertura * 100)}% na faixa` : "")).join("\n");
    return caixa;
  }
}

/** Diferença na unidade do indicador: em pontos percentuais quando ele é um percentual. */
function fmtErro(ind: IndicadorInfo, v: number): string {
  if (ind.unidade === "%" || ind.unidade === "% do PIB") return v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + " p.p.";
  if (ind.unidade === "R$") return formatar(ind, v);
  return v.toLocaleString("pt-BR", { maximumFractionDigits: 2 });
}

function nomeSoc(s: SerieSociedade) { return s.metodo === "configurada" ? s.nome : rotulo(s.id, s.nome); }
function rotuloCurto(s: SerieSociedade) { const n = nomeSoc(s); return n.length > 12 ? n.slice(0, 11) + "…" : n; }
