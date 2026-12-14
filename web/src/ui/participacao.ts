// Login (Google ou link por e-mail) e voto do cidadão, falando com a API em /api (Cloudflare Pages Functions).
// Sem a API (site rodando só com arquivos, ex. npm run dev), tudo fica desligado e os botões explicam por quê.

export type Voto = "sim" | "nao" | "abstencao";
/** Com o mínimo de votos vem a divisão; abaixo dele, só o total. */
export interface Placar {
  sim?: number; nao?: number; abstencao?: number; total: number;
  /** Dia com votos muito acima do normal (ADR-8): o placar também sai sem eles. */
  pico?: { dia: string; votos: number; esperado: number; z: number; semPico: { sim: number; nao: number; abstencao: number; total: number } };
}

interface Config {
  google: boolean; email: boolean; turnstile: string | null; minimoPlacar: number;
  /** Chave pública VAPID das notificações push de quem segue parlamentares; null sem push configurado. */
  push?: string | null;
}

declare global {
  interface Window {
    turnstile?: { render(el: HTMLElement, o: { sitekey: string; callback(t: string): void }): string; reset(id?: string): void };
  }
}

export interface MeusDados {
  conta: { metodo: string | null; criadoEm: string | null };
  perfil: {
    uf: string; faixa_etaria: string; escolaridade: string; renda: string; area: string | null; eixos: Record<string, string>;
    raciocinio: string | null; conhecimento: string | null; consentimento_em: string; atualizado_em: string;
  } | null;
  votos: { proposicao: string; voto: Voto; atualizadoEm: string }[];
  /** Deputados e senadores que a conta segue (some ao apagar a conta). */
  seguindo?: { parlamentares: string[]; tipos: string[]; aparelhosComAvisos: number; atualizadoEm: string | null };
}

export class Participacao {
  config: Config | null = null;
  logado = false;
  votos: Record<string, Voto> = {};
  placar: Record<string, Placar> = {};
  /** Situação do perfil para votar (dados + teste, com consentimento). */
  perfil: { completo: boolean; falta: string[]; extras?: string[]; versaoTeste: number; versaoMatrizes?: number; versaoConhecimento?: number } | null = null;
  /** Nome de um parlamentar seguido, para "Meu perfil" (definido pela gaveta). */
  nomeParlamentar: (id: string) => string | undefined = () => undefined;
  /** Abre o passo a passo do perfil (definido em main.ts). */
  pedirPerfil: () => void = () => {};
  /** Pessoas que já votaram em alguma proposição. */
  participantes = 0;
  private aoMudar: () => void = () => {};
  private marcarPronto: () => void = () => {};
  /** Resolve quando config, sessão e perfil já foram lidos da API (ou a API não respondeu). */
  pronto = new Promise<void>((ok) => { this.marcarPronto = ok; });

  get disponivel() { return Boolean(this.config && (this.config.google || this.config.email)); }

