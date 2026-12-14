// Passo a passo para participar (ADR-9): por que → entrar → aceite → seus dados → teste de eixos → teste de matrizes
// → pronto. O ponto do projeto é comparar decisões de grupos de pessoas que fizeram os mesmos testes, então ninguém
// vota sem passar por todos. Só faixas saem do navegador, e só com o consentimento marcado. Dá para apagar tudo.
import { EIXOS, faixa, NOME_FAIXA } from "../sim/eixos";
import { NOME_FAIXA_RACIOCINIO } from "../sim/matrizes";
import { VERSAO_CONHECIMENTO } from "../sim/conhecimento";
import { AREAS } from "../sim/areas";
import type { MeusDados, Participacao } from "./participacao";
import { iconeEl } from "./icones";
import { lerResultado, retratoDe, type Teste } from "./teste";
import { FIGURAS, IDEOLOGIAS, maisProximos } from "../sim/ideologias";
import { lerFaixaRaciocinio, TesteMatrizes } from "./matrizes";
import { lerFaixaConhecimento, TesteConhecimento } from "./conhecimento";

const UFS = ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"];
const CAMPOS: { id: string; rotulo: string; opcoes: [string, string][] }[] = [
  { id: "faixa_etaria", rotulo: "Idade", opcoes: [["16_29", "16 a 29 anos"], ["30_44", "30 a 44"], ["45_59", "45 a 59"], ["60_mais", "60 ou mais"]] },
  { id: "escolaridade", rotulo: "Escolaridade (até onde concluiu)", opcoes: [["ate_fundamental", "Até o fundamental"], ["medio", "Ensino médio"], ["superior", "Superior"]] },
  { id: "renda", rotulo: "Renda da casa dividida pelo número de moradores", opcoes: [
    ["ate_meio", "Até ½ salário mínimo por pessoa"], ["meio_a_1", "De ½ a 1 salário mínimo"], ["1_a_2", "De 1 a 2 salários mínimos"],
    ["2_a_5", "De 2 a 5 salários mínimos"], ["mais_5", "Mais de 5 salários mínimos"], ["nao_sei", "Prefiro não dizer"]] },
  // Tecnocracia por área: só a categoria (nunca empresa, cargo ou texto livre), autodeclarada
  { id: "area", rotulo: "Área de atuação ou formação (na Tecnocracia por área, conta mais nos temas dela)", opcoes: AREAS },
];
const CHAVE_RASCUNHO = "plenario.perfil.rascunho";
const CHAVE_PASSO = "plenario.wizard";

