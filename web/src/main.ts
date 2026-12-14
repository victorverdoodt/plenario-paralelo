import { iconeEl } from "./ui/icones";
import "@fontsource-variable/nunito";
import "./estilo.css";
import { Mundo } from "./cena/mundo";
import { DIA, data, estadoEm, eventosAte, eventosRecentes } from "./estado";
import { desenharFeed, desenharIndicadores, rotulo } from "./ui/painel";
import { Gaveta } from "./ui/votacoes";
import { Montador } from "./ui/montar";
import { Teste } from "./ui/teste";
import { AoVivo } from "./ui/aovivo";
import { Projecoes } from "./ui/projecoes";
import { Perfil, wizardEmAndamento } from "./ui/perfil";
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

/** "Atualizado hoje às 06:12 · próxima em 13h 04min", a partir de resultados/atualizacao.json (gravado pelo Action). */
async function mostrarAtualizacao(base: string) {
  const r = await fetch(base + "atualizacao.json").then((x) => (x.ok ? x.json() : null)).catch(() => null) as
    { consolidado_em: string; rodada: string; commit: string; agenda_utc: string } | null;
  if (!r?.consolidado_em) return;
  const quando = new Date(r.consolidado_em);
  const [h, m] = (r.agenda_utc ?? "09:00").split(":").map(Number);
  const hora = new Intl.DateTimeFormat("pt-BR", { hour: "2-digit", minute: "2-digit" });
  const dia = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short" });
  const els = document.querySelectorAll<HTMLAnchorElement>(".atualizacao");
  const desenhar = () => {
    const agora = new Date();
    const prox = new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate(), h, m));
    if (prox <= agora) prox.setUTCDate(prox.getUTCDate() + 1);
    const falta = Math.max(0, prox.getTime() - agora.getTime());
    const fh = Math.floor(falta / 3_600_000), fm = Math.floor((falta % 3_600_000) / 60_000);
    const hoje = quando.toDateString() === agora.toDateString();
    const ontem = new Date(agora.getTime() - 864e5).toDateString() === quando.toDateString();
    const quandoTxt = `${hoje ? "hoje" : ontem ? "ontem" : dia.format(quando)} às ${hora.format(quando)}`;
    for (const el of els) {
      el.hidden = false;
      el.href = r.rodada;
      el.replaceChildren();
      const a = document.createElement("span"); a.textContent = `Dados de ${quandoTxt}`;
      const b = document.createElement("span"); b.className = "prox"; b.textContent = `próxima em ${fh}h ${String(fm).padStart(2, "0")}min`;
      const atrasado = agora.getTime() - quando.getTime() > 30 * 3_600_000;
      el.classList.toggle("atrasado", atrasado);
      if (atrasado) b.textContent = "dados atrasados: a última rodada falhou";
      el.append(a, b);
      el.title = `Consolidado em ${quando.toLocaleString("pt-BR")} pela rodada do GitHub Actions (commit ${r.commit}). A rotina roda todo dia às ${hora.format(prox)}.`;
    }
  };
  desenhar();
  setInterval(desenhar, 30_000);
}

