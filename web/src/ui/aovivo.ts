// "Ao vivo": a faixa de números no estilo dos telejornais, os balões que aparecem no mapa contando o que
// acontece em cada estado e as camadas que pintam o chão por violência, pobreza, renda ou temperatura.
// Tudo é calculado a partir da sociedade escolhida no dia simulado (sim/impacto.ts) e do tempo real (ui/clima.ts).
import * as THREE from "three";
import { UFS, POR_UF, type Uf } from "../dados/geografia";
import type { Mundo } from "../cena/mundo";
import type { EstadoDia, Evento, IndicadorInfo, Resultado } from "../tipos";
import {
  FONTES_IMPACTO, impactoBrasil, multiplicadores, pessoas, ritmo, sortearUf, type ImpactoBrasil, type ImpactoUf,
} from "../sim/impacto";
import { buscarAr, buscarTempo, descreverTempo, type TempoCapital } from "./clima";
import { formatar, rotulo } from "./painel";
import { rng } from "../cena/aleatorio";

const POPULACOES = Object.fromEntries(UFS.map((u) => [u.uf, u.populacao]));
const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 });
const pct = (v: number) => v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) + "%";
const nomeUf = (uf: string) => POR_UF.get(uf as Uf)?.capital ?? uf;

type Camada = "normal" | "violencia" | "pobreza" | "renda" | "desigualdade" | "educacao" | "desmatamento" | "clima" | "ar";
const CAMADAS: { id: Camada; nome: string }[] = [
  { id: "normal", nome: "Normal" },
  { id: "violencia", nome: "Violência" },
  { id: "pobreza", nome: "Pobreza" },
  { id: "renda", nome: "Renda" },
  { id: "desigualdade", nome: "Desigualdade" },
  { id: "educacao", nome: "Educação" },
  { id: "desmatamento", nome: "Desmatamento" },
  { id: "clima", nome: "Temperatura agora" },
  { id: "ar", nome: "Ar agora" },
];

/** Escalas fixas (não mudam com o dia), para que a cor mude quando a simulação muda. */
const ESCALAS: Record<Exclude<Camada, "normal" | "desmatamento">, { min: number; max: number; de: string; ate: string; fmt: (v: number) => string }> = {
  violencia: { min: 5, max: 45, de: "#fff3c4", ate: "#d7263d", fmt: (v) => v.toFixed(0) + " por 100 mil" },
  pobreza: { min: 8, max: 52, de: "#e8f6ee", ate: "#7a3db8", fmt: (v) => v.toFixed(0) + "%" },
  renda: { min: 1200, max: 3200, de: "#fde2c8", ate: "#178f5a", fmt: (v) => reais(v) },
  clima: { min: 14, max: 36, de: "#5aa9ff", ate: "#ff5a36", fmt: (v) => v.toFixed(0) + " °C" },
  desigualdade: { min: 0.42, max: 0.58, de: "#e3f1fb", ate: "#b5179e", fmt: (v) => "Gini " + v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) },
  educacao: { min: 4.2, max: 6.2, de: "#fbe3d4", ate: "#1d6fb8", fmt: (v) => "Ideb " + v.toLocaleString("pt-BR", { maximumFractionDigits: 1 }) },
  // PM2,5 em µg/m³: a OMS recomenda até 15 na média de 24 horas.
  ar: { min: 0, max: 50, de: "#d8f3dc", ate: "#6a040f", fmt: (v) => v.toFixed(0) + " µg/m³" },
};

/** Explicação de cada camada, no título da legenda. */
const NOTAS: Partial<Record<Camada, string>> = {
  desigualdade: FONTES_IMPACTO.gini.titulo + ". A simulação aplica a cada estado a variação do Gini nacional.",
  educacao: FONTES_IMPACTO.ideb.titulo + ". A simulação aplica a cada estado a variação do indicador de educação.",
  ar: FONTES_IMPACTO.ar.titulo + ". A OMS recomenda até 15 µg/m³ na média de 24 horas.",
};

const DESM = { de: "#e7f2dc", ate: "#8a3b12", max: 0.3 };

type TipoBalao = "crime" | "pobreza" | "renda" | "clima" | "lei" | "pais";

