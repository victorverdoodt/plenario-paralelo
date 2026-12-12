import {
  arquivoDe, idValido, marca, MAX_SEGUINDO, naoVistos, ROTULO_TIPO, TIPOS,
  type Atividade, type Evento, type ItemIndice, type TipoEvento,
} from "../seguir";

// Seguir deputados e senadores: votos nominais, ausências e gastos da cota parlamentar de quem a pessoa escolheu.
//
// Quem a pessoa segue fica só neste navegador (localStorage), sem conta e sem nada no servidor: seguir um parlamentar
// diz muito sobre a opinião política de alguém (LGPD, art. 5º, II), e a conta guarda o mínimo (ADR-4). A central de
// notificações compara a atividade publicada todo dia (parlamentares/<id>.json) com o que já foi visto aqui.
//
// Notificação no aparelho (web push) é opcional: ao ligar, o navegador cria uma inscrição anônima do serviço de push
// dele, e o servidor guarda essa inscrição com a lista de quem é seguido, sem ligar a conta nem e-mail. A rodada
// diária manda no máximo um aviso por dia. Desligar apaga a inscrição.

const CHAVE_SEGUINDO = "pp.seguindo";
const CHAVE_VISTOS = "pp.vistos";
const CHAVE_TIPOS = "pp.tipos";
const CHAVE_PUSH = "pp.push";

const fmtData = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", timeZone: "UTC" });
const dt = (s: string) => fmtData.format(new Date(s + "T00:00:00Z"));
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

function ler<T>(chave: string, padrao: T): T {
  try { const v = localStorage.getItem(chave); return v ? (JSON.parse(v) as T) : padrao; } catch { return padrao; }
}
function gravar(chave: string, valor: unknown) {
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch { /* modo privado sem armazenamento: vale só nesta aba */ }
}

export class Seguindo {
  ids: string[] = ler<string[]>(CHAVE_SEGUINDO, []).filter(idValido);
  private vistos = ler<Record<string, string>>(CHAVE_VISTOS, {});
  tipos: TipoEvento[] = ler<TipoEvento[]>(CHAVE_TIPOS, [...TIPOS]).filter((t) => TIPOS.includes(t));
  private atividades = new Map<string, Atividade | null>();
  private indice: Promise<ItemIndice[]> | null = null;
  /** Chave pública VAPID do servidor (de /api/config); sem ela, o push fica escondido. */
  chavePush: string | null = null;
  /** Avisa o topo (contador) e a gaveta (redesenho) quando algo muda. */
  aoMudar: () => void = () => {};

  constructor(private base: string) {}

  /** Carrega a atividade de quem é seguido (para o contador de novidades no topo). */
  async iniciar() {
    await Promise.all(this.ids.map((id) => this.atividade(id)));
    this.aoMudar();
  }

  segue(id: string) { return this.ids.includes(id); }

  /** Eventos novos de quem é seguido, dos tipos escolhidos. */
  novidades(): number {
    let n = 0;
    for (const id of this.ids) { const a = this.atividades.get(id); if (a) n += naoVistos(a.eventos, this.vistos, this.tipos).length; }
    return n;
  }

  async alternar(id: string): Promise<string | null> {
    if (this.segue(id)) {
      this.ids = this.ids.filter((x) => x !== id);
    } else {
      if (this.ids.length >= MAX_SEGUINDO) return `Dá para seguir até ${MAX_SEGUINDO} parlamentares.`;
      this.ids = [...this.ids, id];
      // Quem acabou de seguir começa sem novidades: o que já aconteceu fica no histórico, sem virar alerta.
      const a = await this.atividade(id);
      if (a) { for (const e of a.eventos) this.vistos[e.id] = marca(e); }
    }
    gravar(CHAVE_SEGUINDO, this.ids);
    this.limparVistos();
    gravar(CHAVE_VISTOS, this.vistos);
    void this.sincronizarPush();
    this.aoMudar();
    return null;
  }

