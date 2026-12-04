import "./estilo.css";
import { Mundo } from "./cena/mundo";
import { DIA, data, estadoEm, eventosAte, eventosRecentes } from "./estado";
import { desenharFeed, desenharIndicadores, rotulo } from "./ui/painel";
import { Gaveta } from "./ui/votacoes";
import { Montador } from "./ui/montar";
import type { EstadoDia, Resultado } from "./tipos";

const $ = <T extends HTMLElement>(sel: string) => document.querySelector(sel) as T;

/**
 * De onde vem o resultado: ?dados=<url> na página, ou VITE_DADOS_URL no build (o bucket público do R2),
 * ou o exemplo que vem junto com o site.
 */
function urlDados(): string {
  const p = new URLSearchParams(location.search);
  if (p.get("dados")) return p.get("dados")!;
  const base = import.meta.env.VITE_DADOS_URL as string | undefined;
  const cenario = p.get("cenario") ?? "base";
  return base ? `${base.replace(/\/$/, "")}/resultados/${cenario}.json` : "dados/exemplo.json";
}

/** Pasta com abertas.json e votacoes/: ao lado do resultado na nuvem, ou public/dados/ no exemplo. */
function baseDados(): string {
  const p = new URLSearchParams(location.search);
  if (p.get("base")) return p.get("base")!.replace(/\/?$/, "/");
  const base = import.meta.env.VITE_DADOS_URL as string | undefined;
  return base ? `${base.replace(/\/$/, "")}/resultados/` : "dados/";
}