/** Crimes do Sinesp que viram balões "no país", com o ícone e como chamar um caso. */
const CRIMES_PAIS: { id: string; icone: string; um: string }[] = [
  { id: "roubo_veiculo", icone: "🚗", um: "um veículo roubado" },
  { id: "furto_veiculo", icone: "🔑", um: "um veículo furtado" },
  { id: "roubo_carga", icone: "🚚", um: "uma carga roubada" },
  { id: "latrocinio", icone: "⚠️", um: "um latrocínio (roubo com morte)" },
  { id: "estupro", icone: "🛑", um: "um estupro registrado" },
  { id: "feminicidio", icone: "💔", um: "um feminicídio" },
  { id: "mortes_intervencao", icone: "🚔", um: "uma morte por intervenção policial" },
  { id: "desaparecidos", icone: "🔎", um: "uma pessoa desaparecida" },
  { id: "mortes_transito", icone: "🚦", um: "uma morte no trânsito" },
  { id: "armas_apreendidas", icone: "🔫", um: "uma arma apreendida" },
];
const fmtMesAno = new Intl.DateTimeFormat("pt-BR", { month: "short", year: "numeric", timeZone: "UTC" });
interface Balao { el: HTMLElement; ancora: THREE.Vector3; nasceu: number; vida: number; uf: string; largura?: number }

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

export class AoVivo {
  private faixa = el("section", "ao-vivo");
  private camadas = el("div", "camadas");
  private legendaCamada = el("div", "escala");
  private camadaAtual: Camada = "normal";
  private camadaVersao = "";
  private baloes: Balao[] = [];
  private camadaBaloes: HTMLElement;
  private tempo: TempoCapital[] = [];
  private ar = new Map<string, number>();
  private atual: ImpactoBrasil | null = null;
  private ref: ImpactoBrasil | null = null;
  private socNome = "";
  private refNome = "";
  private desdeChegada = 0;
  /** Outros crimes (Sinesp, ritmo real dos últimos 12 meses) desde que a pessoa abriu a página. */
  private outrosDesde = 0;
  /** Casos por minuto desses outros crimes (sem armas apreendidas nem desaparecidos, que não são crimes). */
  private outrosPorMinuto = 0;
  private contadorDetalhe!: HTMLElement;
  private ultimoT = 0;
  private proximoBalao = 1.2;
  private rodada = 0;
  // Sequência fixa (não depende de Math.random), para os prints saírem iguais.
  private aleatorio = rng(20261204);
  private contador!: HTMLElement;
  /** No celular a faixa mostra um item por vez, alternando; este é o índice do item da vez. */
  private vez = 0;
  private leisVistas = new Set<string>();
  private indicadores: Map<string, IndicadorInfo>;
  private pausado = false;
  private crimesPais: { icone: string; um: string; minutos: number; ate: string; nome: string }[] = [];

  constructor(private mundo: Mundo, private r: Resultado, private inicial: Record<string, number>) {
    this.indicadores = new Map(r.indicadores.map((i) => [i.id, i]));
    this.camadaBaloes = el("div");
    this.camadaBaloes.id = "baloes";
    document.querySelector("#cena")!.after(this.camadaBaloes);
    this.faixa.setAttribute("aria-label", "Números do dia simulado");
    document.querySelector("#topo")!.after(this.faixa);
    this.desenharCamadas();
    // Balões só quando a aba está visível, para não acumular.
    document.addEventListener("visibilitychange", () => { this.pausado = document.hidden; });
    this.carregarTempo();
    setInterval(() => this.carregarTempo(), 15 * 60_000);
    // Celular: a faixa não cabe inteira, então alterna os itens (o CSS só mostra o que tem a classe "vez").
    setInterval(() => { if (!this.pausado) { this.vez++; this.marcarVez(); } }, 4000);
  }