  /** Botão "Seguir" para pôr ao lado de um parlamentar em qualquer lista do site. */
  botao(id: string, nome: string): HTMLButtonElement {
    const b = el("button", "seguir");
    const pintar = () => {
      const s = this.segue(id);
      b.textContent = s ? "★ Seguindo" : "☆ Seguir";
      b.classList.toggle("ativo", s);
      b.setAttribute("aria-pressed", String(s));
      b.title = s ? `Deixar de seguir ${nome}` : `Receber os votos, as ausências e os gastos de ${nome}`;
    };
    pintar();
    b.onclick = async (ev) => {
      ev.preventDefault(); ev.stopPropagation();
      const erro = await this.alternar(id);
      if (erro) b.title = erro;
      pintar();
    };
    return b;
  }

  // ---------- dados ----------

  private atividade(id: string): Promise<Atividade | null> {
    if (this.atividades.has(id)) return Promise.resolve(this.atividades.get(id)!);
    return fetch(this.base + "parlamentares/" + arquivoDe(id))
      .then((r) => (r.ok ? r.json() : null)).catch(() => null)
      .then((a: Atividade | null) => {
        // os ids dos eventos são por parlamentar ("voto:camara:1-2" é o mesmo para todos): a marca de lido leva o dono
        if (a) a.eventos = a.eventos.map((e) => ({ ...e, id: e.id + "@" + id }));
        this.atividades.set(id, a);
        return a;
      });
  }

  private carregarIndice(): Promise<ItemIndice[]> {
    this.indice ??= fetch(this.base + "parlamentares/indice.json")
      .then((r) => (r.ok ? r.json() : { parlamentares: [] })).then((x) => x.parlamentares ?? []).catch(() => []);
    return this.indice;
  }

  /** Marcas de lido de quem não é mais seguido ou de eventos que saíram da janela não precisam ficar guardadas. */
  private limparVistos() {
    const vivos = new Set<string>();
    for (const id of this.ids) for (const e of this.atividades.get(id)?.eventos ?? []) vivos.add(e.id);
    const carregados = this.ids.every((id) => this.atividades.has(id));
    if (!carregados) return;
    for (const k of Object.keys(this.vistos)) if (!vivos.has(k)) delete this.vistos[k];
  }

  marcarTudoLido() {
    for (const id of this.ids) for (const e of this.atividades.get(id)?.eventos ?? []) this.vistos[e.id] = marca(e);
    gravar(CHAVE_VISTOS, this.vistos);
    this.aoMudar();
  }

  // ---------- tela ----------

  async desenhar(corpo: HTMLElement) {
    corpo.replaceChildren(el("p", "explica",
      "Siga deputados e senadores e veja aqui cada voto nominal no Plenário, os dias em que faltaram às votações e os gastos " +
      "da cota parlamentar, com o link oficial. Quem você segue fica só neste navegador."));
    const [indice] = await Promise.all([this.carregarIndice(), ...this.ids.map((id) => this.atividade(id))]);
    corpo.append(this.campoBusca(indice, corpo));
    corpo.append(this.filtros(corpo));
    if (this.chavePush && "serviceWorker" in navigator && "PushManager" in window) corpo.append(this.caixaPush());

    if (this.ids.length === 0) {
      corpo.append(el("p", "vazio", "Você ainda não segue ninguém. Busque pelo nome acima ou toque em “☆ Seguir” em “Como votaram”."));
      return;
    }
    corpo.append(el("h3", "subtitulo", `Seguindo (${this.ids.length})`));
    const lista = el("div", "seguidos");
    for (const id of this.ids) lista.append(this.cartaoSeguido(id, indice.find((p) => p.id === id)));
    corpo.append(lista);

    const eventos: (Evento & { quem: string })[] = [];
    for (const id of this.ids) {
      const a = this.atividades.get(id);
      if (a) for (const e of a.eventos) if (this.tipos.includes(e.tipo)) eventos.push({ ...e, quem: a.nome });
    }
    eventos.sort((x, y) => y.data.localeCompare(x.data) || x.quem.localeCompare(y.quem, "pt-BR"));
    const novos = new Set(this.ids.flatMap((id) => naoVistos(this.atividades.get(id)?.eventos ?? [], this.vistos, this.tipos).map((e) => e.id)));
    const cab = el("div", "cab-novidades");
    cab.append(el("h3", "subtitulo", novos.size ? `Novidades (${novos.size} ${novos.size === 1 ? "nova" : "novas"})` : "Novidades"));
    corpo.append(cab);
    if (!eventos.length) corpo.append(el("p", "vazio", "Nada nos últimos 90 dias com os filtros escolhidos."));
    for (const e of eventos.slice(0, 150)) corpo.append(this.linhaEvento(e, novos.has(e.id)));
    if (eventos.length > 150) corpo.append(el("p", "vazio", `Mais ${eventos.length - 150} acontecimentos mais antigos.`));
    // abrir a central conta como ler: o destaque "novo" fica nesta abertura, o contador do topo zera
    if (novos.size) this.marcarTudoLido();
  }

