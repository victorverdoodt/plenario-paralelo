// Ideologias e métodos de decisão como pontos nos 12 eixos do teste (ADR-7), para o resultado dizer de quais a pessoa
// fica mais perto. São arquétipos, não retratos de partidos ou pessoas: cada um fixa só os eixos que o definem, e os
// outros não entram na conta. A lista é equilibrada entre os dois lados de cada eixo, e as descrições não dão nota.

export interface Arquetipo {
  id: string;
  nome: string;
  descricao: string;
  /** Posição em cada eixo que define o arquétipo, de −1 (polo da esquerda na régua) a +1. */
  pos: Partial<Record<string, number>>;
  /** Peso de cada eixo na distância (1 se faltar): os métodos dão peso 3 a "Quem decide", que é o que os separa. */
  pesos?: Partial<Record<string, number>>;
}

export const IDEOLOGIAS: Arquetipo[] = [
  { id: "comunismo", nome: "Comunismo", descricao: "Fim da propriedade privada dos meios de produção, por meio de uma ruptura com a ordem atual.",
    pos: { economica: -1, distribuicao: -1, mudanca: 0.9, religiao: -0.8, orcamento: -0.8, liberdades: 0.3 } },
  { id: "socialismo-democratico", nome: "Socialismo democrático", descricao: "Economia com forte controle público e social, alcançado pelo voto e pelas instituições.",
    pos: { economica: -0.8, distribuicao: -0.8, social: -0.5, liberdades: -0.4, seguranca: -0.5, ambiente: -0.4, religiao: -0.5, mudanca: -0.2, decisao: -0.4, orcamento: -0.8 } },
  { id: "social-democracia", nome: "Social-democracia", descricao: "Economia de mercado com Estado de bem-estar amplo, reformas graduais e negociação.",
    pos: { economica: -0.4, distribuicao: -0.5, social: -0.3, liberdades: -0.3, seguranca: -0.3, ambiente: -0.3, mundo: -0.4, religiao: -0.4, mudanca: -0.7, decisao: 0.2, orcamento: -0.4 } },
  { id: "ecologismo", nome: "Ecologismo", descricao: "A preservação da natureza e do clima vem antes do crescimento, com decisões mais locais.",
    pos: { ambiente: -1, economica: -0.4, distribuicao: -0.5, social: -0.6, liberdades: -0.5, mundo: -0.5, federacao: 0.3, decisao: -0.6 } },
  { id: "populismo-esquerda", nome: "Populismo de esquerda", descricao: "O povo contra as elites econômicas, com Estado forte, soberania e consulta direta.",
    pos: { economica: -0.7, distribuicao: -0.8, mundo: 0.6, mudanca: 0.5, decisao: -0.6, orcamento: -0.8, liberdades: 0.2 } },
  { id: "nacional-desenvolvimentismo", nome: "Nacional-desenvolvimentismo", descricao: "O Estado puxa a indústria e as grandes obras, com proteção da produção nacional.",
    pos: { economica: -0.6, distribuicao: -0.2, ambiente: 0.6, federacao: -0.5, mundo: 0.8, mudanca: -0.2, decisao: 0.3, orcamento: -0.5 } },
  { id: "liberalismo-social", nome: "Liberalismo social", descricao: "Liberdades individuais amplas, mercado com regras e rede de proteção, abertura ao mundo.",
    pos: { economica: 0.1, distribuicao: -0.2, social: -0.6, liberdades: -0.7, seguranca: -0.4, mundo: -0.7, religiao: -0.7, mudanca: -0.6, decisao: 0.3, orcamento: 0.2 } },
  { id: "centrismo", nome: "Centro", descricao: "Desconfia das pontas, prefere acordos e muda as coisas aos poucos.",
    pos: { economica: 0, distribuicao: 0, social: 0, liberdades: 0, seguranca: 0, ambiente: 0, federacao: 0, mundo: 0, religiao: 0, mudanca: -0.6, decisao: 0, orcamento: 0 } },
  { id: "democracia-crista", nome: "Democracia cristã", descricao: "Valores cristãos na vida pública, economia social de mercado e mudança prudente.",
    pos: { economica: -0.1, distribuicao: -0.2, social: 0.6, liberdades: 0.2, seguranca: 0.3, religiao: 0.7, mudanca: -0.6, orcamento: 0 } },
  { id: "liberalismo-economico", nome: "Liberalismo econômico", descricao: "Mercado livre, Estado enxuto e contas equilibradas, com liberdades individuais.",
    pos: { economica: 0.8, distribuicao: 0.6, social: -0.2, liberdades: -0.6, federacao: 0.4, mundo: -0.6, religiao: -0.5, mudanca: -0.5, orcamento: 0.8 } },
  { id: "libertarianismo", nome: "Libertarianismo", descricao: "O mínimo de Estado possível, na economia e na vida privada, com poder perto das pessoas.",
    pos: { economica: 1, distribuicao: 0.8, social: -0.4, liberdades: -1, seguranca: -0.3, federacao: 0.8, mundo: -0.3, religiao: -0.6, orcamento: 1 } },
  { id: "ordoliberalismo", nome: "Ordoliberalismo", descricao: "Mercado com regras firmes, contas em dia e instituições técnicas independentes da política.",
    pos: { economica: 0.6, distribuicao: 0.3, mundo: -0.5, mudanca: -0.6, decisao: 0.8, orcamento: 0.8 } },
  { id: "liberal-conservadorismo", nome: "Liberal-conservadorismo", descricao: "Mercado livre e contas em ordem, com costumes tradicionais e mudança lenta.",
    pos: { economica: 0.6, distribuicao: 0.5, social: 0.6, liberdades: 0.3, seguranca: 0.6, ambiente: 0.4, religiao: 0.5, mudanca: -0.7, orcamento: 0.7 } },
  { id: "conservadorismo", nome: "Conservadorismo tradicional", descricao: "Família, religião e ordem como base da sociedade, com cautela diante do novo.",
    pos: { economica: 0.2, distribuicao: 0.3, social: 0.9, liberdades: 0.6, seguranca: 0.7, ambiente: 0.4, mundo: 0.5, religiao: 0.9, mudanca: -0.6 } },
  { id: "populismo-direita", nome: "Populismo de direita", descricao: "O povo contra as elites culturais e políticas, com ordem, soberania e consulta direta.",
    pos: { economica: 0.4, social: 0.8, liberdades: 0.8, seguranca: 0.9, ambiente: 0.7, mundo: 0.9, religiao: 0.7, mudanca: 0.5, decisao: -0.5 } },
  { id: "anarquismo", nome: "Anarquismo", descricao: "Sem Estado: comunidades livres que se organizam por conta própria, de baixo para cima.",
    pos: { economica: -0.6, distribuicao: -0.8, social: -0.7, liberdades: -1, seguranca: -0.9, federacao: 1, religiao: -0.9, mudanca: 0.9, decisao: -1 } },
  { id: "anarcocapitalismo", nome: "Anarcocapitalismo", descricao: "Sem Estado: segurança, justiça e serviços oferecidos por empresas em livre concorrência.",
    pos: { economica: 1, distribuicao: 1, liberdades: -1, seguranca: -0.2, federacao: 1, mudanca: 0.6, decisao: -0.5, orcamento: 1 } },
];

