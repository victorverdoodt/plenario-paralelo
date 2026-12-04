// Perfil para votar (ADR-9): dados em faixas, a faixa de cada eixo do teste e o consentimento.
// Opinião política é dado sensível na LGPD: nada é enviado sem a caixa de consentimento marcada, e dá para apagar.
import { EIXOS, faixa, NOME_FAIXA } from "../sim/eixos";
import type { Participacao } from "./participacao";
import { lerResultado, type Teste } from "./teste";

const UFS = ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA", "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"];
const CAMPOS: { id: string; rotulo: string; opcoes: [string, string][] }[] = [
  { id: "faixa_etaria", rotulo: "Idade", opcoes: [["16_29", "16 a 29 anos"], ["30_44", "30 a 44"], ["45_59", "45 a 59"], ["60_mais", "60 ou mais"]] },
  { id: "escolaridade", rotulo: "Escolaridade (até onde concluiu)", opcoes: [["ate_fundamental", "Até o fundamental"], ["medio", "Ensino médio"], ["superior", "Superior"]] },
  { id: "renda", rotulo: "Renda da casa dividida pelo número de moradores", opcoes: [
    ["ate_meio", "Até ½ salário mínimo por pessoa"], ["meio_a_1", "De ½ a 1 salário mínimo"], ["1_a_2", "De 1 a 2 salários mínimos"],
    ["2_a_5", "De 2 a 5 salários mínimos"], ["mais_5", "Mais de 5 salários mínimos"], ["nao_sei", "Prefiro não dizer"]] },
];
const CHAVE_RASCUNHO = "plenario.perfil.rascunho";

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, texto?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (texto !== undefined) e.textContent = texto;
  return e;
}

export class Perfil {
  private raiz = el("div", "modal perfil");
  private fundo = el("div", "fundo");
  private dados: Record<string, string> = (() => {
    try { return JSON.parse(localStorage.getItem(CHAVE_RASCUNHO) ?? "{}"); } catch { return {}; }
  })();