async function iniciar() {
  mostrarAtualizacao(baseDados());
  const gaveta = new Gaveta(baseDados());
  const gavetaPronta = gaveta.carregar();
  gavetaPronta.then((n) => { $("#n-abertas").textContent = String(n); $("#n-abertas-topo").textContent = String(n); });
  $("#abrir-abertas").onclick = () => gaveta.abrir("abertas");
  $("#votar-topo").onclick = () => gaveta.abrir("abertas");
  $("#abrir-votos").onclick = () => gaveta.abrir("votos");
  $("#abrir-real").onclick = () => gaveta.abrir("real");
  // Parlamentares seguidos: o contador do topo mostra as novidades desde a última visita à central.
  $("#abrir-seguindo").onclick = () => gaveta.abrir("seguindo");
  gaveta.seguindo.aoMudar = () => {
    const n = gaveta.seguindo.novidades(), b = $("#n-seguindo");
    b.textContent = n > 99 ? "99+" : String(n);
    b.hidden = n === 0;
  };
  void gaveta.seguindo.iniciar();
  // Clique numa notificação push (ou link direto): abre a central de quem a pessoa segue.
  if (new URLSearchParams(location.search).has("seguindo")) {
    history.replaceState(null, "", location.pathname);
    gaveta.abrir("seguindo");
  }
  // Menu do celular: as ações do topo viram uma lista que abre e fecha.
  const topo = $("#topo");
  const medirTopo = () => document.documentElement.style.setProperty("--fim-topo", `${Math.round(topo.getBoundingClientRect().bottom)}px`);
  new ResizeObserver(medirTopo).observe(topo);
  medirTopo();
  const menu = $("#menu"), acoes = $("#acoes");
  const fecharMenu = () => { acoes.classList.remove("aberto"); menu.setAttribute("aria-expanded", "false"); };
  menu.onclick = () => { const a = acoes.classList.toggle("aberto"); menu.setAttribute("aria-expanded", String(a)); };
  acoes.addEventListener("click", (e) => { if ((e.target as HTMLElement).closest("button, a")) fecharMenu(); });
  $("#abrir-legenda").onclick = () => { const l = $("#legenda") as HTMLDetailsElement; l.classList.toggle("mostrar"); l.open = true; };
  // No celular, o painel de indicadores abre e fecha tocando no bem-estar.
  // pointerdown: o painel é redesenhado a cada dia simulado, e um "click" pode cair entre dois desenhos.
  $("#indicadores").addEventListener("pointerdown", (e) => {
    if ((e.target as HTMLElement).closest(".bem-estar")) $("#indicadores").classList.toggle("expandido");
  });
  // Volta do login (Google ou link por e-mail): abre a lista do que dá para votar.
  const entrou = new URLSearchParams(location.search).get("entrou");
  if (entrou) {
    history.replaceState(null, "", location.pathname);
    // Se saiu do passo a passo para entrar, volta para ele; se não, abre a pauta.
    gaveta.carregar().then(() => (wizardEmAndamento() ? gaveta.participacao.pedirPerfil() : gaveta.abrir("abertas")));
    if (entrou === "expirado") alertaSuave("O link expirou ou já foi usado. Peça outro.");
    if (entrou === "limite") alertaSuave("Muitas contas novas foram criadas desta rede hoje. Tente de novo amanhã ou de outra conexão.");
  }
  // Link de voto compartilhado: abre a pauta e rola até a proposição.
  const proposicao = new URLSearchParams(location.search).get("proposicao");
  if (proposicao && !entrou) {
    history.replaceState(null, "", location.pathname);
    gaveta.carregar().then(() => gaveta.mostrarProposicao(proposicao));
  }

  progresso(0.03, "Baixando a simulação…");
  const r = (await baixarComProgresso(urlDados(), (f) => progresso(0.05 + f * 0.6, "Baixando a simulação…"))) as Resultado;
  progresso(0.7, "Montando o mapa do Brasil…");
  // deixa a barra aparecer antes do trabalho pesado (o mapa é montado de uma vez, sem pausas)
  await new Promise((ok) => requestAnimationFrame(() => setTimeout(ok, 0)));
  // Abas fixas: só o Congresso real (referência) e a democracia direta. As outras sociedades do cenário
  // (ponderada, corrigida...) continuam no motor e aparecem como atalhos no "Monte a sua".
  const fixas = new Set(r.sociedades.filter((s) => s.metodo === "indireta" || s.id === "direta").map((s) => s.id));
  r.sociedades = r.sociedades.filter((s) => fixas.has(s.id));
  for (const d of r.decisoes) for (const k of Object.keys(d.porSociedade)) if (!fixas.has(k)) delete d.porSociedade[k];
  for (const e of r.eventos) for (const k of Object.keys(e.porSociedade)) if (!fixas.has(k)) delete e.porSociedade[k];

  gaveta.definirIndicadores(r.indicadores);
  // Se o aparelho não consegue criar o 3D, o resto do site (indicadores, linha do tempo, votações,
  // participação) continua funcionando sem o mapa.
  let mundo: Mundo;
  try {
    mundo = new Mundo($("#cena"));
    mundo.aoPerderContexto = () => alertaSuave("O mapa 3D pausou: o aparelho ficou sem memória de vídeo. Na próxima vez ele abre no modo leve.");
  } catch (e) {
    console.error(e);
    mundo = semMapa();
    document.body.classList.add("sem-mapa");
    alertaSuave("Este aparelho não conseguiu abrir o mapa 3D. O resto do site funciona normalmente.");
  }
  // ?depurar expõe o mundo no console (para testes de câmera e nível de detalhe).
  if (new URLSearchParams(location.search).has("depurar")) (window as unknown as { mundo: Mundo }).mundo = mundo;
  const foco = new URLSearchParams(location.search).get("foco");
  if (foco) mundo.focar(foco, true);
  const inicio = data(r.inicio).getTime(), fim = data(r.fim).getTime();
  const totalDias = Math.round((fim - inicio) / DIA);
  // A linha do tempo abre em "hoje" e anda para o futuro; o passado fica à esquerda, mais apagado.
  const diaHoje = r.hoje ? Math.min(totalDias, Math.max(0, Math.round((data(r.hoje).getTime() - inicio) / DIA))) : 0;
  let dia = diaHoje;
  let tocando = true;
  let velocidade = 6; // dias por segundo
  let socId = r.sociedades[0].id;
  const inicial = Object.fromEntries(r.indicadores.map((i) => [i.id, i.inicial]));
  const aoVivo = new AoVivo(mundo, r, inicial);
  gavetaPronta.then(() => aoVivo.definirCrimes(gaveta.seriesReais()));

  $("#cenario").textContent = r.nomeCenario;
  const hash = $("#hash");
  hash.textContent = "hash " + r.hashEntrada.slice(0, 10) + " · motor " + r.versaoMotor;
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
      const ic = iconeEl(s.metodo === "configurada" ? "sua" : s.id, 20);
      if (ic) b.prepend(ic);
      if (s.metodo === "configurada") b.classList.add("sua");
      b.title = s.nome;
      b.dataset.id = s.id;
      b.onclick = () => { socId = s.id; ultimoDiaDesenhado = -1; marcarAba(); };
      abas.append(b);
    }
    const temSua = r.sociedades.some((x) => x.metodo === "configurada");
    $("#montar").textContent = temSua ? "✎ Mudar a sua" : "+ Monte a sua";
    marcarAba();
    const at = abas.querySelector<HTMLElement>(".ativa");
    if (at) abas.scrollLeft = Math.max(0, at.offsetLeft - 8);
  }
  const marcarAba = () => abas.querySelectorAll<HTMLButtonElement>("button[data-id]").forEach((b) => b.classList.toggle("ativa", b.dataset.id === socId));
  desenharAbas();
  $("#montar").onclick = () => montador.abrir();
  const projecoes = new Projecoes(r, () => socId, baseDados() + "auditoria.json");
  $("#abrir-projecoes").onclick = () => projecoes.abrir();
  // Clicar num indicador abre o gráfico dele.
  $("#indicadores").addEventListener("click", (e) => {
    const card = (e.target as HTMLElement).closest<HTMLElement>(".indicador[data-ind]");
    if (card) projecoes.abrir(card.dataset.ind!);
  });
  if (location.hash === "#projecoes") projecoes.abrir();
  const teste = new Teste((alvo) => montador.comoVoce(alvo), (m) => {
    // Método do resultado do teste: uma aba fixa (direta ou o Congresso) ou um atalho do Monte a sua.
    if (m.atalho) { montador.aplicarAtalho(m.atalho); return; }
    const id = m.sociedade === "direta" ? "direta" : r.sociedades.find((s) => s.metodo === "indireta")?.id;
    abas.querySelector<HTMLButtonElement>(`button[data-id="${id}"]`)?.click();
  });
  const perfil = new Perfil(gaveta.participacao, teste);
  gaveta.participacao.pedirPerfil = () => perfil.abrir();
  gaveta.participacao.tituloDe = (id) => gaveta.tituloDe(id);
  $("#abrir-teste").onclick = () => perfil.abrir();
  $("#participe-topo").onclick = () => perfil.abrir();
  if (location.hash === "#participar") perfil.abrir();
  if (location.hash === "#teste") teste.abrir();

  const slider = $("#linha-do-tempo") as HTMLInputElement;
  slider.max = String(totalDias);
  if (r.hoje) {
    const pct = (diaHoje / Math.max(1, totalDias)) * 100;
    slider.style.setProperty("--hoje", `${pct}%`);
    slider.classList.add("com-hoje");
    const marca = $("#marca-hoje");
    marca.hidden = false;
    marca.style.left = `${pct}%`;
    marca.onclick = () => { dia = diaHoje; };
  }
  slider.oninput = () => { dia = Number(slider.value); };
  const botao = $("#tocar") as HTMLButtonElement;
  const atualizarBotao = () => (botao.textContent = tocando ? "❚❚" : "▶");
  botao.onclick = () => { tocando = !tocando; if (dia >= totalDias) dia = diaHoje; atualizarBotao(); };
  atualizarBotao();
  ($("#velocidade") as HTMLSelectElement).onchange = (e) => (velocidade = Number((e.target as HTMLSelectElement).value));

  const estreito = matchMedia("(max-width: 760px)");
  const fmtLongo = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "long", year: "numeric", timeZone: "UTC" });
  const fmtCurto = new Intl.DateTimeFormat("pt-BR", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
  const fmt = { format: (d: Date) => (estreito.matches ? fmtCurto : fmtLongo).format(d) };
  let ultimoDiaDesenhado = -1;
  let ultimoTempo = performance.now();
  let erroNoMapa = false;

  function desenharPainel(quando: Date) {
    const estados: Record<string, EstadoDia> = Object.fromEntries(r.sociedades.map((s) => [s.id, estadoEm(s, quando)]));
    mundo.definirEstado(estados[socId], inicial, data(r.inicio));
    desenharIndicadores($("#indicadores"), r, socId, estados);
    aoVivo.atualizar(estados, socId);
    desenharFeed($("#feed"), r, eventosAte(r, quando), socId, (uf) => mundo.focar(uf), (id) => gaveta.verProposicao(id), gaveta.infoSeries());
  }

  function quadro(agora: number) {
    // Tempo real com teto de 1 s: em máquina lenta (poucos quadros por segundo) a linha do tempo não fica mais lenta.
    const dt = Math.min(1, (agora - ultimoTempo) / 1000);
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
      const projecao = r.hoje !== undefined && r.hoje !== null && diaInteiro > diaHoje;
      $("#data").textContent = fmt.format(quando);
      $("#data").classList.toggle("projecao", projecao);
      document.body.classList.toggle("no-futuro", projecao);
      desenharPainel(quando);
      const recentes = eventosRecentes(r, quando);
      mundo.definirEventos(recentes, agora / 1000);
      aoVivo.novosEventos(recentes.filter((e) => quando.getTime() - data(e.data).getTime() <= 3 * DIA), socId);
    }
    // Um erro no 3D não pode travar o resto: a linha do tempo e os painéis seguem andando.
    try {
      aoVivo.quadro(agora / 1000);
      mundo.quadro(agora / 1000);
    } catch (e) {
      if (!erroNoMapa) { erroNoMapa = true; console.error(e); }
    }
    requestAnimationFrame(quadro);
  }
  progresso(1, "Pronto");
  requestAnimationFrame(quadro);
  const tela = $("#carregando");
  tela.classList.add("saindo");
  setTimeout(() => tela.remove(), 450);
}