/** Métodos de decidir, ligados às sociedades do site: uma aba fixa ou um atalho do Monte a sua. */
export interface Metodo extends Arquetipo { sociedade?: "direta" | "congresso"; atalho?: string }

// "Quem decide" pesa 3 vezes mais que os outros eixos: é ele que diz se a pessoa quer votar cada lei ou delegar.
// "Ritmo de mudança" separa os vizinhos (representativa de consenso, tecnocracia de epistocracia), e "Federação" puxa
// o federativo. Faixas de "Quem decide": até −0,5 direta ou federativo; perto de 0 representativa ou consenso; acima de 0,5
// tecnocracia ou epistocracia.
const PESO_METODO = { decisao: 3 };

export const METODOS: Metodo[] = [
  { id: "direta", nome: "Democracia direta", sociedade: "direta", descricao: "Cada cidadão vota cada lei, e vale a maioria.",
    pos: { decisao: -1, federacao: 0 }, pesos: PESO_METODO },
  { id: "representativa", nome: "Democracia representativa", sociedade: "congresso", descricao: "Eleitos decidem em nome de todos, com negociação no Congresso.",
    pos: { decisao: 0.1, mudanca: -0.4 }, pesos: PESO_METODO },
  { id: "consenso", nome: "Consenso", atalho: "consenso", descricao: "Uma lei só passa com dois terços: muda pouco, mas muda junto.",
    pos: { decisao: 0.1, mudanca: -1 }, pesos: PESO_METODO },
  { id: "federativo", nome: "Federativo", atalho: "federativo", descricao: "Cada região decide, e a lei passa com a maioria das regiões.",
    pos: { decisao: -0.5, federacao: 1 }, pesos: { decisao: 3, federacao: 2 } },
  { id: "tecnocracia-area", nome: "Tecnocracia por área", atalho: "tecnocracia-area", descricao: "Todos votam, mas quem é da área pesa mais nos temas dela.",
    pos: { decisao: 0.8, mudanca: -0.4 }, pesos: PESO_METODO },
  { id: "epistocracia", nome: "Epistocracia", atalho: "epistocracia", descricao: "O voto pesa mais para quem foi melhor no teste de raciocínio.",
    pos: { decisao: 1, mudanca: 0.4 }, pesos: PESO_METODO },
];