async function iniciar() {
  const gaveta = new Gaveta(baseDados());
  gaveta.carregar().then((n) => { $("#n-abertas").textContent = String(n); });
  $("#abrir-abertas").onclick = () => gaveta.abrir("abertas");
  $("#abrir-votos").onclick = () => gaveta.abrir("votos");
  $("#abrir-real").onclick = () => gaveta.abrir("real");
  // Volta do login (Google ou link por e-mail): abre a lista do que dá para votar.
  const entrou = new URLSearchParams(location.search).get("entrou");
  if (entrou) {
    history.replaceState(null, "", location.pathname);
    gaveta.carregar().then(() => gaveta.abrir("abertas"));
    if (entrou === "expirado") alertaSuave("O link expirou ou já foi usado. Peça outro.");
  }

  const resp = await fetch(urlDados());
  if (!resp.ok) throw new Error(`não foi possível carregar os dados (${resp.status})`);
  const r = (await resp.json()) as Resultado;
  // Abas fixas: só o Congresso real (referência) e a democracia direta. As outras sociedades do cenário
  // (ponderada, corrigida...) continuam no motor e aparecem como atalhos no "Monte a sua".
  const fixas = new Set(r.sociedades.filter((s) => s.metodo === "indireta" || s.id === "direta").map((s) => s.id));
  r.sociedades = r.sociedades.filter((s) => fixas.has(s.id));
  for (const d of r.decisoes) for (const k of Object.keys(d.porSociedade)) if (!fixas.has(k)) delete d.porSociedade[k];
  for (const e of r.eventos) for (const k of Object.keys(e.porSociedade)) if (!fixas.has(k)) delete e.porSociedade[k];

  gaveta.definirIndicadores(r.indicadores);
  const mundo = new Mundo($("#cena"));
  const foco = new URLSearchParams(location.search).get("foco");
  if (foco) mundo.focar(foco, true);
  const inicio = data(r.inicio).getTime(), fim = data(r.fim).getTime();
  const totalDias = Math.round((fim - inicio) / DIA);
  let dia = 0;
  let tocando = true;
  let velocidade = 6; // dias por segundo
  let socId = r.sociedades[0].id;
  const inicial = Object.fromEntries(r.indicadores.map((i) => [i.id, i.inicial]));

  $("#cenario").textContent = r.nomeCenario;
  const hash = $("#hash");
  hash.textContent = "hash " + r.hashEntrada.slice(0, 10);
  hash.title = `Hash da entrada ${r.hashEntrada}, motor ${r.versaoMotor}. Com os mesmos arquivos, qualquer pessoa chega ao mesmo resultado.`;

  const abas = $("#sociedades");
  const montador = new Montador(r, urlDados().replace(/\.json(\?.*)?$/, "-sociedades.json"), (id) => {
    socId = id; ultimoDiaDesenhado = -1; desenharAbas();
  });
  function desenharAbas() {
    abas.replaceChildren();
    for (const s of r.sociedades) {
      const b = document.createElement("button");
      b.textContent = s.metodo === "configurada" ? s.nome : rotulo(s.id, s.nome);
      if (s.metodo === "configurada") b.classList.add("sua");
      b.title = s.nome;
      b.dataset.id = s.id;
      b.onclick = () => { socId = s.id; ultimoDiaDesenhado = -1; marcarAba(); };
      abas.append(b);
    }
    const m = document.createElement("button");
    m.className = "montar-botao";
    const temSua = r.sociedades.some((x) => x.metodo === "configurada");
    m.textContent = temSua ? "✎" : "+ Monte a sua";
    m.title = "Escolha quem decide e como os votos contam";
    m.onclick = () => montador.abrir();
    abas.append(m);
    marcarAba();
  }
  const marcarAba = () => abas.querySelectorAll<HTMLButtonElement>("button[data-id]").forEach((b) => b.classList.toggle("ativa", b.dataset.id === socId));
  desenharAbas();

  const slider = $("#linha-do-tempo") as HTMLInputElement;
  slider.max = String(totalDias);
  slider.oninput = () => { dia = Number(slider.value); };
  const botao = $("#tocar") as HTMLButtonElement;
  const atualizarBotao = () => (botao.textContent = tocando ? "❚❚" : "▶");
  botao.onclick = () => { tocando = !tocando; if (dia >= totalDias) dia = 0; atualizarBotao(); };
  atualizarBotao();
  ($("#velocidade") as HTMLSelectElement).onchange = (e) => (velocidade = Number((e.target as HTMLSelectElement).value));

  const fmt = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
  let ultimoDiaDesenhado = -1;
  let ultimoTempo = performance.now();

  function desenharPainel(quando: Date) {
    const estados: Record<string, EstadoDia> = Object.fromEntries(r.sociedades.map((s) => [s.id, estadoEm(s, quando)]));
    mundo.definirEstado(estados[socId], inicial);
    desenharIndicadores($("#indicadores"), r, socId, estados);
    desenharFeed($("#feed"), r, eventosAte(r, quando), socId, (uf) => mundo.focar(uf), (id) => gaveta.verProposicao(id));
  }

  function quadro(agora: number) {
    const dt = Math.min(0.1, (agora - ultimoTempo) / 1000);
    ultimoTempo = agora;
    if (tocando) {
      dia = Math.min(totalDias, dia + dt * velocidade);
      if (dia >= totalDias) { tocando = false; atualizarBotao(); }
    }
    const diaInteiro = Math.floor(dia);
    const quando = new Date(inicio + diaInteiro * DIA);
    if (diaInteiro !== ultimoDiaDesenhado) {
      ultimoDiaDesenhado = diaInteiro;
      slider.value = String(diaInteiro);
      $("#data").textContent = fmt.format(quando);
      desenharPainel(quando);
      mundo.definirEventos(eventosRecentes(r, quando), agora / 1000);
    }
    mundo.quadro(agora / 1000);
    requestAnimationFrame(quadro);
  }
  requestAnimationFrame(quadro);
  $("#carregando").remove();
}

iniciar().catch((e) => {
  $("#carregando").textContent = "Erro: " + (e as Error).message;
  console.error(e);
});

/** Aviso discreto no topo, sem bloquear a página. */
function alertaSuave(texto: string) {
  const d = document.createElement("div");
  d.className = "aviso-topo";
  d.textContent = texto;
  document.body.append(d);
  setTimeout(() => d.remove(), 6000);
}