  private campoBusca(indice: ItemIndice[], corpo: HTMLElement): HTMLElement {
    const caixa = el("div", "busca-seguir");
    const campo = el("input", "busca") as HTMLInputElement;
    campo.type = "search";
    campo.placeholder = "Seguir deputado ou senador: nome, partido ou UF";
    const res = el("div", "resultado-seguir");
    campo.addEventListener("input", () => {
      const q = semAcento(campo.value.trim());
      res.replaceChildren();
      if (q.length < 2) return;
      const achados = indice.filter((p) => semAcento(`${p.nome} ${p.partido ?? ""} ${p.uf ?? ""}`).includes(q)).slice(0, 12);
      if (!achados.length) res.append(el("p", "vazio", indice.length ? "Ninguém encontrado." : "A lista de parlamentares ainda não foi publicada."));
      for (const p of achados) {
        const linha = el("div", "achado");
        linha.append(el("span", "", `${p.nome} · ${p.casa === "camara" ? "Dep." : "Sen."} ${p.partido ?? ""}-${p.uf ?? ""}`));
        const b = this.botao(p.id, p.nome);
        b.addEventListener("click", () => setTimeout(() => void this.desenhar(corpo), 0));
        linha.append(b);
        res.append(linha);
      }
    });
    caixa.append(campo, res);
    return caixa;
  }

  private filtros(corpo: HTMLElement): HTMLElement {
    const f = el("div", "filtros-seguir");
    f.append(el("span", "", "Mostrar e avisar:"));
    for (const t of TIPOS) {
      const l = el("label", "chip-filtro");
      const c = el("input") as HTMLInputElement;
      c.type = "checkbox"; c.checked = this.tipos.includes(t);
      c.onchange = () => {
        this.tipos = c.checked ? [...this.tipos, t] : this.tipos.filter((x) => x !== t);
        gravar(CHAVE_TIPOS, this.tipos);
        void this.sincronizarPush();
        this.aoMudar();
        void this.desenhar(corpo);
      };
      l.append(c, document.createTextNode(" " + ROTULO_TIPO[t]));
      f.append(l);
    }
    return f;
  }

  private cartaoSeguido(id: string, p?: ItemIndice): HTMLElement {
    const a = this.atividades.get(id);
    const nome = a?.nome ?? p?.nome ?? id;
    const c = el("article", "seguido");
    const topo = el("div", "topo-seguido");
    const quem = el("div", "quem");
    const link = el("a", "", nome);
    const url = a?.url ?? p?.url;
    if (url) { link.href = url; link.target = "_blank"; link.rel = "noopener"; }
    quem.append(link, el("span", "casa", `${(a?.casa ?? p?.casa) === "senado" ? "Senador(a)" : "Deputado(a)"} · ${a?.partido ?? p?.partido ?? ""}-${a?.uf ?? p?.uf ?? ""}`));
    topo.append(quem, this.botao(id, nome));
    c.append(topo);
    const r = a?.resumo ?? p?.resumo;
    if (!r) { c.append(el("p", "vazio", "Sem atividade publicada (fora do mandato?).")); return c; }
    const presenca = r.votacoes ? Math.round((100 * r.votou) / r.votacoes) : null;
    const linha = el("p", "resumo-seguido");
    linha.textContent = (presenca === null ? "Nenhuma votação nominal" : `Votou em ${r.votou} de ${r.votacoes} votações nominais (${presenca}%)`)
      + (r.justificadas ? `, ${r.justificadas} com ausência justificada` : "")
      + (r.gastos > 0 ? ` · Cota parlamentar: ${reais(r.gastos)} nos últimos meses` : "");
    c.append(linha);
    return c;
  }