/**
 * Distância (raiz da média dos quadrados) que leva a afinidade a 0. Com 2 (o máximo possível), quase todo mundo
 * ficava entre 60% e 80% de tudo; com 1,5 a lista separa melhor o que é perto do que é longe.
 */
const ESCALA = 1.5;

/** Eixos em que a pessoa e o arquétipo concordam (diferença até 0,4) e em que divergem (0,9 ou mais), em ordem. */
export function comparar(resultado: Record<string, number | null | undefined>, item: Arquetipo): { perto: string[]; longe: string[] } {
  const perto: [string, number][] = [], longe: [string, number][] = [];
  for (const [eixo, alvo] of Object.entries(item.pos)) {
    const v = resultado[eixo];
    if (v === null || v === undefined || alvo === undefined) continue;
    const d = Math.abs(v - alvo);
    if (d <= 0.4) perto.push([eixo, d]);
    else if (d >= 0.9) longe.push([eixo, -d]);
  }
  const ord = (l: [string, number][]) => l.sort((a, b) => a[1] - b[1]).map(([e]) => e);
  return { perto: ord(perto), longe: ord(longe) };
}

export interface Afinidade<T extends Arquetipo> { item: T; afinidade: number; eixos: number }

/**
 * Afinidade de 0 a 100: 100 × (1 − d/1,5), no mínimo 0, em que d é a raiz da média (ponderada por `pesos`) dos quadrados das
 * diferenças nos eixos que o arquétipo define e que a pessoa respondeu. Precisa de pelo menos 2 eixos em comum. Ordem: mais perto primeiro.
 */
export function maisProximos<T extends Arquetipo>(resultado: Record<string, number | null | undefined>, lista: T[], n = 3): Afinidade<T>[] {
  const saida: Afinidade<T>[] = [];
  for (const item of lista) {
    let soma = 0, peso = 0, k = 0;
    for (const [eixo, alvo] of Object.entries(item.pos)) {
      const v = resultado[eixo];
      if (v === null || v === undefined || alvo === undefined) continue;
      const w = item.pesos?.[eixo] ?? 1;
      soma += w * (v - alvo) ** 2;
      peso += w;
      k++;
    }
    if (k < 2) continue;
    saida.push({ item, afinidade: Math.max(0, Math.round(100 * (1 - Math.sqrt(soma / peso) / ESCALA))), eixos: k });
  }
  return saida.sort((a, b) => b.afinidade - a.afinidade || b.eixos - a.eixos).slice(0, n);
}

/**
 * Pensadores e estadistas históricos, todos já falecidos, para o resultado dizer "suas respostas lembram as de…".
 * A posição de cada um vem da obra ou do ato público citado em `fonte`, e só nos eixos que ela trata de forma clara;
 * é uma leitura resumida, não um retrato completo. Ninguém vivo e nenhum político em atividade entra aqui (neutralidade).
 * A lista é equilibrada entre os dois lados da economia, como as ideologias.
 */
export interface Figura extends Arquetipo { anos: string; fonte: string }