  /**
   * Crimes do Brasil real (Sinesp): soma dos últimos 12 meses publicados, convertida em "um a cada X minutos".
   * São dados observados, não simulados: o balão diz isso.
   */
  definirCrimes(series: readonly { id: string; nome: string; valores: [string, number][] }[]) {
    this.crimesPais = [];
    this.outrosPorMinuto = 0;
    for (const c of CRIMES_PAIS) {
      const s = series.find((x) => x.id === c.id);
      if (!s || s.valores.length < 12) continue;
      const ult = s.valores.slice(-12);
      const soma = ult.reduce((a, [, v]) => a + v, 0);
      if (!(soma > 0)) continue;
      this.crimesPais.push({ icone: c.icone, um: c.um, minutos: (365 * 24 * 60) / soma, nome: s.nome,
        ate: fmtMesAno.format(new Date(ult[ult.length - 1][0] + "T12:00:00Z")) });
      if (c.id !== "armas_apreendidas" && c.id !== "desaparecidos") this.outrosPorMinuto += soma / (365 * 24 * 60);
    }
    this.atualizarContador();
  }

  private async carregarTempo() {
    try {
      this.tempo = await buscarTempo();
      this.mundo.definirClima(new Map(this.tempo.map((t) => [t.uf, t.chuva])));
      if (this.camadaAtual === "clima") this.pintar(true);
    } catch (e) {
      console.warn("tempo agora indisponível:", (e as Error).message);
    }
    try {
      this.ar = await buscarAr();
      if (this.camadaAtual === "ar") this.pintar(true);
    } catch (e) {
      console.warn("qualidade do ar indisponível:", (e as Error).message);
    }
  }

  private desenharCamadas() {
    this.camadas.replaceChildren(el("span", "rotulo", "Pintar o mapa por"));
    for (const c of CAMADAS) {
      const b = el("button", c.id === this.camadaAtual ? "ativa" : "", c.nome);
      b.onclick = () => { this.camadaAtual = c.id; this.desenharCamadas(); this.pintar(true); };
      this.camadas.append(b);
    }
    this.camadas.append(this.legendaCamada);
  }

  /** Recalcula os números do dia para a sociedade escolhida e para a de referência (Congresso, ou Direta). */
  atualizar(estados: Record<string, EstadoDia>, socId: string) {
    const refId = socId === "indireta" ? "direta" : "indireta";
    const s = this.r.sociedades.find((x) => x.id === socId);
    const rs = this.r.sociedades.find((x) => x.id === refId);
    this.socNome = s ? (s.metodo === "configurada" ? s.nome : rotulo(s.id, s.nome)) : socId;
    this.refNome = rs ? rotulo(rs.id, rs.nome) : "";
    this.atual = impactoBrasil(POPULACOES, multiplicadores(estados[socId].indicadores, this.inicial));
    this.ref = estados[refId] ? impactoBrasil(POPULACOES, multiplicadores(estados[refId].indicadores, this.inicial)) : null;
    this.desenharFaixa();
    this.pintar(false);
  }

  /** Leis e atos novos do dia viram balões no lugar onde valem, com o efeito na sociedade escolhida. */
  novosEventos(eventos: Evento[], socId: string) {
    for (const e of eventos) {
      const chave = e.id + e.data;
      if (this.leisVistas.has(chave) || (e.tipo !== "lei" && e.tipo !== "ato")) continue;
      this.leisVistas.add(chave);
      const efeito = e.porSociedade[socId];
      if (!efeito?.emVigor) continue;
      const partes = Object.entries(efeito.indicadores)
        .filter(([, v]) => Math.abs(v) > 1e-6)
        .slice(0, 2)
        .map(([id, v]) => {
          const ind = this.indicadores.get(id);
          if (!ind) return "";
          const bom = v * ind.sentido > 0;
          return `<b class="${bom ? "bom" : "ruim"}">${ind.nome.split(" ")[0]} ${v > 0 ? "+" : "−"}${formatar(ind, Math.abs(v))}</b>`;
        }).filter(Boolean);
      const uf = (e.locais[0] ?? "DF");
      const titulo = e.titulo.length > 70 ? e.titulo.slice(0, 68) + "…" : e.titulo;
      this.criarBalao("lei", uf, `<strong>${e.tipo === "lei" ? "Lei em vigor" : "Ato do Executivo"}</strong>${esc(titulo)}` +
        (partes.length ? `<small>${partes.join(" · ")}</small>` : ""), 9);
    }
  }