// Perfil mínimo para votar (ADR-9): até "pronto". Matrizes e conhecimento vêm depois, opcionais: dão o peso nas
// sociedades ponderadas.
const PASSOS = ["porque", "entrar", "aceite", "dados", "eixos", "pronto", "matrizes", "conhecimento"] as const;
type Passo = (typeof PASSOS)[number];
const OBRIGATORIOS: Passo[] = ["entrar", "aceite", "dados", "eixos"];
const I_PRONTO = PASSOS.indexOf("pronto");
const NOME_PASSO: Record<Passo, string> = {
  porque: "Por quê", entrar: "Entrar", aceite: "Aceite", dados: "Seus dados", eixos: "Eixos", pronto: "Votar", matrizes: "Matrizes (opcional)", conhecimento: "Conhecimento (opcional)",
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

interface Estado { passo: Passo; aceite: boolean; aberto: boolean }

/** O passo a passo estava aberto quando a pessoa saiu para entrar com o Google? */
export function wizardEmAndamento(): boolean {
  try { return JSON.parse(localStorage.getItem(CHAVE_PASSO) ?? "null")?.aberto === true; } catch { return false; }
}

export class Perfil {
  private raiz = el("div", "modal perfil wizard");
  private fundo = el("div", "fundo");
  private dados: Record<string, string> = (() => {
    try { return JSON.parse(localStorage.getItem(CHAVE_RASCUNHO) ?? "{}"); } catch { return {}; }
  })();
  private e: Estado = (() => {
    try { return { passo: "porque", aceite: false, aberto: false, ...JSON.parse(localStorage.getItem(CHAVE_PASSO) ?? "{}") }; }
    catch { return { passo: "porque", aceite: false, aberto: false }; }
  })();
  private matrizes = new TesteMatrizes(() => this.desenhar());
  private conhecimento = new TesteConhecimento(() => this.desenhar());

  constructor(private p: Participacao, private teste: Teste) {
    this.raiz.setAttribute("role", "dialog");
    this.raiz.setAttribute("aria-modal", "true");
    this.raiz.setAttribute("aria-label", "Passo a passo para participar");
    this.fundo.onclick = () => this.fechar();
    document.addEventListener("keydown", (ev) => { if (ev.key === "Escape" && this.raiz.classList.contains("aberta")) this.fechar(); });
    document.body.append(this.fundo, this.raiz);
  }

  async abrir() {
    await this.p.pronto;
    // Quem já completou cai direto no resumo; quem não, no primeiro passo que falta (sem pular o "por quê" na 1ª vez).
    if (this.p.perfil?.completo) this.e.passo = "pronto";
    else if (this.e.passo !== "porque") this.e.passo = this.primeiroPendente();
    this.e.aberto = true;
    this.guardar();
    this.desenhar();
    this.raiz.classList.add("aberta");
    this.fundo.classList.add("aberta");
  }

  fechar() {
    this.e.aberto = false;
    this.guardar();
    this.raiz.classList.remove("aberta");
    this.fundo.classList.remove("aberta");
  }

  private guardar() {
    try { localStorage.setItem(CHAVE_PASSO, JSON.stringify(this.e)); } catch { /* modo privado */ }
  }
  private guardarRascunho() {
    // Rascunho só neste navegador, para retomar depois; apagado quando o perfil é enviado.
    try { localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(this.dados)); } catch { /* modo privado */ }
  }

  private feito(passo: Passo): boolean {
    const r = lerResultado();
    switch (passo) {
      case "porque": return true;
      case "entrar": return this.p.logado;
      case "aceite": return this.e.aceite;
      case "dados": return ["uf", ...CAMPOS.map((c) => c.id)].every((k) => this.dados[k]);
      case "eixos": return (!!r && EIXOS.every((x) => r[x.id] !== undefined)) || !!this.eixosServidor;
      case "matrizes": return lerFaixaRaciocinio() !== null;
      case "conhecimento": return lerFaixaConhecimento() !== null;
      case "pronto": return !!this.p.perfil?.completo;
    }
  }

  private primeiroPendente(): Passo {
    return OBRIGATORIOS.find((p) => !this.feito(p)) ?? "pronto";
  }

  private ir(passo: Passo) {
    this.e.passo = passo;
    this.guardar();
    this.desenhar();
    this.raiz.scrollTop = 0;
  }

  private desenhar() {
    const r = this.raiz;
    r.replaceChildren();
    const cab = el("header");
    cab.append(el("h3", "", "Participar do Plenário Paralelo"));
    const fechar = el("button", "fechar", "✕");
    fechar.setAttribute("aria-label", "Fechar");
    fechar.onclick = () => this.fechar();
    cab.append(fechar);
    r.append(cab);

    // Trilha dos passos: dá para voltar a qualquer passo já liberado.
    const atual = PASSOS.indexOf(this.e.passo);
    const trilha = el("ol", "trilha");
    PASSOS.forEach((p, i) => {
      const li = el("li", [this.feito(p) && i < atual ? "feito" : "", i === atual ? "atual" : ""].join(" ").trim());
      const b = el("button", "", `${i + 1}`);
      b.title = NOME_PASSO[p];
      b.setAttribute("aria-label", `Passo ${i + 1}: ${NOME_PASSO[p]}`);
      if (i === atual) b.setAttribute("aria-current", "step");
      // Até "pronto", libera quando os obrigatórios antes estão feitos; os opcionais, depois do perfil enviado.
      const liberado = PASSOS.slice(0, Math.min(i, I_PRONTO)).every((q) => this.feito(q)) && (i <= I_PRONTO || this.feito("pronto"));
      b.disabled = !liberado;
      b.onclick = () => this.ir(p);
      li.append(b, el("span", "", NOME_PASSO[p]));
      trilha.append(li);
    });
    r.append(trilha);

    const corpo = el("div", "corpo-passo");
    r.append(corpo);
    const pe = el("div", "pe-wizard");
    const voltar = el("button", "link", "← Voltar");
    voltar.hidden = atual === 0;
    voltar.onclick = () => this.ir(PASSOS[atual - 1]);
    const seguir = el("button", "entrar", "Continuar");
    seguir.disabled = !this.feito(this.e.passo);
    // Ao sair de um teste opcional, a faixa nova vai para o perfil; do último, volta ao resumo.
    seguir.onclick = async () => {
      if (atual > I_PRONTO && this.p.perfil?.completo) {
        seguir.disabled = true;
        const erro = await this.enviar();
        if (erro) { seguir.disabled = false; seguir.textContent = erro; return; }
      }
      this.ir(PASSOS.at(atual + 1) ?? "pronto");
    };
    pe.append(voltar, seguir);

    switch (this.e.passo) {
      case "porque": this.porque(corpo, seguir); break;
      case "entrar": this.entrar(corpo); break;
      case "aceite": this.aceite(corpo, seguir); break;
      case "dados": this.formDados(corpo, seguir); break;
      case "eixos": this.eixos(corpo); break;
      case "matrizes": corpo.append(el("h4", "", "Teste de matrizes (raciocínio)"), this.matrizes.desenhar()); break;
      case "conhecimento": corpo.append(el("h4", "", "Teste de conhecimento político"), this.conhecimento.desenhar()); break;
      case "pronto": this.pronto(corpo); seguir.hidden = true; break;
    }
    r.append(pe);
  }

  private porque(c: HTMLElement, seguir: HTMLButtonElement) {
    c.append(
      el("h4", "", "Seu voto vira um experimento"),
      el("p", "", "Toda proposição que a Câmara vota, a gente também vota aqui. Depois o simulador mostra o Brasil seguindo cada decisão: a do Congresso, a de todo mundo que votou, e a de quem votou com peso pelo teste."),
    );
    const lista = el("ul", "porque-lista");
    for (const [t, d] of [
      ["Os testes são o ponto central", "A comparação só vale se a gente souber quem está votando. O teste de eixos diz onde cada voto fica no mapa político; os testes opcionais dizem quanto ele pesa na sociedade ponderada."],
      ["Seus dados em faixas", "Estado, faixa de idade, escolaridade e renda servem para corrigir a amostra: quem entra aqui não é sorteado, e sem isso o resultado mostraria só quem participa."],
      ["Privado de verdade", "Nada sai ligado ao seu e-mail. Só vão faixas, somadas com pelo menos 10 pessoas. Você apaga tudo quando quiser."],
    ]) {
      const li = el("li");
      li.append(el("b", "", t), el("span", "", d));
      lista.append(li);
    }
    c.append(lista, el("h4", "", "O que vem pela frente"));
    const etapas = el("ol", "etapas-tempo");
    for (const [t, d, min] of [
      ["Entrar e aceitar", "Login com Google ou e-mail e o termo de uso dos dados", "2 min"],
      ["Seus dados", "Estado, idade, escolaridade, renda e área, só em faixas", "2 min"],
      ["Teste de eixos", "Onde você fica em 12 temas. Curto (36 afirmações) ou completo (60), você escolhe", "5 ou 8 min"],
      ["Opcional: teste de matrizes", "Raciocínio com figuras, do fácil ao difícil. Dá peso ao seu voto nas sociedades ponderadas", "8 min"],
      ["Opcional: teste de conhecimento", "12 perguntas sobre as regras do jogo político. Também dá peso nas ponderadas", "4 min"],
    ]) {
      const li = el("li");
      const txt = el("div");
      txt.append(el("b", "", t), el("span", "", d));
      li.append(txt, el("span", "tempo-etapa", min));
      etapas.append(li);
    }
    c.append(etapas, el("p", "explica", "Depois do teste de eixos seu voto já está liberado: uns 10 minutos com o teste curto. Os testes opcionais ficam para quando quiser. Dá para parar e continuar depois: o que você fez fica guardado neste navegador."));
    seguir.textContent = "Começar";
  }

  private entrar(c: HTMLElement) {
    if (this.p.logado) {
      c.append(el("h4", "", "Você já entrou"), el("p", "", "Pode seguir para o próximo passo."));
      return;
    }
    c.append(
      el("h4", "", "Entre com sua conta"),
      el("p", "", "A conta garante um voto por pessoa. Não guardamos seu e-mail nem seu nome: só um código que não dá para reverter."),
    );
    if (!this.p.disponivel) {
      c.append(el("p", "explica", "O login ainda não está disponível neste endereço."));
      return;
    }
    const b = el("button", "entrar", "Entrar");
    b.onclick = () => { this.guardar(); this.p.entrar(); };
    c.append(b, el("p", "explica", "Depois de entrar, você volta para este passo a passo."));
  }

  private aceite(c: HTMLElement, seguir: HTMLButtonElement) {
    c.append(el("h4", "", "O que você autoriza"));
    const lista = el("ul", "porque-lista");
    for (const t of [
      "Guardar seus dados em faixas (estado, idade, escolaridade, renda).",
      "Guardar a faixa de cada eixo do teste político e as faixas dos testes de matrizes e de conhecimento. Opinião política é dado sensível pela LGPD, por isso pedimos este aceite à parte.",
      "Usar isso só para ponderar e corrigir os votos. Nada aparece sem estar somado a pelo menos 10 pessoas.",
      "Você pode apagar o perfil, os votos ou a conta inteira a qualquer momento.",
    ]) lista.append(el("li", "", t));
    const l = el("label", "opcao aceite");
    const caixa = el("input");
    caixa.type = "checkbox";
    caixa.checked = this.e.aceite;
    caixa.onchange = () => { this.e.aceite = caixa.checked; this.guardar(); seguir.disabled = !caixa.checked; };
    l.append(caixa, document.createTextNode("Li e concordo. Meus dados ficam ligados a um código aleatório, nunca ao meu e-mail."));
    c.append(lista, l);
  }

  private formDados(c: HTMLElement, seguir: HTMLButtonElement) {
    c.append(el("h4", "", "Seus dados, em faixas"));
    const form = el("form", "dados-perfil");
    const linhaUf = el("label", "", "Estado onde vota");
    const sel = el("select");
    sel.name = "uf";
    sel.append(new Option("Escolha", ""), ...UFS.map((u) => new Option(u, u)));
    sel.value = this.dados.uf ?? "";
    linhaUf.append(sel);
    form.append(linhaUf);
    for (const campo of CAMPOS) {
      const f = el("fieldset");
      f.append(el("legend", "", campo.rotulo));
      for (const [v, t] of campo.opcoes) {
        const l = el("label", "opcao");
        const i = el("input");
        i.type = "radio"; i.name = campo.id; i.value = v; i.checked = this.dados[campo.id] === v;
        l.append(i, document.createTextNode(t));
        f.append(l);
      }
      form.append(f);
    }
    form.onchange = () => {
      for (const [k, v] of new FormData(form).entries()) this.dados[k] = String(v);
      this.guardarRascunho();
      seguir.disabled = !this.feito("dados");
    };
    c.append(form);
  }

  private eixos(c: HTMLElement) {
    c.append(el("h4", "", "Teste de 12 eixos"));
    const r = lerResultado();
    if (this.feito("eixos") && r) {
      const faixas = EIXOS.map((x) => `${x.nome}: ${NOME_FAIXA[faixa(r[x.id], x.faixas)] ?? "centro"}`);
      c.append(el("p", "", "Teste feito. Vai só a faixa de cada eixo, nunca as respostas:"), el("p", "faixas", faixas.join(" · ")));
      const refazer = el("button", "link", "Refazer o teste");
      refazer.onclick = () => this.irParaTeste();
      c.append(refazer);
    } else {
      c.append(
        el("p", "", "Afirmações sobre economia, costumes, segurança, ambiente e mais. Você diz o quanto concorda com cada uma."),
        el("p", "explica", "Você escolhe: curto (36, cerca de 5 minutos) ou completo (60, cerca de 8 minutos, mais preciso). Não tem resposta certa. Dá para parar e continuar depois."),
      );
      const ir = el("button", "entrar", "Fazer o teste de eixos");
      ir.onclick = () => this.irParaTeste();
      c.append(ir);
    }
  }

  /** Faixas dos eixos guardadas no servidor, para atualizar o perfil num aparelho sem o resultado local. */
  private eixosServidor: Record<string, string> | null = null;

  /** O que está guardado no servidor (direito de acesso, LGPD): dados, eixos, testes, votos e o download em JSON. */
  private guardado(md: MeusDados): HTMLElement {
    const caixa = el("div", "guardado");
    caixa.append(el("h4", "", "O que guardamos de você"));
    const p = md.perfil;
    if (p) caixa.append(fichaPerfil({ uf: p.uf, faixa_etaria: p.faixa_etaria, escolaridade: p.escolaridade, renda: p.renda, area: p.area }, p.eixos, p.raciocinio, p.conhecimento));
    const meta = el("p", "meta-perfil");
    if (p) meta.append(`Consentimento em ${data(p.consentimento_em)} · atualizado em ${data(p.atualizado_em)}`);
    if (md.conta.criadoEm) meta.append(`${p ? " · " : ""}conta desde ${data(md.conta.criadoEm)}, entrando por ${md.conta.metodo === "google" ? "Google" : "e-mail"}`);
    caixa.append(meta);
    caixa.append(el("p", "explica", "Seu e-mail não fica guardado: a conta é um código aleatório. Só estas faixas, seus votos e quem você segue."));

    caixa.append(el("h4", "", md.votos.length ? `Seus votos (${md.votos.length})` : "Você ainda não votou"));
    if (md.votos.length) {
      const ul = el("ul", "meus-votos");
      const rot = { sim: "Sim", nao: "Não", abstencao: "Abstenção" } as const;
      for (const v of md.votos) {
        const li = el("li");
        li.append(el("b", "voto-" + v.voto, rot[v.voto]), el("span", "", this.p.tituloDe(v.proposicao) ?? v.proposicao.replace(/^([A-Z]+)-(\d+)-(\d{4})$/, "$1 $2/$3")), el("small", "", data(v.atualizadoEm)));
        ul.append(li);
      }
      caixa.append(ul);
    }
    const seg = md.seguindo?.parlamentares ?? [];
    caixa.append(el("h4", "", seg.length ? `Quem você segue (${seg.length})` : "Você não segue nenhum parlamentar"));
    if (seg.length) {
      caixa.append(el("p", "explica", seg.map((id) => this.p.nomeParlamentar(id) ?? id).join(", ")
        + (md.seguindo?.aparelhosComAvisos ? `. Avisos ligados em ${md.seguindo.aparelhosComAvisos} ${md.seguindo.aparelhosComAvisos === 1 ? "aparelho" : "aparelhos"}.` : ".")
        + " Dá para deixar de seguir em “Seguindo”; apagar a conta apaga a lista."));
    }
    const baixar = el("button", "link", "Baixar meus dados (JSON)");
    baixar.onclick = () => {
      const a = el("a");
      a.href = URL.createObjectURL(new Blob([JSON.stringify(md, null, 2)], { type: "application/json" }));
      a.download = "plenario-paralelo-meus-dados.json";
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    };
    caixa.append(baixar);
    return caixa;
  }

  private pronto(c: HTMLElement) {
    if (this.p.perfil?.completo) {
      c.append(el("h4", "", "Seu voto está liberado"), el("p", "", "Abra \"Em votação\" para ver o que está na pauta da Câmara e votar."));
      const extras = (["matrizes", "conhecimento"] as const).filter((p) => !this.feito(p));
      if (extras.length) {
        const nivel = el("div", "subir-nivel");
        nivel.append(
          el("h4", "", "Suba de nível (opcional)"),
          el("p", "", "Os testes de matrizes (uns 8 minutos) e de conhecimento político (uns 4 minutos) dão peso ao seu voto nas sociedades ponderadas. Sem eles, seu voto conta igual na Direta e com o peso mínimo nas ponderadas."),
        );
        for (const p of extras) {
          const b = el("button", "link", p === "matrizes" ? "Fazer o teste de matrizes (8 min)" : "Fazer o teste de conhecimento (4 min)");
          b.onclick = () => this.ir(p);
          nivel.append(b);
        }
        c.append(nivel);
      }
    } else {
      c.append(el("h4", "", "Revise e envie"));
      const pendentes = OBRIGATORIOS.filter((p) => !this.feito(p));
      if (pendentes.length) c.append(el("p", "aviso", `Falta: ${pendentes.map((p) => NOME_PASSO[p]).join(", ")}.`));
    }
    const res = lerResultado();
    const eixosLocais = res ? Object.fromEntries(EIXOS.map((x) => [x.id, faixa(res[x.id], x.faixas)])) : undefined;
    // Pensador mais parecido: pelo resultado do teste neste aparelho ou, sem ele, pelas faixas guardadas no servidor.
    const pensador = res ? blocoPensador(res, false) : null;
    if (pensador) c.append(pensador);
    const resumo = fichaPerfil(this.dados, eixosLocais, lerFaixaRaciocinio(), lerFaixaConhecimento());
    c.append(resumo);
    // Com perfil enviado, a fonte é o servidor: vale em qualquer aparelho e mostra o que de fato está guardado.
    if (this.p.perfil?.completo) {
      resumo.replaceChildren(el("dt", "", "Carregando…"));
      this.p.meusDados().then((md) => {
        if (!md?.perfil) { resumo.replaceChildren(); return; }
        this.eixosServidor = md.perfil.eixos;
        // O aceite já está registrado no servidor (consentimento_em); vale para atualizar de outro aparelho.
        this.e.aceite = true;
        // Preenche o formulário de "Atualizar" com o que está guardado, se este aparelho não tiver rascunho.
        for (const k of ["uf", "faixa_etaria", "escolaridade", "renda", "area"] as const) {
          const v = md.perfil[k];
          if (!this.dados[k] && v) this.dados[k] = v;
        }
        const g = this.guardado(md);
        resumo.replaceWith(g);
        if (!pensador) {
          const b = blocoPensador(numerosDasFaixas(md.perfil.eixos), true);
          if (b) g.before(b);
        }
        enviar.disabled = !OBRIGATORIOS.every((p) => this.feito(p));
      });
    }

    const msg = el("p", "msg");
    msg.setAttribute("aria-live", "polite");
    const pronto = OBRIGATORIOS.every((p) => this.feito(p));
    const enviar = el("button", "entrar", this.p.perfil?.completo ? "Atualizar meu perfil" : "Enviar e liberar meu voto");
    enviar.disabled = !pronto;
    enviar.onclick = async () => {
      enviar.disabled = true;
      const erro = await this.enviar();
      if (erro) { msg.textContent = erro; enviar.disabled = false; return; }
      this.desenhar();
    };
    c.append(enviar, msg);

    if (this.p.perfil?.completo) {
      const apagar = el("div", "apagar");
      const b1 = el("button", "link", "Apagar meu perfil e meus votos");
      b1.onclick = async () => { await this.p.apagar(false); this.e.aceite = false; this.ir("aceite"); };
      const b2 = el("button", "link perigo", "Apagar minha conta inteira");
      b2.onclick = async () => { await this.p.apagar(true); this.e = { passo: "porque", aceite: false, aberto: false }; this.fechar(); };
      apagar.append(b1, b2);
      c.append(apagar);
    }
  }

  /** Manda o perfil: faixas dos dados e dos eixos e, se feitos, as dos testes opcionais. Devolve o erro, se houver. */
  private async enviar(): Promise<string | null> {
    const res = lerResultado();
    if (!res && !this.eixosServidor) return "faça o teste de eixos antes";
    const rac = lerFaixaRaciocinio(), con = lerFaixaConhecimento();
    // Sem o resultado neste aparelho, reenvia as faixas que já estavam guardadas.
    const eixos = res ? Object.fromEntries(EIXOS.map((x) => [x.id, faixa(res[x.id], x.faixas)])) : this.eixosServidor!;
    const erro = await this.p.enviarPerfil({
      consentimento: this.e.aceite, ...this.dados, eixos, versao_teste: this.p.perfil?.versaoTeste ?? 1,
      ...(rac ? { raciocinio: rac, versao_matrizes: this.p.perfil?.versaoMatrizes ?? 1 } : {}),
      ...(con ? { conhecimento: con, versao_conhecimento: this.p.perfil?.versaoConhecimento ?? VERSAO_CONHECIMENTO } : {}),
    });
    if (!erro) try { localStorage.removeItem(CHAVE_RASCUNHO); } catch { /* modo privado */ }
    return erro;
  }

  private irParaTeste() {
    this.fechar();
    this.teste.aoConcluir = () => { this.e.passo = "pronto"; this.abrir(); };
    this.teste.abrir();
  }
}