export const FIGURAS: Figura[] = [
  { id: "marx", nome: "Karl Marx", anos: "1818–1883", fonte: "Manifesto Comunista (1848)",
    descricao: "Filósofo e economista alemão; defendeu a abolição da propriedade privada dos meios de produção.",
    pos: { economica: -1, distribuicao: -1, mudanca: 1, religiao: -0.9 } },
  { id: "kropotkin", nome: "Piotr Kropotkin", anos: "1842–1921", fonte: "A Conquista do Pão (1892)",
    descricao: "Geógrafo russo e anarquista; propôs comunas livres e ajuda mútua no lugar do Estado.",
    pos: { economica: -0.8, distribuicao: -0.9, liberdades: -1, federacao: 1, decisao: -1, mudanca: 0.9 } },
  { id: "rousseau", nome: "Jean-Jacques Rousseau", anos: "1712–1778", fonte: "Do Contrato Social (1762)",
    descricao: "Filósofo genebrino; a lei legítima é a vontade geral, votada pelo próprio povo.",
    pos: { decisao: -1, distribuicao: -0.6, mudanca: 0.5 } },
  { id: "keynes", nome: "John Maynard Keynes", anos: "1883–1946", fonte: "Teoria Geral do Emprego, do Juro e da Moeda (1936)",
    descricao: "Economista britânico; o governo deve gastar para sustentar o emprego nas crises.",
    pos: { economica: -0.3, orcamento: -0.5, mundo: -0.5, mudanca: -0.7, decisao: 0.6 } },
  { id: "rawls", nome: "John Rawls", anos: "1921–2002", fonte: "Uma Teoria da Justiça (1971)",
    descricao: "Filósofo americano; desigualdades só se justificam se beneficiam os que têm menos.",
    pos: { distribuicao: -0.7, liberdades: -0.7, religiao: -0.5, mudanca: -0.7 } },
  { id: "furtado", nome: "Celso Furtado", anos: "1920–2004", fonte: "Formação Econômica do Brasil (1959); criação da Sudene",
    descricao: "Economista brasileiro; planejamento estatal para industrializar e reduzir as desigualdades regionais.",
    pos: { economica: -0.6, distribuicao: -0.6, mundo: 0.6, federacao: -0.3, mudanca: -0.4 } },
  { id: "darcy", nome: "Darcy Ribeiro", anos: "1922–1997", fonte: "O Povo Brasileiro (1995); os CIEPs no Rio",
    descricao: "Antropólogo e político brasileiro; educação pública integral e um projeto nacional próprio.",
    pos: { economica: -0.5, distribuicao: -0.7, social: -0.3, mundo: 0.6, orcamento: -0.6 } },
  { id: "mill", nome: "John Stuart Mill", anos: "1806–1873", fonte: "Sobre a Liberdade (1859)",
    descricao: "Filósofo britânico; o Estado só pode limitar alguém para evitar dano a outros.",
    pos: { liberdades: -1, social: -0.6, religiao: -0.6, mudanca: -0.5, decisao: 0.4 } },
  { id: "rui", nome: "Rui Barbosa", anos: "1849–1923", fonte: "Constituição de 1891 e a Campanha Civilista (1910)",
    descricao: "Jurista brasileiro; federação, Estado laico e governo civil sob a lei.",
    pos: { federacao: 0.9, religiao: -0.7, liberdades: -0.8, decisao: 0.5, mudanca: -0.6 } },
  { id: "gandhi", nome: "Mahatma Gandhi", anos: "1869–1948", fonte: "Hind Swaraj (1909)",
    descricao: "Líder indiano; autogoverno das aldeias, vida simples e produção local, pela não violência.",
    pos: { ambiente: -0.7, mundo: 0.7, federacao: 0.8, decisao: -0.7, religiao: 0.6, seguranca: -0.8 } },
  { id: "smith", nome: "Adam Smith", anos: "1723–1790", fonte: "A Riqueza das Nações (1776)",
    descricao: "Economista escocês; a divisão do trabalho e o comércio livre geram a riqueza das nações.",
    pos: { economica: 0.7, mundo: -0.9, distribuicao: 0.2 } },
  { id: "hayek", nome: "Friedrich Hayek", anos: "1899–1992", fonte: "O Caminho da Servidão (1944)",
    descricao: "Economista austríaco; o planejamento central ameaça a liberdade, e o mercado coordena melhor.",
    pos: { economica: 0.9, distribuicao: 0.7, liberdades: -0.7, federacao: 0.6, mudanca: -0.6, orcamento: 0.8 } },
  { id: "friedman", nome: "Milton Friedman", anos: "1912–2006", fonte: "Capitalismo e Liberdade (1962)",
    descricao: "Economista americano; mercado livre, Estado pequeno e liberdade de escolha individual.",
    pos: { economica: 1, social: -0.4, liberdades: -0.8, mundo: -0.8, orcamento: 0.7 } },
  { id: "campos", nome: "Roberto Campos", anos: "1917–2001", fonte: "A Lanterna na Popa (1994)",
    descricao: "Economista e diplomata brasileiro; abertura ao capital externo, privatização e disciplina fiscal.",
    pos: { economica: 0.9, mundo: -0.7, orcamento: 0.8, decisao: 0.6 } },
  { id: "burke", nome: "Edmund Burke", anos: "1729–1797", fonte: "Reflexões sobre a Revolução na França (1790)",
    descricao: "Político irlandês; instituições herdadas e mudança lenta, por representantes que julgam por conta própria.",
    pos: { mudanca: -1, social: 0.7, religiao: 0.6, decisao: 0.8 } },
  { id: "tocqueville", nome: "Alexis de Tocqueville", anos: "1805–1859", fonte: "A Democracia na América (1835)",
    descricao: "Pensador francês; poder local, associações livres e religião como freios ao Estado central.",
    pos: { federacao: 0.8, liberdades: -0.6, religiao: 0.4, mudanca: -0.6, economica: 0.4 } },
  { id: "hobbes", nome: "Thomas Hobbes", anos: "1588–1679", fonte: "Leviatã (1651)",
    descricao: "Filósofo inglês; sem um poder soberano forte, a vida vira guerra de todos contra todos.",
    pos: { liberdades: 1, seguranca: 0.7, decisao: 0.8, mudanca: -0.5 } },
  { id: "locke", nome: "John Locke", anos: "1632–1704", fonte: "Segundo Tratado sobre o Governo (1689)",
    descricao: "Filósofo inglês; o governo só vale com o consentimento dos governados e para proteger vida, liberdade e propriedade.",
    pos: { liberdades: -0.8, economica: 0.3, decisao: 0.5, religiao: -0.4 } },
  { id: "mises", nome: "Ludwig von Mises", anos: "1881–1973", fonte: "Ação Humana (1949)",
    descricao: "Economista austríaco; sem preços livres não há cálculo econômico, e o planejamento central falha.",
    pos: { economica: 1, distribuicao: 0.9, orcamento: 1, mundo: -0.8, liberdades: -0.5 } },
  { id: "rothbard", nome: "Murray Rothbard", anos: "1926–1995", fonte: "Por uma Nova Liberdade (1973)",
    descricao: "Economista americano; propôs trocar o Estado por serviços privados em livre concorrência.",
    pos: { economica: 1, distribuicao: 1, liberdades: -1, federacao: 1, orcamento: 1, seguranca: -0.3 } },
  { id: "scruton", nome: "Roger Scruton", anos: "1944–2020", fonte: "Como Ser um Conservador (2014)",
    descricao: "Filósofo inglês; a nação, a tradição e o apego ao lugar como base da vida em comum.",
    pos: { social: 0.8, religiao: 0.6, mudanca: -0.9, mundo: 0.6, seguranca: 0.5, economica: 0.3, ambiente: -0.3 } },
  { id: "adenauer", nome: "Konrad Adenauer", anos: "1876–1967", fonte: "Fundação da CDU (1945) e economia social de mercado",
    descricao: "Estadista alemão; democracia cristã, economia social de mercado e integração europeia.",
    pos: { economica: 0.2, distribuicao: -0.2, social: 0.5, religiao: 0.6, seguranca: 0.3, mundo: -0.6, mudanca: -0.6 } },
  { id: "degaulle", nome: "Charles de Gaulle", anos: "1890–1970", fonte: "Constituição da Quinta República (1958) e os referendos de 1958 a 1969",
    descricao: "Estadista francês; soberania nacional, Executivo forte e consulta direta ao povo por referendo.",
    pos: { mundo: 0.9, decisao: -0.4, seguranca: 0.6, social: 0.4, religiao: 0.4, economica: -0.2 } },
  { id: "mendes", nome: "Chico Mendes", anos: "1944–1988", fonte: "Reservas extrativistas e a Aliança dos Povos da Floresta (1985–1988)",
    descricao: "Seringueiro e sindicalista brasileiro; defendeu a floresta em pé junto de quem vive dela.",
    pos: { ambiente: -1, distribuicao: -0.7, economica: -0.4, decisao: -0.5, federacao: 0.4 } },
];
