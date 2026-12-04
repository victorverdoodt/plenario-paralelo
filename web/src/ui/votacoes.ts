// Gaveta com o que está em votação (prazo igual ao da Câmara) e com o voto de cada parlamentar nas votações reais.

const fmtData = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const dt = (s: string) => fmtData.format(new Date(s + "T00:00:00Z"));

interface Fonte { titulo: string; url: string | null }

export interface Aberta {
  id: string; sigla: string; ementa: string | null; url: string | null;
  abertaDesde: string; ultimaPauta: string; motivo: string; estado: "aberta" | "encerrada";
  encerradaEm: string | null; votacaoCamara: string | null; aprovadaNaCamara: boolean | null;
  catalogada: boolean; titulo: string | null; resumo: string | null;
  argumentosFavor: string[]; argumentosContra: string[]; fontes: Fonte[];
}

interface ItemIndice {
  id: string; casa: string; data: string; mes: string; descricao: string | null; url: string | null;
  proposicoes: string[]; titulos: (string | null)[]; aprovada: boolean | null; procedimental: boolean;
  placar: { sim: number; nao: number; abstencao: number; outros: number };
  orientacoes: Record<string, string>; temNominais: boolean;
}

type Nominal = [nome: string, partido: string, uf: string, voto: string];

const VOTO: Record<string, string> = {
  sim: "Sim", nao: "Não", abstencao: "Abstenção", obstrucao: "Obstrução", ausente: "Ausente", presidente: "Presidente", outro: "Outro",
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function link(f: Fonte): HTMLElement {
  if (!f.url) return el("span", "", f.titulo);
  const a = el("a", "", f.titulo);
  a.href = f.url; a.target = "_blank"; a.rel = "noopener";
  return a;
}

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export class Gaveta {
  private raiz = document.querySelector("#gaveta") as HTMLElement;
  private corpo = this.raiz.querySelector(".corpo") as HTMLElement;
  private abertas: Aberta[] = [];
  private indice: ItemIndice[] = [];
  private meses = new Map<string, Promise<Record<string, Nominal[]>>>();
  private aba: "abertas" | "votos" = "abertas";

  constructor(private base: string) {
    this.raiz.querySelector(".fechar")!.addEventListener("click", () => this.fechar());
    this.raiz.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach((b) =>
      b.addEventListener("click", () => this.abrir(b.dataset.aba as "abertas" | "votos")));
  }

  async carregar(): Promise<number> {
    const [a, i] = await Promise.all([
      fetch(this.base + "abertas.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(this.base + "votacoes/indice.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    this.abertas = a; this.indice = i;
    return this.abertas.filter((x) => x.estado === "aberta").length;
  }

  abrir(aba: "abertas" | "votos", busca = "") {
    this.aba = aba;
    this.raiz.classList.add("aberta");
    this.raiz.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach((b) => b.classList.toggle("ativa", b.dataset.aba === aba));
    if (aba === "abertas") this.desenharAbertas();
    else this.desenharBusca(busca);
  }

  fechar() { this.raiz.classList.remove("aberta"); }

  /** Abre a aba de votos já filtrada por uma proposição (clique numa lei da linha do tempo). */
  verProposicao(id: string) { this.abrir("votos", id); }

  private desenharAbertas() {
    this.corpo.replaceChildren();
    const abertas = this.abertas.filter((a) => a.estado === "aberta");
    const encerradas = this.abertas.filter((a) => a.estado === "encerrada").slice(-10).reverse();
    this.corpo.append(el("p", "explica",
      "Proposições na pauta do Plenário da Câmara. O voto aqui abre quando a proposição entra na pauta e fecha no dia em que os deputados votam."));
    if (abertas.length === 0) this.corpo.append(el("p", "vazio", "Nada em votação agora."));
    for (const a of abertas) this.corpo.append(this.cartao(a));
    if (encerradas.length) {
      this.corpo.append(el("h3", "subtitulo", "Votadas recentemente"));
      for (const a of encerradas) this.corpo.append(this.cartao(a));
    }
  }

  private cartao(a: Aberta): HTMLElement {
    const c = el("article", "proposta " + a.estado);
    const cab = el("header");
    cab.append(el("span", "selo", a.sigla));
    cab.append(el("span", "prazo", a.estado === "aberta"
      ? `em pauta desde ${dt(a.abertaDesde)}${a.motivo === "urgencia" ? " · urgência" : ""}`
      : `Câmara ${a.aprovadaNaCamara ? "aprovou" : "rejeitou"} em ${dt(a.encerradaEm!)}`));
    c.append(cab, el("h3", "", a.titulo ?? a.ementa ?? a.id));
    if (a.resumo) c.append(el("p", "resumo", a.resumo));
    else if (a.ementa && a.titulo) c.append(el("p", "resumo", a.ementa));
    if (a.argumentosFavor.length || a.argumentosContra.length) {
      const g = el("div", "argumentos");
      for (const [titulo, lista, cls] of [["A favor", a.argumentosFavor, "favor"], ["Contra", a.argumentosContra, "contra"]] as const) {
        const col = el("div", cls);
        col.append(el("strong", "", titulo));
        const ul = el("ul");
        for (const t of lista) ul.append(el("li", "", t));
        col.append(ul);
        g.append(col);
      }
      c.append(g);
    }
    if (!a.catalogada) c.append(el("p", "aviso", "Efeitos ainda em catalogação."));
    if (a.estado === "aberta") {
      const votar = el("div", "votar");
      for (const v of ["Sim", "Não", "Abstenção"]) {
        const b = el("button", "", v);
        b.disabled = true;
        b.title = "O voto abre com o login da plataforma (próxima etapa).";
        votar.append(b);
      }
      c.append(votar);
    } else if (a.votacaoCamara) {
      const b = el("button", "ver-votos", "Ver como cada deputado votou");
      b.onclick = () => this.abrir("votos", a.votacaoCamara!);
      c.append(b);
    }
    if (a.fontes.length) {
      const f = el("div", "fontes");
      a.fontes.forEach((x) => f.append(link(x)));
      c.append(f);
    }
    return c;
  }

  private mes(m: string) {
    if (!this.meses.has(m))
      this.meses.set(m, fetch(`${this.base}votacoes/${m}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
    return this.meses.get(m)!;
  }

  private desenharBusca(inicial: string) {
    this.corpo.replaceChildren();
    const campo = el("input", "busca") as HTMLInputElement;
    campo.type = "search";
    campo.placeholder = "Nome do parlamentar, partido, UF ou proposição";
    campo.value = inicial;
    const resultado = el("div", "resultado");
    this.corpo.append(el("p", "explica",
      "Votos nominais publicados pela Câmara e pelo Senado. Busque um parlamentar para ver como ele votou em tudo, ou abra uma votação."), campo, resultado);
    let seq = 0;
    const atualizar = async () => {
      const meu = ++seq;
      const q = semAcento(campo.value.trim());
      const frag = await this.buscar(q);
      if (meu === seq) resultado.replaceChildren(...frag);
    };
    campo.addEventListener("input", () => void atualizar());
    void atualizar();
    campo.focus();
  }

  private async buscar(q: string): Promise<HTMLElement[]> {
    const saida: HTMLElement[] = [];
    // votações cujo texto bate com a busca (ou todas, se a busca estiver vazia)
    const votacoes = this.indice.filter((v) => !q || semAcento([v.id, v.descricao, ...v.proposicoes, ...v.titulos].join(" ")).includes(q));
    if (q.length >= 3) {
      // parlamentares: varre os meses com voto nominal
      const meses = [...new Set(this.indice.filter((v) => v.temNominais).map((v) => v.mes))];
      const dados = await Promise.all(meses.map((m) => this.mes(m)));
      const porPessoa = new Map<string, { info: Nominal; votos: [ItemIndice, string][] }>();
      const porId = new Map(this.indice.map((v) => [v.id, v]));
      for (const mes of dados)
        for (const [vid, lista] of Object.entries(mes))
          for (const n of lista) {
            if (!semAcento(`${n[0]} ${n[1]} ${n[2]}`).includes(q)) continue;
            const k = `${n[0]}|${n[1]}|${n[2]}`;
            if (!porPessoa.has(k)) porPessoa.set(k, { info: n, votos: [] });
            const v = porId.get(vid);
            if (v) porPessoa.get(k)!.votos.push([v, n[3]]);
          }
      const pessoas = [...porPessoa.values()].sort((a, b) => a.info[0].localeCompare(b.info[0], "pt-BR"));
      if (pessoas.length) {
        saida.push(el("h3", "subtitulo", `Parlamentares (${pessoas.length})`));
        for (const p of pessoas.slice(0, 30)) {
          const d = el("details", "pessoa");
          d.append(el("summary", "", `${p.info[0]} · ${p.info[1]}-${p.info[2]} · ${p.votos.length} votações`));
          const ul = el("ul", "votos-pessoa");
          for (const [v, voto] of p.votos.sort((a, b) => b[0].data.localeCompare(a[0].data))) {
            const li = el("li");
            li.append(el("span", "voto v-" + voto, VOTO[voto] ?? voto), el("span", "", ` ${dt(v.data)} · ${v.titulos.find(Boolean) ?? v.proposicoes.join(", ") ?? v.descricao}`));
            li.onclick = () => this.abrirVotacao(v);
            ul.append(li);
          }
          d.append(ul);
          saida.push(d);
        }
        if (pessoas.length > 30) saida.push(el("p", "vazio", `Mais ${pessoas.length - 30}: refine a busca.`));
      }
    }
    saida.push(el("h3", "subtitulo", `Votações (${votacoes.length})`));
    if (votacoes.length === 0) saida.push(el("p", "vazio", "Nenhuma votação encontrada."));
    for (const v of votacoes.slice(0, 50)) saida.push(this.linhaVotacao(v));
    return saida;
  }

  private linhaVotacao(v: ItemIndice): HTMLElement {
    const a = el("article", "votacao");
    const cab = el("header");
    cab.append(el("span", "selo", v.casa === "camara" ? "Câmara" : "Senado"), el("time", "", dt(v.data)),
      el("span", v.aprovada ? "bom" : "ruim", v.aprovada === null ? "?" : v.aprovada ? "aprovada" : "rejeitada"));
    a.append(cab, el("h4", "", v.titulos.find(Boolean) ?? v.proposicoes.join(", ") ?? v.id));
    if (v.descricao) a.append(el("p", "descricao", v.descricao));
    a.append(el("p", "placar", `Sim ${v.placar.sim} · Não ${v.placar.nao} · Abst. ${v.placar.abstencao}${v.procedimental ? " · procedimento" : ""}`));
    if (v.temNominais) {
      const b = el("button", "ver-votos", "Ver votos");
      b.onclick = () => this.abrirVotacao(v);
      a.append(b);
    }
    if (v.url) a.append(link({ titulo: "Dados oficiais", url: v.url }));
    return a;
  }

  private async abrirVotacao(v: ItemIndice) {
    const nominais: Nominal[] = (await this.mes(v.mes))[v.id] ?? [];
    this.corpo.replaceChildren();
    const voltar = el("button", "voltar", "← voltar");
    voltar.onclick = () => this.abrir("votos");
    const filtro = el("input", "busca") as HTMLInputElement;
    filtro.type = "search"; filtro.placeholder = "Filtrar por nome, partido ou UF";
    const resumo = el("div", "por-partido");
    const tabela = el("table", "nominais");
    const desenhar = () => {
      const q = semAcento(filtro.value.trim());
      const linhas = nominais.filter((n) => !q || semAcento(`${n[0]} ${n[1]} ${n[2]}`).includes(q));
      const tbody = el("tbody");
      for (const n of linhas) {
        const tr = el("tr");
        tr.append(el("td", "", n[0]), el("td", "", n[1]), el("td", "", n[2]), el("td", "voto v-" + n[3], VOTO[n[3]] ?? n[3]));
        tbody.append(tr);
      }
      const thead = el("thead");
      const h = el("tr");
      ["Parlamentar", "Partido", "UF", "Voto"].forEach((t) => h.append(el("th", "", t)));
      thead.append(h);
      tabela.replaceChildren(thead, tbody);
    };
    // quantos sim/não por partido, com a orientação da bancada
    const partidos = new Map<string, Record<string, number>>();
    for (const n of nominais) {
      const p = partidos.get(n[1]) ?? {};
      p[n[3]] = (p[n[3]] ?? 0) + 1;
      partidos.set(n[1], p);
    }
    for (const [p, c] of [...partidos].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))) {
      const o = v.orientacoes[p];
      resumo.append(el("span", "chip", `${p}: ${c.sim ?? 0} sim, ${c.nao ?? 0} não${o ? ` (orientou ${VOTO[o] ?? o})` : ""}`));
    }
    if (v.orientacoes["Governo"]) resumo.append(el("span", "chip atual", `Governo orientou ${VOTO[v.orientacoes["Governo"]] ?? v.orientacoes["Governo"]}`));
    filtro.addEventListener("input", desenhar);
    desenhar();
    this.corpo.append(voltar, this.linhaVotacao({ ...v, temNominais: false }), resumo, filtro, tabela);
  }
}
