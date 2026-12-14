import { Participacao, type Voto } from "./participacao";
import { avisoAmostra, LIMITE_BASE_PEQUENA } from "../sim/amostra";
import { cardVoto, compartilhar } from "./compartilhar";
import { Seguindo } from "./seguindo";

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

export interface SerieReal {
  id: string; nome: string; unidade: string | null; grupo: string; fonte: string; indicador: string | null;
  nota: string | null; url: string; valores: [string, number][];
}

const GRUPO: Record<string, string> = {
  mercado: "Mercado", commodities: "Commodities", producao: "Produção", economia: "Economia", familias: "Famílias", violencia: "Violência", social: "Social",
  meio_ambiente: "Meio ambiente", servicos: "Serviços públicos", instituicoes: "Instituições", infraestrutura: "Infraestrutura",
};

/** O id (quinto item) entrou depois: arquivos antigos não têm, e aí não dá para seguir dali. */
type Nominal = [nome: string, partido: string, uf: string, voto: string, id?: string];

const VOTO: Record<string, string> = {
  sim: "Sim", nao: "Não", abstencao: "Abstenção", obstrucao: "Obstrução", ausente: "Ausente", licenca: "Licença/missão", presidente: "Presidente", outro: "Outro",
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

type Aba = "abertas" | "votos" | "real" | "seguindo";

const pct = (n: number, t: number) => `${Math.round((100 * n) / Math.max(1, t))}%`;

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export class Gaveta {
  private raiz = document.querySelector("#gaveta") as HTMLElement;
  private corpo = this.raiz.querySelector(".corpo") as HTMLElement;
  private abertas: Aberta[] = [];
  private indice: ItemIndice[] = [];
  private meses = new Map<string, Promise<Record<string, Nominal[]>>>();
  private aba: Aba = "abertas";
  private series: SerieReal[] = [];
  private iniciais: Record<string, { nome: string; inicial: number }> = {};

  readonly participacao = new Participacao();
  readonly seguindo: Seguindo;

  constructor(private base: string) {
    this.seguindo = new Seguindo(base);
    this.raiz.querySelector(".fechar")!.addEventListener("click", () => this.fechar());
    this.raiz.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach((b) =>
      b.addEventListener("click", () => this.abrir(b.dataset.aba as Aba)));
  }

  async carregar(): Promise<number> {
    const [a, i, s] = await Promise.all([
      fetch(this.base + "abertas.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(this.base + "votacoes/indice.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
      fetch(this.base + "series.json").then((r) => (r.ok ? r.json() : [])).catch(() => []),
    ]);
    this.abertas = a; this.indice = i; this.series = s;
    this.participacao.iniciar(() => {
      if (this.aba === "abertas" && this.raiz.classList.contains("aberta")) this.desenharAbertas(true);
      // entrou ou saiu: quem a pessoa segue passa a vir da conta (ou volta a ser só deste navegador)
      void this.seguindo.conta(this.participacao.logado).then(() => {
        if (this.aba === "seguindo" && this.raiz.classList.contains("aberta")) void this.seguindo.desenhar(this.corpo);
      });
    });
    void this.participacao.pronto.then(() => {
      this.seguindo.chavePush = this.participacao.config?.push ?? null;
      this.seguindo.loginDisponivel = this.participacao.disponivel;
    });
    this.seguindo.pedirLogin = () => this.participacao.entrar();
    this.participacao.nomeParlamentar = (id) => this.seguindo.nomeDe(id);
    return this.abertas.filter((x) => x.estado === "aberta").length;
  }

  /** "PL 1/2026: título" de uma proposição da pauta, para a lista de votos da pessoa. */
  tituloDe(id: string): string | undefined {
    const a = this.abertas.find((x) => x.id === id);
    return a ? `${a.sigla}: ${a.titulo ?? a.ementa ?? ""}`.replace(/: $/, "") : undefined;
  }

  /** Nome e link oficial de cada série, para a linha do tempo mostrar "dado oficial" com a fonte. */
  /** Séries reais já carregadas (para os balões de crimes do mapa). */
  seriesReais(): readonly SerieReal[] { return this.series; }

  infoSeries(): Map<string, { nome: string; url: string; unidade: string | null }> {
    return new Map(this.series.map((x) => [x.id, { nome: x.nome, url: x.url, unidade: x.unidade }]));
  }

  /** Valores iniciais da simulação, para comparar com a série real que mede o mesmo indicador. */
  definirIndicadores(lista: { id: string; nome: string; inicial: number }[]) {
    this.iniciais = Object.fromEntries(lista.map((i) => [i.id, i]));
  }

  abrir(aba: Aba, busca = "") {
    this.aba = aba;
    this.raiz.classList.add("aberta");
    this.raiz.querySelectorAll<HTMLButtonElement>("[data-aba]").forEach((b) => b.classList.toggle("ativa", b.dataset.aba === aba));
    if (aba === "abertas") this.desenharAbertas();
    else if (aba === "real") this.desenharReal();
    else if (aba === "seguindo") void this.seguindo.desenhar(this.corpo);
    else this.desenharBusca(busca);
  }

  fechar() { this.raiz.classList.remove("aberta"); }

  /** Abre a aba de votos já filtrada por uma proposição (clique numa lei da linha do tempo). */
  verProposicao(id: string) { this.abrir("votos", id); }

  /** Proposição em que a pessoa acabou de votar: o cartão dela mostra "Voto registrado!" e os botões de compartilhar. */
  private recemVotado: string | null = null;
  private rolarParaRecem = false;

  /** `manterRolagem`: redesenho depois de um voto, sem a lista voltar ao topo. */
  private desenharAbertas(manterRolagem = false) {
    const rolagem = this.corpo.scrollTop;
    this.corpo.replaceChildren();
    const abertas = this.abertas.filter((a) => a.estado === "aberta");
    const encerradas = this.abertas.filter((a) => a.estado === "encerrada").slice(-10).reverse();
    this.corpo.append(el("p", "explica",
      "Proposições na pauta do Plenário da Câmara. O voto aqui abre quando a proposição entra na pauta e fecha no dia em que os deputados votam."));
    const p = this.participacao;
    if (p.disponivel && p.participantes < LIMITE_BASE_PEQUENA) {
      const n = p.participantes;
      const selo = el("p", "base-pequena",
        n === 0 ? "Ninguém votou ainda. Seja a primeira pessoa." :
        `${n.toLocaleString("pt-BR")} ${n === 1 ? "pessoa votou" : "pessoas votaram"} até agora. A base ainda é pequena: os placares mostram quem participa, não o Brasil.`);
      this.corpo.append(selo);
    }
    if (p.disponivel) {
      const conta = el("div", "conta");
      if (p.logado) {
        if (p.perfil?.completo) conta.append(el("span", "", "Você está participando."));
        else {
          const passo = el("button", "entrar", "Para votar: termine o passo a passo");
          passo.onclick = () => p.pedirPerfil();
          conta.append(passo);
        }
        const acoesConta = el("span", "acoes-conta");
        if (p.perfil?.completo) {
          const editar = el("button", "link", "Meu perfil");
          editar.onclick = () => p.pedirPerfil();
          acoesConta.append(editar);
        }
        const sair = el("button", "link", "Sair");
        sair.onclick = () => p.sair();
        acoesConta.append(sair);
        conta.append(acoesConta);
      } else {
        const entrar = el("button", "entrar", "Quero participar");
        entrar.onclick = () => p.pedirPerfil();
        conta.append(entrar);
      }
      this.corpo.append(conta);
    }
    if (abertas.length === 0) this.corpo.append(el("p", "vazio", "Nada em votação agora."));
    for (const a of abertas) this.corpo.append(this.cartao(a));
    if (encerradas.length) {
      this.corpo.append(el("h3", "subtitulo", "Votadas recentemente"));
      for (const a of encerradas) this.corpo.append(this.cartao(a));
    }
    if (manterRolagem) this.corpo.scrollTop = rolagem;
    // Logo depois do voto, traz o "Voto registrado!" para a tela, sem pular o resto da lista.
    if (this.rolarParaRecem) {
      this.rolarParaRecem = false;
      this.corpo.querySelector(".compartilhar-voto.recem")?.scrollIntoView({ block: "nearest", behavior: "smooth" });
    }
  }

  /** Abre a pauta e leva até uma proposição (link compartilhado), destacando o cartão. */
  mostrarProposicao(id: string) {
    this.abrir("abertas");
    const c = document.getElementById(`p-${id}`);
    if (!c) return;
    c.scrollIntoView({ block: "start" });
    c.classList.add("destacada");
    setTimeout(() => c.classList.remove("destacada"), 4000);
  }

  /**
   * Compartilhar o próprio voto: imagem pelo menu do aparelho, WhatsApp ou link copiado. É sempre escolha da pessoa;
   * o link (/p/<id>) leva só à proposição e não diz quem votou nem como (ADR-4).
   */
  private compartilharVoto(a: Aberta, meu: Voto): HTMLElement {
    const rot = { sim: "SIM", nao: "NÃO", abstencao: "ABSTENÇÃO" }[meu];
    const url = `${location.origin}/p/${encodeURIComponent(a.id)}`;
    const titulo = a.titulo ?? a.ementa ?? a.id;
    let situacao: string, texto: string, chamada: string | null = null;
    if (a.estado === "aberta") {
      situacao = "A Câmara ainda vai votar.";
      texto = `Votei ${rot} no ${a.sigla} antes dos deputados. E você?`;
    } else {
      const camara = a.aprovadaNaCamara ? "aprovou" : "rejeitou";
      situacao = `Depois, a Câmara ${camara.toUpperCase()}.`;
      texto = `Votei ${rot} no ${a.sigla}, e a Câmara ${camara}. E você, votaria como?`;
      if (meu !== "abstencao" && a.aprovadaNaCamara !== null)
        chamada = (meu === "sim") === a.aprovadaNaCamara ? "A Câmara decidiu como você." : "A Câmara decidiu diferente de você.";
    }
    const caixa = el("div", "compartilhar-voto" + (this.recemVotado === a.id ? " recem" : ""));
    if (this.recemVotado === a.id) {
      caixa.append(el("strong", "", "Voto registrado!"), el("p", "", "Chame mais gente para votar antes dos deputados."));
    } else if (a.estado === "encerrada") {
      const p = el("p", "resultado-voto");
      p.append(el("b", "", `Você votou ${rot}.`), document.createTextNode(` A Câmara ${a.aprovadaNaCamara ? "aprovou" : "rejeitou"}.${chamada ? ` ${chamada}` : ""}`));
      caixa.append(p);
    }
    const msg = el("p", "msg");
    const botoes = el("div", "botoes-compartilhar");
    const img = el("button", "compartilhar", "Compartilhar");
    img.onclick = async () => { msg.textContent = await compartilhar({ imagem: cardVoto(`Votei ${rot}`, a.sigla, titulo, situacao), arquivo: `voto-${a.id}.png`, texto, url }); };
    const zap = el("a", "botao-zap", "WhatsApp");
    zap.href = `https://wa.me/?text=${encodeURIComponent(`${texto} ${url}`)}`;
    zap.target = "_blank"; zap.rel = "noopener";
    const copiar = el("button", "botao-link", "Copiar link");
    copiar.onclick = async () => {
      try { await navigator.clipboard.writeText(url); msg.textContent = "Link copiado."; } catch { msg.textContent = url; }
    };
    botoes.append(img, zap, copiar);
    caixa.append(botoes, msg);
    return caixa;
  }

  private cartao(a: Aberta): HTMLElement {
    const c = el("article", "proposta " + a.estado);
    c.id = `p-${a.id}`;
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
      const p = this.participacao;
      const meu = p.votos[a.id];
      const msg = el("p", "msg-voto");
      for (const [v, rotulo] of [["sim", "Sim"], ["nao", "Não"], ["abstencao", "Abstenção"]] as [Voto, string][]) {
        const b = el("button", meu === v ? "escolhido" : "", rotulo);
        if (!p.disponivel) {
          b.disabled = true;
          b.title = "O voto abre quando o login da plataforma estiver no ar.";
        } else {
          b.onclick = async () => {
            if (!p.logado || !p.perfil?.completo) return p.pedirPerfil();
            this.recemVotado = a.id;
            this.rolarParaRecem = true;
            const erro = await p.votar(a.id, v);
            if (erro) { this.recemVotado = null; this.rolarParaRecem = false; msg.textContent = erro; }
          };
        }
        votar.append(b);
      }
      if (meu) msg.textContent = "Seu voto pode ser trocado até a Câmara votar.";
      const comp = meu ? this.compartilharVoto(a, meu) : null;
      if (!meu && !p.disponivel) msg.textContent = "O voto abre com o login (em breve).";
      const pl = p.placar[a.id];
      const placar = el("div", "placar-popular");
      if (p.disponivel) {
        const av = avisoAmostra(pl, p.config!.minimoPlacar);
        if (pl?.sim !== undefined) {
          placar.append(el("p", "", `Na plataforma: ${pct(pl.sim, pl.total)} sim · ${pct(pl.nao ?? 0, pl.total)} não · ${pct(pl.abstencao ?? 0, pl.total)} abstenção (${pl.total} votos)`));
          if (pl.pico) {
            const sp = pl.pico.semPico, dia = new Date(pl.pico.dia + "T12:00:00Z").toLocaleDateString("pt-BR", { timeZone: "UTC" });
            placar.append(el("p", "aviso-amostra pico",
              `Pico em análise: ${pl.pico.votos} votos em ${dia}, quando o normal seria cerca de ${Math.round(pl.pico.esperado)}. `
              + `Sem os votos desse dia: ${pct(sp.sim, sp.total)} sim · ${pct(sp.nao, sp.total)} não · ${pct(sp.abstencao, sp.total)} abstenção (${sp.total} votos).`));
          }
        }
        const aviso = el("p", "aviso-amostra nivel-" + av.nivel + (av.empate ? " empate" : ""), av.texto);
        if (av.progresso !== undefined) {
          const barra = el("span", "progresso");
          const i = el("i");
          i.style.width = `${Math.round(av.progresso * 100)}%`;
          barra.append(i);
          aviso.append(barra);
        }
        placar.append(aviso);
        if (av.nivel !== "faltam") placar.append(el("p", "nota-amostra", "Quem vota aqui escolheu participar; não é uma amostra sorteada da população."));
      }
      votar.append(msg);
      c.append(votar);
      if (comp) c.append(comp);
      c.append(placar);
    } else {
      // Já votada pela Câmara: quem votou aqui antes vê o próprio voto ao lado do resultado e pode compartilhar.
      const meu = this.participacao.votos[a.id];
      if (meu) c.append(this.compartilharVoto(a, meu));
      if (a.votacaoCamara) {
        const b = el("button", "ver-votos", "Ver como cada deputado votou");
        b.onclick = () => this.abrir("votos", a.votacaoCamara!);
        c.append(b);
      }
    }
    if (a.fontes.length) {
      const f = el("div", "fontes");
      a.fontes.forEach((x) => f.append(link(x)));
      c.append(f);
    }
    return c;
  }

  private desenharReal() {
    this.corpo.replaceChildren();
    this.corpo.append(el("p", "explica",
      "Números reais publicados por fontes oficiais, atualizados todo dia. Onde a série mede um indicador da simulação, aparece o valor de partida usado."));
    if (this.series.length === 0) { this.corpo.append(el("p", "vazio", "Séries ainda não coletadas.")); return; }
    const num = (v: number, u: string | null) => u === "R$"
      ? v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", minimumFractionDigits: 2, maximumFractionDigits: 2 })
      : v.toLocaleString("pt-BR", { maximumFractionDigits: Math.abs(v) >= 1000 ? 0 : Math.abs(v) < 1 ? 3 : 2 });
    for (const g of Object.keys(GRUPO)) {
      const doGrupo = this.series.filter((s) => s.grupo === g && s.valores.length);
      if (!doGrupo.length) continue;
      this.corpo.append(el("h3", "subtitulo", GRUPO[g]));
      const grade = el("div", "grade-real");
      for (const s of doGrupo) {
        const [data, v] = s.valores[s.valores.length - 1];
        const alvo = new Date(data + "T00:00:00Z"); alvo.setUTCFullYear(alvo.getUTCFullYear() - 1);
        const anoAtras = [...s.valores].reverse().find(([d]) => new Date(d + "T00:00:00Z") <= alvo);
        const c = el("article", "real");
        c.append(el("span", "nome", s.nome));
        const linha = el("div", "linha");
        linha.append(el("strong", "", num(v, s.unidade)));
        if (s.unidade && s.unidade !== "R$") linha.append(el("span", "unidade", s.unidade));
        c.append(linha);
        if (anoAtras) {
          const d = v - anoAtras[1];
          c.append(el("span", "delta", `${d >= 0 ? "▲" : "▼"} ${num(Math.abs(d), s.unidade)} em 12 meses`));
        }
        c.append(this.sparkline(s.valores.map((x) => x[1])));
        const pe = el("div", "pe");
        pe.append(el("time", "", dt(data)));
        pe.append(link({ titulo: "fonte", url: s.url }));
        c.append(pe);
        const ini = s.indicador ? this.iniciais[s.indicador] : undefined;
        if (ini) c.append(el("span", "sim", `simulação parte de ${num(ini.inicial, s.unidade)}`));
        if (s.nota) c.title = s.nota;
        grade.append(c);
      }
      this.corpo.append(grade);
    }
  }

  private sparkline(vs: number[]): SVGSVGElement {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 100 28");
    svg.setAttribute("preserveAspectRatio", "none");
    svg.classList.add("spark");
    const min = Math.min(...vs), max = Math.max(...vs);
    const pts = vs.map((v, i) => `${(i / Math.max(1, vs.length - 1)) * 100},${26 - (max === min ? 12 : ((v - min) / (max - min)) * 24)}`);
    const pl = document.createElementNS(ns, "polyline");
    pl.setAttribute("points", pts.join(" "));
    svg.append(pl);
    return svg;
  }

  private mes(m: string) {
    if (!this.meses.has(m))
      this.meses.set(m, fetch(`${this.base}votacoes/${m}.json`).then((r) => (r.ok ? r.json() : {})).catch(() => ({})));
    return this.meses.get(m)!;
  }

  private soNominais = true;

  private desenharBusca(inicial: string) {
    this.corpo.replaceChildren();
    const campo = el("input", "busca") as HTMLInputElement;
    campo.type = "search";
    campo.placeholder = "Nome do parlamentar, partido, UF ou proposição";
    campo.value = inicial;
    const resultado = el("div", "resultado");
    // A maioria das votações é simbólica (sem voto registrado por parlamentar); por padrão só as nominais aparecem.
    const soNominais = el("label", "filtro-nominais");
    const caixa = el("input") as HTMLInputElement;
    caixa.type = "checkbox"; caixa.checked = this.soNominais;
    soNominais.append(caixa, document.createTextNode(" Só votações com o voto de cada parlamentar"));
    caixa.onchange = () => { this.soNominais = caixa.checked; void atualizar(); };
    this.corpo.append(el("p", "explica",
      "Votos nominais publicados pela Câmara e pelo Senado. Busque um parlamentar para ver como ele votou em tudo, ou abra uma votação. Toque em “☆ Seguir” para acompanhar os votos, as ausências e os gastos dele em “Seguindo”."), campo, soNominais, resultado);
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
    const votacoes = this.indice.filter((v) => (!this.soNominais || v.temNominais) && (!q || semAcento([v.id, v.descricao, ...v.proposicoes, ...v.titulos].join(" ")).includes(q)));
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
          const sum = el("summary", "", `${p.info[0]} · ${p.info[1]}-${p.info[2]} · ${p.votos.length} votações `);
          if (p.info[4]) sum.append(this.seguindo.botao(p.info[4], p.info[0]));
          d.append(sum);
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
    // buscando um nome, a lista de votações vazia só confunde: o que importa são os parlamentares acima
    if (votacoes.length === 0 && saida.length > 0) return saida;
    saida.push(el("h3", "subtitulo", `Votações (${votacoes.length})`));
    if (votacoes.length === 0) saida.push(el("p", "vazio", "Nenhuma votação nem parlamentar encontrado."));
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
    const total = v.placar.sim + v.placar.nao + v.placar.abstencao + v.placar.outros;
    // Votação simbólica: o presidente anuncia o resultado sem registrar o voto de cada parlamentar.
    a.append(el("p", "placar", total === 0 && !v.temNominais
      ? `Votação simbólica: sem placar nem voto de cada parlamentar${v.procedimental ? " · procedimento" : ""}`
      : `Sim ${v.placar.sim} · Não ${v.placar.nao} · Abst. ${v.placar.abstencao}${v.placar.outros ? ` · Outros ${v.placar.outros}` : ""}${v.procedimental ? " · procedimento" : ""}`));
    if (v.temNominais) {
      const b = el("button", "ver-votos", "Ver o voto de cada parlamentar");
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
        const seguir = el("td", "col-seguir");
        if (n[4]) seguir.append(this.seguindo.botao(n[4], n[0]));
        tr.append(el("td", "", n[0]), el("td", "", n[1]), el("td", "", n[2]), el("td", "voto v-" + n[3], VOTO[n[3]] ?? n[3]), seguir);
        tbody.append(tr);
      }
      const thead = el("thead");
      const h = el("tr");
      ["Parlamentar", "Partido", "UF", "Voto", ""].forEach((t) => h.append(el("th", "", t)));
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
