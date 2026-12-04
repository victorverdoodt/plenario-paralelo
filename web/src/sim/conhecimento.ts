// Teste de conhecimento político (ADR-5): perguntas factuais sobre as regras do jogo (Constituição, Congresso,
// orçamento, tributos), sem nomes, partidos, governos nem nada que mude com a conjuntura. Cada resposta certa tem a
// fonte. Só a faixa sai do navegador, como no teste de matrizes. Não é um exame: serve para a sociedade ponderada.

export const VERSAO_CONHECIMENTO = 1;

export interface Pergunta { id: string; texto: string; opcoes: string[]; certa: number; fonte: string }

const CF = "Constituição Federal";
export const PERGUNTAS: Pergunta[] = [
  { id: "lei_complementar", texto: "Quantos votos uma lei complementar precisa para passar em cada Casa?", opcoes: ["Maioria dos presentes", "Maioria absoluta dos membros", "3/5 dos membros", "Unanimidade"], certa: 1, fonte: `${CF}, art. 69` },
  { id: "senadores", texto: "Quantos senadores cada estado e o Distrito Federal elegem?", opcoes: ["1", "3", "Depende da população", "5"], certa: 1, fonte: `${CF}, art. 46` },
  { id: "mandato_senado", texto: "Qual é a duração do mandato de um senador?", opcoes: ["4 anos", "5 anos", "6 anos", "8 anos"], certa: 3, fonte: `${CF}, art. 46, § 1º` },
  { id: "stf", texto: "Quantos ministros compõem o Supremo Tribunal Federal?", opcoes: ["7", "9", "11", "15"], certa: 2, fonte: `${CF}, art. 101` },
  { id: "pec", texto: "Para aprovar uma emenda à Constituição (PEC), cada Casa do Congresso precisa de:", opcoes: ["Maioria simples, em um turno", "Maioria absoluta, em um turno", "3/5 dos votos, em dois turnos", "2/3 dos votos e um plebiscito"], certa: 2, fonte: `${CF}, art. 60, § 2º` },
  { id: "orcamento", texto: "Quem envia ao Congresso o projeto da lei do orçamento anual?", opcoes: ["O presidente da República", "O presidente da Câmara", "O Tribunal de Contas da União", "O Banco Central"], certa: 0, fonte: `${CF}, art. 165 e art. 84, XXIII` },
  { id: "mp", texto: "Uma medida provisória perde a validade se o Congresso não a aprovar em até:", opcoes: ["30 dias", "60 dias, prorrogáveis por mais 60", "6 meses", "1 ano"], certa: 1, fonte: `${CF}, art. 62, § 3º` },
  { id: "impeachment", texto: "No impeachment de um presidente por crime de responsabilidade, quem faz o julgamento?", opcoes: ["O Supremo Tribunal Federal", "A Câmara dos Deputados", "O Senado Federal", "O Tribunal Superior Eleitoral"], certa: 2, fonte: `${CF}, art. 52, I, e art. 86` },
  { id: "veto", texto: "Um veto do presidente a um projeto de lei pode ser derrubado por:", opcoes: ["Decisão do STF", "Maioria absoluta de deputados e senadores, em sessão conjunta", "Plebiscito", "Não pode ser derrubado"], certa: 1, fonte: `${CF}, art. 66, § 4º` },
  { id: "selic", texto: "Quem define a meta da taxa Selic?", opcoes: ["O Ministério da Fazenda", "O Congresso Nacional", "O Comitê de Política Monetária (Copom) do Banco Central", "Os bancos privados"], certa: 2, fonte: "Banco Central do Brasil, Copom" },
  { id: "tcu", texto: "Qual órgão ajuda o Congresso a fiscalizar as contas do governo federal?", opcoes: ["Polícia Federal", "Tribunal de Contas da União (TCU)", "Ministério Público Estadual", "Receita Federal"], certa: 1, fonte: `${CF}, art. 71` },
  { id: "tributos", texto: "Hoje, o ICMS (imposto sobre circulação de mercadorias) é cobrado por quem?", opcoes: ["Pela União", "Pelos estados e pelo Distrito Federal", "Pelos municípios", "Pela Previdência Social"], certa: 1, fonte: `${CF}, art. 155, II` },
];

export type FaixaConhecimento = "inicial" | "intermediaria" | "avancada";

/** Acertos → faixa, com os mesmos cortes provisórios do teste de matrizes (até 5, 6 a 9, 10 ou mais de 12). */
export function faixaConhecimento(acertos: number): FaixaConhecimento {
  return acertos >= 10 ? "avancada" : acertos >= 6 ? "intermediaria" : "inicial";
}

export function acertosConhecimento(respostas: (number | null)[]): number {
  return PERGUNTAS.reduce((s, p, i) => s + (respostas[i] === p.certa ? 1 : 0), 0);
}
