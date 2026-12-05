// Teste de 12 eixos: os eixos, as 60 afirmações e a conta do score. Mesma régua dos agentes sintéticos
// (continuos ideologia_<id> no cenário) e da posição de cada proposição (posicao.<id> no catálogo).
// Especificação e decisões: docs/adr/adr-7-teste-de-12-eixos.md.

export interface Eixo {
  id: string;
  nome: string;
  /** Polo −1 e polo +1, nessa ordem. A ordem é só convenção. */
  polos: [string, string];
  /** Rótulos curtos para filtros ("quem decide"): polo −1, centro, polo +1. */
  faixas: [string, string, string];
  mede: string;
}

export const EIXOS: Eixo[] = [
  { id: "economica", nome: "Economia", polos: ["Estado", "Mercado"], faixas: ["esquerda", "centro", "direita"], mede: "Quem deve produzir, regular e definir preços" },
  { id: "distribuicao", nome: "Distribuição", polos: ["Igualdade", "Mérito"], faixas: ["igualdade", "centro", "merito"], mede: "Reduzir diferenças de resultado ou premiar esforço e desempenho" },
  { id: "social", nome: "Costumes", polos: ["Progressista", "Tradicional"], faixas: ["progressista", "centro", "conservador"], mede: "Família, sexualidade, drogas, papéis sociais" },
  { id: "liberdades", nome: "Liberdades", polos: ["Liberdades individuais", "Ordem e autoridade"], faixas: ["liberdades", "centro", "ordem"], mede: "Quanto o Estado pode limitar expressão, privacidade e protesto" },
  { id: "seguranca", nome: "Segurança", polos: ["Prevenção e direitos", "Punição"], faixas: ["prevencao", "centro", "punicao"], mede: "Como reduzir o crime: causas e garantias ou penas e polícia" },
  { id: "ambiente", nome: "Ambiente", polos: ["Preservação", "Produção"], faixas: ["preservacao", "centro", "producao"], mede: "Peso da natureza e do clima frente a agro, mineração e obras" },
  { id: "federacao", nome: "Federação", polos: ["União", "Estados e municípios"], faixas: ["uniao", "centro", "estados"], mede: "Onde ficam dinheiro e decisão" },
  { id: "mundo", nome: "Mundo", polos: ["Integração global", "Soberania"], faixas: ["integracao", "centro", "soberania"], mede: "Comércio aberto, acordos e organismos ou autonomia nacional" },
  { id: "religiao", nome: "Religião", polos: ["Laicidade", "Valores religiosos"], faixas: ["laicidade", "centro", "religiosos"], mede: "Lugar da fé nas leis e nas escolas públicas" },
  { id: "mudanca", nome: "Mudança", polos: ["Reforma gradual", "Ruptura"], faixas: ["reforma", "centro", "ruptura"], mede: "Ritmo e forma de mudar as instituições" },
  { id: "decisao", nome: "Quem decide", polos: ["Participação direta", "Representação e especialistas"], faixas: ["direta", "centro", "representacao"], mede: "Plebiscitos e consultas ou mandatos e técnicos" },
  { id: "orcamento", nome: "Orçamento", polos: ["Gasto social", "Equilíbrio fiscal"], faixas: ["gasto", "centro", "equilibrio"], mede: "Ampliar programas ou conter dívida e déficit" },
];

/** Nome legível de cada faixa usada nos filtros. */
export const NOME_FAIXA: Record<string, string> = {
  esquerda: "Estado", direita: "Mercado", progressista: "Progressista", conservador: "Tradicional",
  igualdade: "Igualdade", merito: "Mérito", liberdades: "Liberdades", ordem: "Ordem", prevencao: "Prevenção", punicao: "Punição",
  preservacao: "Preservação", producao: "Produção", uniao: "União", estados: "Estados", integracao: "Integração", soberania: "Soberania",
  laicidade: "Laicidade", religiosos: "Religiosos", reforma: "Reforma", ruptura: "Ruptura", direta: "Direta", representacao: "Representação",
  gasto: "Gasto social", equilibrio: "Equilíbrio", centro: "Centro",
};

export interface Afirmacao {
  eixo: string;
  texto: string;
  /** +1: concordar puxa para o polo +1; −1: puxa para o polo −1 (afirmação invertida, ↺). */
  sinal: 1 | -1;
}

const A = (eixo: string, sinal: 1 | -1, texto: string): Afirmacao => ({ eixo, sinal, texto });