/** Data ISO → "05/12/2026". */
function data(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR");
}

/** Ficha visual do perfil (dados em faixas, os 12 eixos com ícone e régua de 3 posições, testes opcionais). */
function fichaPerfil(d: Record<string, string | undefined | null>, eixos?: Record<string, string>, rac?: string | null, con?: string | null): HTMLElement {
  const f = el("div", "ficha-perfil");
  const nome = (id: string) => CAMPOS.find((x) => x.id === id)?.opcoes.find(([v]) => v === d[id])?.[1] ?? "—";
  f.append(el("h5", "", "Seus dados"));
  const dados = el("div", "ficha-dados");
  for (const [rot, val] of [["Estado", d.uf ?? "—"], ["Idade", nome("faixa_etaria")], ["Escolaridade", nome("escolaridade")], ["Renda por pessoa", nome("renda")], ["Área", nome("area")]]) {
    const t = el("div", "ficha-item");
    t.append(el("small", "", rot), el("b", "", val));
    dados.append(t);
  }
  f.append(dados);
  if (eixos) {
    f.append(el("h5", "", "Seus 12 eixos"));
    const lista = el("div", "ficha-eixos");
    for (const x of EIXOS) {
      const linha = el("div", "ficha-eixo");
      const cab = el("span", "ficha-eixo-nome", x.nome);
      const ic = iconeEl(x.id, 26);
      if (ic) cab.prepend(ic);
      const regua = el("div", "ficha-regua");
      const atual = eixos[x.id] ?? x.faixas[1];
      x.faixas.forEach((fx, i) => regua.append(el("span", fx === atual ? "marcada" : "", i === 0 ? x.polos[0] : i === 2 ? x.polos[1] : "Centro")));
      linha.append(cab, regua);
      lista.append(linha);
    }
    f.append(lista);
  }
  f.append(el("h5", "", "Testes opcionais"));
  const testes = el("div", "ficha-dados");
  for (const [rot, ic, v] of [["Raciocínio (matrizes)", "epistocracia", rac], ["Conhecimento político", "tecnocracia", con]] as const) {
    const t = el("div", "ficha-item" + (v ? "" : " vazio"));
    const i = iconeEl(ic, 30);
    if (i) t.append(i);
    const tx = el("span");
    tx.append(el("small", "", rot), el("b", "", v ? cap(NOME_FAIXA_RACIOCINIO[v as keyof typeof NOME_FAIXA_RACIOCINIO]) : "não feito"));
    t.append(tx);
    testes.append(t);
  }
  f.append(testes);
  return f;
}