  private linhaEvento(e: Evento & { quem: string }, novo: boolean): HTMLElement {
    const art = el("article", `evento-seguido tipo-${e.tipo}${novo ? " novo" : ""}${e.voto ? " voto-" + e.voto : ""}`);
    const cab = el("header");
    cab.append(el("strong", "", e.quem), el("time", "", dt(e.data)));
    if (novo) cab.append(el("span", "selo-novo", "novo"));
    art.append(cab, el("p", "titulo-evento", e.titulo));
    if (e.texto) art.append(el("p", "texto-evento", e.texto));
    if (e.url) {
      const a = el("a", "", e.tipo === "gasto" ? "Documento da maior despesa" : "Dados oficiais");
      a.href = e.url; a.target = "_blank"; a.rel = "noopener";
      art.append(a);
    }
    return art;
  }

  // ---------- notificação no aparelho (web push) ----------

  get pushLigado() { return ler<boolean>(CHAVE_PUSH, false); }

  private caixaPush(): HTMLElement {
    const caixa = el("div", "caixa-push");
    const msg = el("p", "msg");
    const b = el("button", "entrar");
    const pintar = () => {
      b.textContent = this.pushLigado ? "Desligar avisos neste aparelho" : "Receber avisos neste aparelho";
      b.classList.toggle("ligado", this.pushLigado);
    };
    pintar();
    b.onclick = async () => {
      b.disabled = true;
      msg.textContent = this.pushLigado ? await this.desligarPush() : await this.ligarPush();
      b.disabled = false;
      pintar();
    };
    caixa.append(b, el("p", "nota-push",
      "No máximo um aviso por dia, depois da coleta da manhã. O servidor guarda só a inscrição anônima do navegador e quem você segue, " +
      "sem conta nem e-mail. No iPhone, funciona com o site adicionado à Tela de Início."), msg);
    return caixa;
  }

  private async registro() {
    return navigator.serviceWorker.register("/sw.js");
  }

  async ligarPush(): Promise<string> {
    try {
      if (await Notification.requestPermission() !== "granted") return "O navegador não deu permissão para avisos.";
      const reg = await this.registro();
      await navigator.serviceWorker.ready;
      const inscricao = (await reg.pushManager.getSubscription())
        ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: chaveBinaria(this.chavePush!) });
      const erro = await this.enviarInscricao(inscricao);
      if (erro) return erro;
      gravar(CHAVE_PUSH, true);
      return "Pronto: os avisos chegam neste aparelho.";
    } catch (e) {
      console.error(e);
      return "Este navegador não conseguiu ligar os avisos.";
    }
  }

  async desligarPush(): Promise<string> {
    gravar(CHAVE_PUSH, false);
    try {
      const reg = await navigator.serviceWorker.getRegistration();
      const inscricao = await reg?.pushManager.getSubscription();
      if (inscricao) {
        await fetch("/api/notificacoes/cancelar", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint: inscricao.endpoint }),
        }).catch(() => null);
        await inscricao.unsubscribe();
      }
    } catch (e) { console.error(e); }
    return "Avisos desligados. A inscrição foi apagada do servidor.";
  }

  /** Com o push ligado, quem é seguido e os tipos escolhidos vão para o servidor (é o que o envio diário usa). */
  private async sincronizarPush() {
    if (!this.pushLigado || !("serviceWorker" in navigator)) return;
    const reg = await navigator.serviceWorker.getRegistration();
    const inscricao = await reg?.pushManager.getSubscription();
    if (inscricao) await this.enviarInscricao(inscricao);
  }

  private async enviarInscricao(inscricao: PushSubscription): Promise<string | null> {
    const r = await fetch("/api/notificacoes", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ inscricao: inscricao.toJSON(), seguindo: this.ids, tipos: this.tipos }),
    }).catch(() => null);
    if (!r) return "Sem conexão com o servidor.";
    if (!r.ok) return ((await r.json().catch(() => null)) as { erro?: string } | null)?.erro ?? "O servidor recusou a inscrição.";
    return null;
  }
}

/** Chave pública VAPID (base64url) → bytes, como o PushManager pede. */
function chaveBinaria(b64: string): Uint8Array<ArrayBuffer> {
  const p = b64.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(b64.length / 4) * 4, "=");
  const bin = atob(p);
  const out = new Uint8Array(new ArrayBuffer(bin.length));
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