  private desenharFaixa() {
    const a = this.atual!, ref = this.ref;
    const dif = (x: number, y: number | undefined, menorMelhor = true, fmt: (n: number) => string = pessoas) => {
      if (y === undefined) return "";
      const d = x - y;
      if (Math.abs(d) < Math.max(1, Math.abs(y) * 0.0005)) return `<em>= ${esc(this.refNome)}</em>`;
      const bom = menorMelhor ? d < 0 : d > 0;
      return `<em class="${bom ? "bom" : "ruim"}">${d > 0 ? "+" : "−"}${fmt(Math.abs(d))} vs ${esc(this.refNome)}</em>`;
    };
    const mortesDia = a.mortesAno / 365;
    this.faixa.innerHTML = `
      <div class="itens">
        <span class="selo-vivo" title="Números no ritmo do dia simulado, para a sociedade escolhida"><i></i><span>AO VIVO<small>${esc(this.socNome)}</small></span></span>
        <span class="item" title="${esc(FONTES_IMPACTO.mvi.titulo)}"><i>🚨</i><span><b>${ritmo(a.minutosPorMorte)}</b> uma morte violenta
          <small>${Math.round(mortesDia).toLocaleString("pt-BR")} por dia ${dif(mortesDia, ref ? ref.mortesAno / 365 : undefined, true, (n) => n.toLocaleString("pt-BR", { maximumFractionDigits: 1 }))}</small></span></span>
        <span class="item contador" title="Desde que você abriu a página: mortes violentas no ritmo deste cenário e roubos, furtos de veículo, estupros e outros crimes no ritmo real dos últimos 12 meses (Sinesp)"><i>⏱</i><span><b></b> crimes desde que você chegou
          <small></small></span></span>
        <span class="item" title="${esc(FONTES_IMPACTO.pobreza.titulo)}"><i>🍽️</i><span><b>${pessoas(a.pobres)}</b> na pobreza
          <small>${pessoas(a.extremos)} na extrema ${dif(a.pobres, ref?.pobres)}</small></span></span>
        <span class="item" title="${esc(FONTES_IMPACTO.renda.titulo)}"><i>💰</i><span><b>${reais(a.renda)}</b> por pessoa
          <small>por mês ${dif(a.renda, ref?.renda, false, reais)}</small></span></span>
      </div>`;
    this.faixa.append(this.camadas);
    this.contador = this.faixa.querySelector(".contador b")!;
    this.contadorDetalhe = this.faixa.querySelector(".contador small")!;
    this.atualizarContador();
    this.marcarVez();
  }

  /** Marca o item da vez (a faixa é redesenhada a cada dia simulado, então a marca é refeita aqui também). */
  private marcarVez() {
    const itens = this.faixa.querySelectorAll<HTMLElement>(".itens .item");
    if (!itens.length) return;
    const i = this.vez % itens.length;
    itens.forEach((e, k) => e.classList.toggle("vez", k === i));
  }

  private atualizarContador() {
    if (!this.contador) return;
    const mortes = Math.floor(this.desdeChegada), outros = Math.floor(this.outrosDesde);
    this.contador.textContent = (mortes + outros).toLocaleString("pt-BR");
    this.contadorDetalhe.textContent = this.outrosPorMinuto > 0
      ? `${mortes.toLocaleString("pt-BR")} ${mortes === 1 ? "morte violenta" : "mortes violentas"} · ${outros.toLocaleString("pt-BR")} roubos, furtos e outros`
      : "mortes violentas, no ritmo deste cenário";
  }