iniciar().catch((e) => {
  $("#carregando .etapa").textContent = "Erro: " + (e as Error).message;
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

/** Um "mundo" sem 3D, para quando o aparelho não cria o contexto WebGL: tudo vira nada. */
function semMapa(): Mundo {
  const nada = () => undefined;
  return new Proxy({} as Mundo, {
    get(_, prop) {
      if (prop === "paraTela") return () => ({ x: 0, y: 0, visivel: false });
      if (prop === "posicaoUf") return () => null;
      if (prop === "temCamada" || prop === "leve") return false;
      return nada;
    },
    set() { return true; },
  });
}

/** Avança a barra de carregamento (0..1) e diz em que etapa está. */
function progresso(fracao: number, etapa: string) {
  const tela = document.querySelector<HTMLElement>("#carregando");
  if (!tela) return;
  const pct = Math.round(Math.max(0, Math.min(1, fracao)) * 100);
  tela.querySelector<HTMLElement>(".cheio")!.style.width = pct + "%";
  tela.querySelector<HTMLElement>(".etapa")!.textContent = etapa;
  tela.setAttribute("aria-valuenow", String(pct));
}

/** Baixa um JSON contando os bytes que chegam, para a barra andar de verdade. Sem tamanho conhecido, estima. */
async function baixarComProgresso(url: string, aoAvancar: (fracao: number) => void): Promise<unknown> {
  const resp = await fetch(url);
  if (!resp.ok) throw new Error(`não foi possível carregar os dados (${resp.status})`);
  const total = Number(resp.headers.get("content-length")) || 0;
  // gzip: o content-length é do comprimido e os bytes lidos são os descomprimidos; usa a estimativa nesse caso
  const comprimido = /gzip|br|deflate/.test(resp.headers.get("content-encoding") ?? "");
  if (!resp.body) return resp.json();
  const leitor = resp.body.getReader();
  const partes: Uint8Array[] = [];
  let lidos = 0;
  for (;;) {
    const { done, value } = await leitor.read();
    if (done) break;
    partes.push(value);
    lidos += value.length;
    aoAvancar(total && !comprimido ? lidos / total : 1 - Math.exp(-lidos / 600_000));
  }
  const tudo = new Uint8Array(lidos);
  let o = 0;
  for (const p of partes) { tudo.set(p, o); o += p.length; }
  return JSON.parse(new TextDecoder().decode(tudo));
}