/** As 60 afirmações, 5 por eixo, na ordem da especificação. */
export const AFIRMACOES: Afirmacao[] = [
  A("economica", 1, "A Petrobras deveria ser totalmente privatizada."),
  A("economica", -1, "O governo deve segurar o preço de combustíveis e energia quando ele sobe demais."),
  A("economica", 1, "Abrir uma empresa deveria exigir bem menos licenças e autorizações."),
  A("economica", -1, "Saneamento e energia funcionam melhor nas mãos de empresas públicas."),
  A("economica", -1, "Bancos públicos deveriam emprestar mais barato para setores escolhidos pelo governo."),
  A("distribuicao", -1, "Quem ganha mais deveria pagar uma porcentagem maior de imposto de renda."),
  A("distribuicao", -1, "Cotas em universidades e concursos devem continuar."),
  A("distribuicao", -1, "Heranças de valor alto deveriam pagar bem mais imposto."),
  A("distribuicao", 1, "O salário de servidores públicos deveria depender de metas de desempenho."),
  A("distribuicao", 1, "A diferença de renda entre as pessoas vem, na maior parte, das escolhas de cada um."),
  A("social", -1, "O casamento entre pessoas do mesmo sexo deve continuar garantido em lei."),
  A("social", 1, "O aborto deveria continuar crime, fora dos casos já previstos hoje."),
  A("social", -1, "Portar maconha para uso pessoal não deveria ser crime."),
  A("social", 1, "Escolas não deveriam tratar de identidade de gênero."),
  A("social", 1, "Os papéis de homem e mulher na família devem ser preservados como são."),
  A("liberdades", 1, "Plataformas devem ser obrigadas a remover rápido o que a Justiça considerar desinformação."),
  A("liberdades", 1, "Câmeras com reconhecimento facial em locais públicos são aceitáveis para a segurança."),
  A("liberdades", -1, "Protestos que fecham ruas devem ser tolerados como parte da democracia."),
  A("liberdades", -1, "O Estado não deveria acessar mensagens privadas sem ordem judicial específica."),
  A("liberdades", 1, "Em crises, o governo deve poder limitar reuniões e a circulação de pessoas."),
  A("seguranca", 1, "A maioridade penal deveria baixar para 16 anos."),
  A("seguranca", -1, "Investir em escola e emprego nas periferias reduz mais o crime do que aumentar penas."),
  A("seguranca", 1, "Penas mais longas são a melhor forma de reduzir o crime."),
  A("seguranca", -1, "Toda operação policial deveria ser gravada por câmera corporal."),
  A("seguranca", 1, "As saídas temporárias de presos deveriam acabar."),
  A("ambiente", -1, "O desmatamento na Amazônia deve ser zerado, mesmo que reduza a área da agropecuária."),
  A("ambiente", 1, "O licenciamento ambiental de obras deveria ser mais rápido e simples."),
  A("ambiente", 1, "O Brasil deveria explorar petróleo na Margem Equatorial."),
  A("ambiente", -1, "Agrotóxicos devem ter regras mais rígidas, mesmo que a comida encareça."),
  A("ambiente", -1, "Terras indígenas devem ser demarcadas mesmo onde já há fazendas."),
  A("federacao", 1, "Estados deveriam poder fazer suas próprias leis penais e de trânsito."),
  A("federacao", 1, "A maior parte dos impostos deveria ficar com os municípios, e não ir para Brasília."),
  A("federacao", -1, "Pisos nacionais, como o dos professores, devem valer no país inteiro, mesmo onde o município não consegue pagar."),
  A("federacao", -1, "A segurança pública deveria ter um comando nacional, com as polícias integradas."),
  A("federacao", 1, "Estados mais ricos deveriam mandar menos dinheiro para os mais pobres."),
  A("mundo", -1, "O acordo entre Mercosul e União Europeia é bom para o Brasil."),
  A("mundo", 1, "O Brasil deveria proteger a indústria nacional com tarifas de importação."),
  A("mundo", -1, "O Brasil deve cumprir as decisões de cortes internacionais de direitos humanos."),
  A("mundo", 1, "Estrangeiros não deveriam poder comprar terras no Brasil."),
  A("mundo", -1, "O Brasil deveria facilitar a entrada de imigrantes e refugiados."),
  A("religiao", 1, "Igrejas e templos devem continuar isentos de impostos."),
  A("religiao", -1, "Escolas públicas não deveriam ter ensino religioso, nem opcional."),
  A("religiao", 1, "As leis devem refletir os valores cristãos da maioria da população."),
  A("religiao", -1, "Símbolos religiosos não deveriam ficar em prédios públicos."),
  A("religiao", 1, "Líderes religiosos têm um papel legítimo em orientar o voto dos fiéis."),
  A("mudanca", 1, "O Brasil precisa de uma nova Constituição."),
  A("mudanca", -1, "Mudanças grandes devem passar por longa negociação no Congresso, mesmo que demorem."),
  A("mudanca", 1, "O sistema político está tão ruim que só uma mudança radical resolve."),
  A("mudanca", -1, "É melhor melhorar as instituições que existem do que trocá-las por outras."),
  A("mudanca", 1, "Às vezes vale desobedecer uma regra injusta para forçar a mudança."),
  A("decisao", -1, "Temas como aborto e armas deveriam ser decididos por plebiscito."),
  A("decisao", 1, "Juros e inflação devem ficar com um Banco Central independente, longe da opinião pública."),
  A("decisao", -1, "Eleitores deveriam poder tirar um deputado do mandato antes do fim."),
  A("decisao", 1, "Em assuntos técnicos, o voto de quem estudou o tema deveria pesar mais."),
  A("decisao", 1, "Parlamentares devem votar pela própria consciência, mesmo contra a opinião dos eleitores."),
  A("orcamento", 1, "O governo deve cortar gastos para zerar o déficit, mesmo que isso reduza programas sociais."),
  A("orcamento", -1, "O Bolsa Família deveria pagar mais."),
  A("orcamento", 1, "Um limite rígido de gastos é necessário para controlar a dívida."),
  A("orcamento", -1, "Aumentar a dívida é aceitável para investir em saúde e educação."),
  A("orcamento", 1, "A Previdência precisa de nova reforma, com idade mínima maior."),
];