  constructor(private p: Participacao, private teste: Teste) {
    this.raiz.setAttribute("role", "dialog");
    this.raiz.setAttribute("aria-modal", "true");
    this.raiz.setAttribute("aria-label", "Perfil para votar");
    this.fundo.onclick = () => this.fechar();
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && this.raiz.classList.contains("aberta")) this.fechar(); });
    document.body.append(this.fundo, this.raiz);
  }

  abrir() {
    if (!this.p.logado) return this.p.entrar();
    this.desenhar();
    this.raiz.classList.add("aberta");
    this.fundo.classList.add("aberta");
  }

  fechar() { this.raiz.classList.remove("aberta"); this.fundo.classList.remove("aberta"); }

  private guardarRascunho() {
    // Rascunho só neste navegador, para retomar depois; apagado quando o perfil é enviado.
    try { localStorage.setItem(CHAVE_RASCUNHO, JSON.stringify(this.dados)); } catch { /* modo privado */ }
  }

  private desenhar() {
    const r = this.raiz;
    r.replaceChildren();
    const cab = el("header");
    cab.append(el("h3", "", "Para votar"));
    const fechar = el("button", "fechar", "✕");
    fechar.setAttribute("aria-label", "Fechar");
    fechar.onclick = () => this.fechar();
    cab.append(fechar);
    r.append(cab, el("p", "explica",
      "Cada voto conta junto com o perfil de quem votou, em faixas. Assim dá para corrigir a amostra (quem entra aqui não é sorteado) e montar as sociedades que pesam votos de formas diferentes."));

    const resultado = lerResultado();
    const testeOk = !!resultado && EIXOS.every((e) => resultado[e.id] !== undefined);
    const dadosOk = ["uf", ...CAMPOS.map((c) => c.id)].every((k) => this.dados[k]);
    const passos = el("ol", "passos");
    const passo = (feito: boolean, texto: string) => { const li = el("li", feito ? "feito" : "", (feito ? "✓ " : "") + texto); passos.append(li); };
    passo(true, "Entrar");
    passo(dadosOk, "Seus dados");
    passo(testeOk, "Teste de eixos");
    r.append(passos);

    // 1. Dados
    const form = el("form", "dados-perfil");
    const linhaUf = el("label", "", "Estado onde vota");
    const sel = el("select");
    sel.name = "uf";
    sel.append(new Option("Escolha", ""), ...UFS.map((u) => new Option(u, u)));
    sel.value = this.dados.uf ?? "";
    linhaUf.append(sel);
    form.append(linhaUf);
    for (const c of CAMPOS) {
      const f = el("fieldset");
      f.append(el("legend", "", c.rotulo));
      for (const [v, t] of c.opcoes) {
        const l = el("label", "opcao");
        const i = el("input");
        i.type = "radio"; i.name = c.id; i.value = v; i.checked = this.dados[c.id] === v;
        l.append(i, document.createTextNode(t));
        f.append(l);
      }
      form.append(f);
    }
    form.onchange = () => {
      const fd = new FormData(form);
      for (const [k, v] of fd.entries()) this.dados[k] = String(v);
      this.guardarRascunho();
      this.desenhar();
    };
    r.append(form);

    // 2. Teste
    const t = el("div", "passo-teste");
    if (testeOk) {
      const faixas = EIXOS.map((e) => `${e.nome}: ${NOME_FAIXA[faixa(resultado![e.id], e.faixas)] ?? "centro"}`);
      t.append(el("p", "", "Teste feito. Vai só a faixa de cada eixo, nunca as respostas:"), el("p", "faixas", faixas.join(" · ")));
      const refazer = el("button", "link", "Refazer o teste");
      refazer.onclick = () => this.irParaTeste();
      t.append(refazer);
    } else {
      t.append(el("p", "", "Falta o teste de eixos: 60 afirmações, cerca de 8 minutos. Dá para parar e continuar depois."));
      const ir = el("button", "entrar", "Fazer o teste");
      ir.onclick = () => this.irParaTeste();
      t.append(ir);
    }
    r.append(t);

    // 3. Consentimento e envio
    const ok = el("form", "consentimento");
    const l = el("label", "opcao");
    const caixa = el("input");
    caixa.type = "checkbox"; caixa.required = true;
    l.append(caixa, document.createTextNode(
      "Concordo que o Plenário Paralelo guarde meus dados em faixas e a faixa de cada eixo do teste, que revelam opinião política (dado sensível pela LGPD), " +
      "ligados a um código aleatório e nunca ao meu e-mail, só para ponderar e corrigir os votos. Nada sai sem estar somado a pelo menos 10 pessoas, e posso apagar tudo quando quiser."));
    const enviar = el("button", "entrar", "Guardar e liberar o voto");
    enviar.type = "submit";
    enviar.disabled = !(dadosOk && testeOk);
    const msg = el("p", "msg");
    msg.setAttribute("aria-live", "polite");
    ok.append(l, enviar, msg);
    ok.onsubmit = async (ev) => {
      ev.preventDefault();
      if (!caixa.checked || !resultado) return;
      enviar.disabled = true;
      const eixos = Object.fromEntries(EIXOS.map((e) => [e.id, faixa(resultado[e.id], e.faixas)]));
      const erro = await this.p.enviarPerfil({ consentimento: true, ...this.dados, eixos, versao_teste: this.p.perfil?.versaoTeste ?? 1 });
      if (erro) { msg.textContent = erro; enviar.disabled = false; return; }
      try { localStorage.removeItem(CHAVE_RASCUNHO); } catch { /* modo privado */ }
      msg.textContent = "Pronto! Seu voto está liberado.";
      setTimeout(() => this.fechar(), 900);
    };
    r.append(ok);

    if (this.p.perfil?.completo) {
      const apagar = el("div", "apagar");
      const b1 = el("button", "link", "Apagar meu perfil e meus votos");
      b1.onclick = async () => { await this.p.apagar(false); this.desenhar(); };
      const b2 = el("button", "link perigo", "Apagar minha conta inteira");
      b2.onclick = async () => { await this.p.apagar(true); this.fechar(); };
      apagar.append(b1, b2);
      r.append(apagar);
    }
  }

  private irParaTeste() {
    this.fechar();
    this.teste.aoConcluir = () => this.abrir();
    this.teste.abrir();
  }
}