  /** Cores por UF da camada escolhida; só repinta quando o valor arredondado muda. */
  private pintar(forcar: boolean) {
    if (this.camadaAtual === "normal") {
      if (this.mundo.temCamada) this.mundo.definirCamada(null);
      this.legendaCamada.replaceChildren();
      this.legendaCamada.title = "";
      this.camadaVersao = "";
      return;
    }
    if (this.camadaAtual === "desmatamento") {
      // Pintada hex a hex dentro do mundo (o dado é por hex, não por UF) e refeita a cada dia simulado.
      if (forcar) {
        this.camadaVersao = "desmatamento";
        this.mundo.definirCamadaDesmatamento({ de: new THREE.Color(DESM.de), ate: new THREE.Color(DESM.ate), max: DESM.max });
        this.legendaCamada.innerHTML = `<span>0%</span><i style="background:linear-gradient(90deg,${DESM.de},${DESM.ate})"></i><span>${DESM.max * 100}%+ da área perdeu árvores</span>`;
        this.legendaCamada.title = "Perda de cobertura arbórea medida por satélite de 2001 a 2024 (Hansen/UMD, Global Forest Change, CC BY 4.0), "
          + "mais a projetada até o dia simulado: o ritmo de cada lugar, corrigido pela queda medida pelo PRODES/INPE na Amazônia e no Cerrado, e acelerado ou freado pelo meio ambiente do cenário. "
          + "Inclui corte de silvicultura e perda por fogo.";
      }
      return;
    }
    this.legendaCamada.title = NOTAS[this.camadaAtual] ?? "";
    const esc_ = ESCALAS[this.camadaAtual];
    const valores = new Map<string, number>();
    if (this.camadaAtual === "clima") for (const t of this.tempo) valores.set(t.uf, t.temperatura);
    else if (this.camadaAtual === "ar") for (const [uf, v] of this.ar) valores.set(uf, v);
    else if (this.atual) for (const [uf, i] of this.atual.porUf) valores.set(uf, this.valorCamada(i));
    const versao = this.camadaAtual + [...valores.values()].map((v) => v.toPrecision(4)).join(",");
    if (!forcar && versao === this.camadaVersao) return;
    this.camadaVersao = versao;
    const de = new THREE.Color(esc_.de), ate = new THREE.Color(esc_.ate);
    const cores = new Map<string, THREE.Color>();
    for (const [uf, v] of valores) cores.set(uf, de.clone().lerp(ate, Math.min(1, Math.max(0, (v - esc_.min) / (esc_.max - esc_.min)))));
    this.mundo.definirCamada(cores.size ? cores : null);
    this.legendaCamada.innerHTML = valores.size
      ? `<span>${esc_.fmt(esc_.min)}</span><i style="background:linear-gradient(90deg,${esc_.de},${esc_.ate})"></i><span>${esc_.fmt(esc_.max)}</span>`
      : `<span>${this.camadaAtual === "clima" ? "Buscando o tempo agora…" : this.camadaAtual === "ar" ? "Buscando a qualidade do ar…" : ""}</span>`;
  }

  private valorCamada(i: ImpactoUf): number {
    switch (this.camadaAtual) {
      case "violencia": return i.taxaMvi;
      case "pobreza": return i.pobrezaPct;
      case "desigualdade": return i.gini;
      case "educacao": return i.ideb;
      default: return i.renda;
    }
  }

  /** Chamado a cada quadro: conta o tempo real, cria balões de tempos em tempos e os mantém presos ao mapa. */
  quadro(t: number) {
    // O contador usa o tempo de relógio inteiro (com a aba em segundo plano o navegador pausa os quadros, e esse
    // tempo também conta); balões e animações usam o passo limitado.
    const real = this.ultimoT ? Math.max(0, t - this.ultimoT) : 0;
    const dt = Math.min(0.25, real);
    this.ultimoT = t;
    if (this.atual && isFinite(this.atual.minutosPorMorte)) {
      const antes = Math.floor(this.desdeChegada) + Math.floor(this.outrosDesde);
      this.desdeChegada += real / 60 / this.atual.minutosPorMorte;
      this.outrosDesde += (real / 60) * this.outrosPorMinuto;
      if (Math.floor(this.desdeChegada) + Math.floor(this.outrosDesde) > antes && this.contador) {
        this.atualizarContador();
        this.contador.parentElement!.classList.remove("pulso");
        void this.contador.offsetWidth;
        this.contador.parentElement!.classList.add("pulso");
      }
    }
    if (!this.pausado && this.atual) {
      this.proximoBalao -= dt;
      if (this.proximoBalao <= 0) { this.proximoBalao = 2.6; this.balaoDaVez(); }
    }
    for (const b of [...this.baloes]) {
      const idade = t - b.nasceu;
      if (idade > b.vida) { b.el.remove(); this.baloes.splice(this.baloes.indexOf(b), 1); continue; }
      const p = this.mundo.paraTela(b.ancora);
      b.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      // Mantém a caixa fora dos painéis laterais; a ponta continua no lugar certo.
      const larg = (b.largura ||= (b.el.firstElementChild as HTMLElement).offsetWidth);
      const [esq, dir] = this.margens();
      const desvio = Math.min(0, dir - (p.x + larg / 2)) + Math.max(0, esq - (p.x - larg / 2));
      b.el.style.setProperty("--dx", `${desvio.toFixed(0)}px`);
      b.el.classList.toggle("fora", !p.visivel);
      b.el.classList.toggle("saindo", idade > b.vida - 0.6);
    }
  }