/**
 * Ordem de apresentação: embaralhada entre eixos, mas fixa para todos (a mesma semente sempre),
 * para o resultado ser reprodutível. Permutação por multiplicação modular: k → (k·37 + 11) mod 60.
 */
export const ORDEM: number[] = AFIRMACOES.map((_, k) => (k * 37 + 11) % AFIRMACOES.length);

/**
 * Versão curta: 3 afirmações por eixo (o mínimo para o eixo ter score), 36 no total. Em cada eixo entram a primeira
 * que puxa para cada polo e a seguinte na ordem da especificação, para que concordar com tudo não empurre o eixo.
 */
export const CURTO: number[] = EIXOS.flatMap((e) => {
  const doEixo = AFIRMACOES.map((a, k) => ({ a, k })).filter(({ a }) => a.eixo === e.id);
  const escolhidas = [doEixo.find(({ a }) => a.sinal === 1)!.k, doEixo.find(({ a }) => a.sinal === -1)!.k];
  escolhidas.push(doEixo.find(({ k }) => !escolhidas.includes(k))!.k);
  return escolhidas;
}).sort((x, y) => x - y);

/** Ordem de apresentação da versão curta: a mesma ordem fixa, só com as 36. */
export const ORDEM_CURTO: number[] = ORDEM.filter((k) => CURTO.includes(k));

/** O que falta para quem fez o curto chegar ao completo, na mesma ordem fixa. */
export const ORDEM_RESTO: number[] = ORDEM.filter((k) => !CURTO.includes(k));

/** Resposta: −2 (discordo totalmente) a +2 (concordo totalmente); null = não sei / prefiro não responder. */
export type Resposta = -2 | -1 | 0 | 1 | 2 | null;

/** Mínimo de respostas num eixo para ele ter score. */
export const MINIMO_POR_EIXO = 3;

/**
 * Score por eixo, de −1 a +1: soma de resposta × sinal, dividida pelo máximo possível (2 × respondidas).
 * Eixo com menos de 3 respostas fica null (indefinido).
 */
export function pontuar(respostas: Resposta[]): Record<string, number | null> {
  const soma: Record<string, number> = {}, n: Record<string, number> = {};
  AFIRMACOES.forEach((a, k) => {
    const r = respostas[k];
    if (r === null || r === undefined) return;
    soma[a.eixo] = (soma[a.eixo] ?? 0) + r * a.sinal;
    n[a.eixo] = (n[a.eixo] ?? 0) + 1;
  });
  return Object.fromEntries(EIXOS.map((e) => [e.id, (n[e.id] ?? 0) < MINIMO_POR_EIXO ? null : Math.round((soma[e.id] / (2 * n[e.id])) * 1000) / 1000]));
}

/** Faixa de um valor contínuo (−1 a +1), com limites simétricos em ±1/3 para não favorecer lado nenhum. */
export function faixa(v: number, faixas: readonly string[]): string {
  return v < -1 / 3 ? faixas[0] : v > 1 / 3 ? faixas[2] : faixas[1];
}