  async iniciar(aoMudar: () => void) {
    this.aoMudar = aoMudar;
    try {
      const [c, e, p] = await Promise.all([
        fetch("/api/config").then((r) => (r.ok ? r.json() : null)),
        fetch("/api/eu", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : { logado: false, votos: {} })),
        fetch("/api/placar").then((r) => (r.ok ? r.json() : null)),
      ]);
      this.config = c; this.logado = e.logado; this.votos = e.votos; this.perfil = e.perfil ?? null;
      this.placar = p?.proposicoes ?? {}; this.participantes = p?.participantes ?? 0;
    } catch { this.config = null; }
    this.marcarPronto();
    this.aoMudar();
  }

  async votar(proposicao: string, voto: Voto): Promise<string | null> {
    const r = await fetch("/api/votar", {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify({ proposicao, voto }),
    });
    if (r.status === 401) { this.logado = false; this.entrar(); return null; }
    if (r.status === 403) {
      const j = (await r.json().catch(() => ({}))) as { falta?: string[]; erro?: string };
      if (j.falta) { this.perfil = { ...this.perfil, completo: false, falta: j.falta, versaoTeste: this.perfil?.versaoTeste ?? 1 }; this.pedirPerfil(); return null; }
      return j.erro ?? "não foi possível votar agora";
    }
    if (!r.ok) return ((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? "não foi possível votar agora";
    this.votos[proposicao] = voto;
    this.aoMudar();
    return null;
  }

  async enviarPerfil(dados: Record<string, unknown>): Promise<string | null> {
    const r = await fetch("/api/perfil", {
      method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados),
    });
    const j = (await r.json().catch(() => ({}))) as { erro?: string; perfil?: Participacao["perfil"] };
    if (!r.ok) return j.erro ?? "não foi possível guardar agora";
    this.perfil = j.perfil ?? null;
    this.aoMudar();
    return null;
  }

  /** Apaga perfil e votos; com conta=true, a conta inteira. */
  /** Título legível de uma proposição (definido em main.ts a partir da pauta carregada). */
  tituloDe: (id: string) => string | undefined = () => undefined;

  /** Tudo o que o servidor guarda desta pessoa (GET /api/meus-dados); null sem sessão ou sem rede. */
  async meusDados(): Promise<MeusDados | null> {
    try {
      const r = await fetch("/api/meus-dados", { credentials: "same-origin" });
      return r.ok ? ((await r.json()) as MeusDados) : null;
    } catch { return null; }
  }

  async apagar(conta: boolean) {
    await fetch("/api/apagar", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ conta }) });
    this.votos = {}; this.perfil = { ...this.perfil, completo: false, falta: ["consentimento", "dados", "teste"], versaoTeste: this.perfil?.versaoTeste ?? 1 };
    if (conta) { this.logado = false; this.perfil = null; }
    this.aoMudar();
  }

  async sair() {
    await fetch("/api/sair", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: "{}" });
    this.logado = false; this.votos = {};
    this.aoMudar();
  }

  /** Janela de login: Google e/ou link por e-mail com o anti-robô do Cloudflare (Turnstile). */
  entrar() {
    if (!this.config) return;
    const fundo = document.createElement("div");
    fundo.className = "login-fundo";
    const caixa = document.createElement("div");
    caixa.className = "login";
    caixa.setAttribute("role", "dialog");
    caixa.innerHTML = `<button class="fechar" aria-label="Fechar">×</button>
      <h3>Entrar para votar</h3>
      <p class="explica">Seu voto conta uma vez por proposição e pode ser trocado até a Câmara votar.
      Não guardamos seu e-mail nem seu nome: só um código que não dá para reverter.
      O placar só aparece com ${this.config.minimoPlacar} votos ou mais.</p>`;
    if (this.config.google) {
      const g = document.createElement("a");
      g.className = "botao google"; g.href = "/api/entrar/google"; g.textContent = "Entrar com Google";
      caixa.append(g);
    }
    if (this.config.email && this.config.turnstile) {
      const f = document.createElement("form");
      f.className = "email";
      f.innerHTML = `<label>Ou receba um link no seu e-mail<input type="email" name="email" required autocomplete="email" placeholder="voce@exemplo.com"></label>
        <div class="turnstile"></div><button type="submit" disabled>Enviar link</button><p class="msg" aria-live="polite"></p>`;
      const botao = f.querySelector("button")!;
      const msg = f.querySelector(".msg")!;
      let token = "";
      carregarTurnstile().then(() => window.turnstile!.render(f.querySelector(".turnstile")!, {
        sitekey: this.config!.turnstile!, callback: (t) => { token = t; botao.disabled = false; },
      })).catch(() => { msg.textContent = "A verificação anti-robô não carregou. Recarregue a página ou use o Google."; });
      f.onsubmit = async (ev) => {
        ev.preventDefault();
        botao.disabled = true;
        const email = (f.elements.namedItem("email") as HTMLInputElement).value;
        const r = await fetch("/api/entrar/email", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email, turnstile: token }),
        });
        msg.textContent = r.ok ? "Pronto! Abra o link que mandamos para o seu e-mail (vale 15 minutos)."
          : ((await r.json().catch(() => ({}))) as { erro?: string }).erro ?? "Não deu certo, tente de novo.";
        window.turnstile?.reset();
      };
      caixa.append(f);
    }
    const fechar = () => fundo.remove();
    caixa.querySelector(".fechar")!.addEventListener("click", fechar);
    fundo.addEventListener("click", (e) => { if (e.target === fundo) fechar(); });
    fundo.append(caixa);
    document.body.append(fundo);
  }
}

let turnstile: Promise<void> | null = null;
function carregarTurnstile() {
  return (turnstile ??= new Promise((ok, erro) => {
    const s = document.createElement("script");
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    s.async = true; s.onload = () => ok(); s.onerror = erro;
    document.head.append(s);
  }));
}