  private margensCache: [number, number] = [0, 0];
  private margensQuadro = -1;
  /** Faixa livre da tela entre os painéis de indicadores e do feed (medida no máximo a cada meio segundo). */
  private margens(): [number, number] {
    if (this.ultimoT - this.margensQuadro < 0.5) return this.margensCache;
    this.margensQuadro = this.ultimoT;
    const w = window.innerWidth;
    const borda = (sel: string, lado: "right" | "left", padrao: number) => {
      const e = document.querySelector<HTMLElement>(sel);
      if (!e || w <= 760 || getComputedStyle(e).display === "none") return padrao;
      return e.getBoundingClientRect()[lado];
    };
    this.margensCache = [borda("#indicadores", "right", 0) + 8, borda("#lado-feed", "left", w) - 8];
    return this.margensCache;
  }

  private balaoDaVez() {
    const ordem: TipoBalao[] = ["crime", "pais", "pobreza", "crime", "renda", "pais", "clima"];
    let tipo = ordem[this.rodada++ % ordem.length];
    if (tipo === "clima" && !this.tempo.length) tipo = "crime";
    if (tipo === "pais" && !this.crimesPais.length) tipo = "pobreza";
    const a = this.atual!, ref = this.ref;
    const ocupadas = new Set(this.baloes.map((b) => b.uf));
    // Só estados que aparecem na área livre da tela (fora dos painéis) e sem balão agora.
    const visivel = (uf: string) => {
      const pos = this.mundo.posicaoUf(uf);
      if (!pos) return false;
      const p = this.mundo.paraTela(pos);
      const [esq, dir] = this.margens();
      const topo = this.faixa.getBoundingClientRect().bottom + 90;
      return p.visivel && p.x > esq + 20 && p.x < dir - 20 && p.y > topo && p.y < window.innerHeight - 110;
    };
    const candidatas = [...a.porUf.values()].filter((i) => !ocupadas.has(i.uf));
    const naTela = candidatas.filter((i) => visivel(i.uf));
    const pesos = (f: (i: ImpactoUf) => number) => (naTela.length ? naTela : candidatas).map((i) => [i.uf, f(i)] as [string, number]);
    const comparar = (uf: string, f: (i: ImpactoUf) => number, fmt: (n: number) => string, menorMelhor = true) => {
      const r = ref?.porUf.get(uf);
      if (!r) return "";
      const d = f(a.porUf.get(uf)!) - f(r);
      if (Math.abs(d) < 1e-6 * Math.max(1, Math.abs(f(r)))) return "";
      const bom = menorMelhor ? d < 0 : d > 0;
      return `<small class="${bom ? "bom" : "ruim"}">${d > 0 ? "+" : "−"}${fmt(Math.abs(d))} do que no ${esc(this.refNome)}</small>`;
    };
    if (tipo === "crime") {
      const uf = sortearUf(pesos((i) => i.mortesAno), this.aleatorio());
      const i = a.porUf.get(uf)!;
      const minutos = (365 * 24 * 60) / Math.max(1e-9, i.mortesAno);
      const intervalo = minutos >= 120 ? `${Math.round(minutos / 60)} h` : minutos >= 60 ? `1 h ${Math.round(minutos - 60)} min` : `${Math.round(minutos)} min`;
      this.criarBalao("crime", uf, `<strong>🚨 Uma morte violenta a cada ${intervalo}</strong>` +
        `${uf}: ${i.taxaMvi.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} por 100 mil habitantes, ${Math.round(i.mortesAno).toLocaleString("pt-BR")} no ano` +
        comparar(uf, (x) => x.mortesAno, (n) => Math.round(n).toLocaleString("pt-BR") + " mortes no ano"));
    } else if (tipo === "pobreza") {
      const uf = sortearUf(pesos((i) => i.pobres), this.aleatorio());
      const i = a.porUf.get(uf)!;
      const emCada = Math.max(1, Math.round(100 / Math.max(0.1, i.pobrezaPct)));
      this.criarBalao("pobreza", uf, `<strong>🍽️ ${emCada === 1 ? "Quase todos" : `1 em cada ${emCada}`} na pobreza</strong>` +
        `${uf}: ${pessoas(i.pobres)} de pessoas (${pct(i.pobrezaPct)}), ${pessoas(i.extremos)} na extrema pobreza` +
        comparar(uf, (x) => x.pobres, (n) => pessoas(n) + " na pobreza"));
    } else if (tipo === "renda") {
      const uf = sortearUf(pesos((i) => i.populacao), this.aleatorio());
      const i = a.porUf.get(uf)!;
      this.criarBalao("renda", uf, `<strong>💰 ${reais(i.renda)} por pessoa/mês</strong>` +
        `Renda média por pessoa em ${uf}, ${i.renda >= a.renda ? "acima" : "abaixo"} da média do país (${reais(a.renda)})` +
        comparar(uf, (x) => x.renda, (n) => reais(n), false));
    } else if (tipo === "pais") {
      const c = this.crimesPais[Math.floor(this.aleatorio() * this.crimesPais.length)];
      const uf = sortearUf(pesos((i) => i.populacao), this.aleatorio());
      const m = c.minutos;
      const intervalo = m < 1 ? `${(60 * m).toFixed(0)} segundos` : m < 90 ? `${Math.round(m)} min` : m < 48 * 60 ? `${Math.round(m / 60)} h` : `${Math.round(m / 1440)} dias`;
      this.criarBalao("pais", uf, `<strong>${c.icone} No país, ${c.um} a cada ${intervalo}</strong>` +
        `Dado real, não simulado: média dos 12 meses até ${c.ate}<small class="fonte">Sinesp (Ministério da Justiça)</small>`);
    } else {
      const livres = this.tempo.filter((x) => !ocupadas.has(x.uf) && (!naTela.length || naTela.some((i) => i.uf === x.uf)));
      const chovendo = livres.filter((x) => x.chuva >= 0.1);
      const lista = chovendo.length && this.aleatorio() < 0.6 ? chovendo : livres;
      const tc = lista[Math.floor(this.aleatorio() * lista.length)];
      if (!tc) return;
      const d = descreverTempo(tc);
      this.criarBalao("clima", tc.uf, `<strong>${d.icone} ${Math.round(tc.temperatura)} °C em ${esc(tc.capital)}</strong>` +
        `Agora, de verdade: ${d.texto}${tc.chuva >= 0.1 ? `, ${tc.chuva.toLocaleString("pt-BR", { maximumFractionDigits: 1 })} mm na última hora` : ""}` +
        `<small class="fonte">Open-Meteo</small>`);
    }
  }

  private criarBalao(tipo: TipoBalao, uf: string, html: string, vida = 7.5) {
    const ancora = this.mundo.posicaoUf(uf);
    if (!ancora) return;
    // No máximo 3 balões na tela; o mais antigo sai primeiro.
    while (this.baloes.length >= 3) this.baloes.shift()!.el.remove();
    const b = el("div", `balao balao-${tipo}`);
    b.innerHTML = `<div class="conteudo"><span class="uf-nome">${esc(nomeUf(uf))}</span>${html}</div>`;
    b.title = "Clique para ir até lá";
    b.onclick = () => this.mundo.focar(uf);
    this.camadaBaloes.append(b);
    this.baloes.push({ el: b, ancora, nasceu: this.ultimoT, vida, uf });
  }
}

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]!));
}