/** Faixa guardada (esquerda, centro, direita) como número no meio do terço: −0,67, 0 ou 0,67. */
function numerosDasFaixas(eixos: Record<string, string>): Record<string, number> {
  const r: Record<string, number> = {};
  for (const x of EIXOS) {
    const i = x.faixas.indexOf(eixos[x.id] ?? "");
    if (i >= 0) r[x.id] = (i - 1) * (2 / 3);
  }
  return r;
}

/** Card com o pensador histórico mais parecido (com a ilustração, se houver) e a ideologia mais perto. */
function blocoPensador(numeros: Record<string, number>, aproximado: boolean): HTMLElement | null {
  const [fig] = maisProximos(numeros, FIGURAS, 1);
  const [ideo] = maisProximos(numeros, IDEOLOGIAS, 1);
  if (!fig) return null;
  const b = el("div", "perfil-pensador");
  const t = el("div", "perfil-pensador-texto");
  t.append(el("small", "", "Suas respostas lembram as de"), el("b", "", `${fig.item.nome} (${fig.item.anos})`),
    el("span", "", fig.item.descricao), el("small", "fonte", `Base: ${fig.item.fonte} · ${fig.afinidade}% de afinidade`));
  if (ideo) t.append(el("span", "perfil-ideologia", `Ideologia mais perto: ${ideo.item.nome} (${ideo.afinidade}%)`));
  if (aproximado) t.append(el("small", "fonte", "Calculado pelas faixas guardadas; refaça o teste neste aparelho para a conta exata."));
  b.append(t);
  retratoDe(fig.item).then((r) => { if (r) b.prepend(r.img); });
  return b;
}

const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
