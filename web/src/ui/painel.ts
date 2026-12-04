import type { EstadoDia, Evento, IndicadorInfo, Resultado } from "../tipos";
import { data } from "../estado";

const fmtData = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const NOME_TIPO: Record<string, string> = { lei: "Lei", ato: "Ato do Executivo", choque: "Notícia" };
const ROTULO_CURTO: Record<string, string> = {
  indireta: "Congresso", direta: "Direta", ponderada: "Ponderada", direta_reponderada: "Corrigida",
};

export function rotulo(socId: string, nome: string): string {
  return ROTULO_CURTO[socId] ?? nome;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

export function formatar(ind: IndicadorInfo, v: number): string {
  const u = ind.unidade ?? "";
  if (u === "R$") return v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
  if (u === "%") return v.toLocaleString("pt-BR", { maximumFractionDigits: 2 }) + "%";
  if (u === "% do PIB") return v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "% PIB";
  if (ind.id === "desigualdade") return v.toLocaleString("pt-BR", { minimumFractionDigits: 3, maximumFractionDigits: 3 });
  return v.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
}

/** Cartões dos indicadores: valor na sociedade escolhida, variação desde o início e as outras sociedades ao lado. */
export function desenharIndicadores(alvo: HTMLElement, r: Resultado, socId: string, estados: Record<string, EstadoDia>) {
  alvo.replaceChildren();
  const atual = estados[socId];
  const bem = atual.bemEstar["brasil"] ?? 0;
  const topo = el("div", "bem-estar");
  topo.append(el("span", "rotulo", "Bem-estar"), el("strong", bem >= 0 ? "bom" : "ruim", (bem >= 0 ? "+" : "") + (bem * 100).toFixed(2)));
  topo.title = "Variação do bem-estar médio desde o início, em pontos (soma ponderada dos indicadores).";
  alvo.append(topo);

  for (const ind of r.indicadores) {
    const v = atual.indicadores[ind.id];
    const delta = v - ind.inicial;
    const melhor = delta * ind.sentido > 1e-9, pior = delta * ind.sentido < -1e-9;
    const card = el("div", "indicador");
    const cab = el("div", "cab");
    cab.append(el("span", "nome", ind.nome), el("span", "valor", formatar(ind, v)));
    const var_ = el("div", "variacao " + (melhor ? "bom" : pior ? "ruim" : ""),
      (delta >= 0 ? "▲ " : "▼ ") + formatar(ind, Math.abs(delta)) + " desde o início");
    const comp = el("div", "comparacao");
    const valores = r.sociedades.map((s) => estados[s.id].indicadores[ind.id]);
    const min = Math.min(...valores, ind.inicial), max = Math.max(...valores, ind.inicial);
    for (const s of r.sociedades) {
      const vs = estados[s.id].indicadores[ind.id];
      const linha = el("div", "barra" + (s.id === socId ? " atual" : ""));
      const preench = el("i");
      preench.style.width = `${max === min ? 50 : 8 + ((vs - min) / (max - min)) * 92}%`;
      linha.append(el("span", "", rotulo(s.id, s.nome)), preench);
      linha.title = `${s.nome}: ${formatar(ind, vs)}`;
      comp.append(linha);
    }
    card.append(cab, var_, comp);
    alvo.append(card);
  }
}

/** Feed no estilo dos mapas de acompanhamento: o mais recente em cima, com as fontes e o efeito em cada sociedade. */
export function desenharFeed(alvo: HTMLElement, r: Resultado, eventos: Evento[], socId: string,
  aoFocar: (uf: string | null) => void, aoVerVotos?: (proposicao: string) => void) {
  alvo.replaceChildren();
  if (eventos.length === 0) {
    alvo.append(el("p", "vazio", "Nenhum evento até esta data."));
    return;
  }
  const porId = new Map(r.indicadores.map((i) => [i.id, i]));
  for (const e of [...eventos].reverse()) {
    const item = el("article", "evento tipo-" + e.tipo);
    const cab = el("header");
    cab.append(el("span", "selo", NOME_TIPO[e.tipo] ?? e.tipo), el("time", "", fmtData.format(data(e.data))));
    item.append(cab, el("h3", "", e.titulo));
    if (e.descricao) item.append(el("p", "descricao", e.descricao));
    if (e.locais.length) {
      const locais = el("div", "locais");
      for (const uf of e.locais) locais.append(el("span", "uf", uf));
      item.append(locais);
    }
    const status = el("div", "status");
    for (const s of r.sociedades) {
      const m = e.porSociedade[s.id];
      if (!m) continue;
      status.append(el("span", "chip " + (m.emVigor ? "sim" : "nao") + (s.id === socId ? " atual" : ""),
        `${rotulo(s.id, s.nome)} ${m.emVigor ? "✓" : "✗"}`));
    }
    item.append(status);
    const m = e.porSociedade[socId];
    if (m?.emVigor && Object.keys(m.indicadores).length) {
      const ul = el("ul", "efeitos");
      for (const [k, d] of Object.entries(m.indicadores)) {
        const ind = porId.get(k);
        if (!ind) continue;
        const bom = d * ind.sentido > 0;
        ul.append(el("li", bom ? "bom" : "ruim", `${ind.nome}: ${d >= 0 ? "+" : "−"}${formatar(ind, Math.abs(d))}`));
      }
      item.append(ul);
    }
    if (e.fontes.length) {
      const fontes = el("div", "fontes");
      for (const f of e.fontes) {
        if (f.url) {
          const a = el("a", "", f.titulo);
          a.href = f.url; a.target = "_blank"; a.rel = "noopener";
          fontes.append(a);
        } else fontes.append(el("span", "", f.titulo));
      }
      item.append(fontes);
    }
    if (e.tipo === "lei" && aoVerVotos) {
      const b = el("button", "ver-votos", "Como votaram");
      b.onclick = (ev) => { ev.stopPropagation(); aoVerVotos(e.id); };
      item.append(b);
    }
    item.addEventListener("click", (ev) => {
      if (["A", "BUTTON"].includes((ev.target as HTMLElement).tagName)) return;
      aoFocar(e.locais[0] ?? null);
    });
    alvo.append(item);
  }
}
