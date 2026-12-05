// Áreas de atuação ou formação (Tecnocracia por área). A mesma lista de config/tecnocracia.yaml, que também
// liga cada tema oficial da Câmara às áreas especialistas; areas.test.ts confere que as duas batem.
// No perfil só se guarda a categoria, nunca empresa, cargo ou texto livre.

export const AREAS: [string, string][] = [
  ["saude", "Saúde"],
  ["educacao", "Educação"],
  ["direito", "Direito e Justiça"],
  ["economia", "Economia, Finanças e Contabilidade"],
  ["engenharia_ti", "Engenharia e Tecnologia"],
  ["ciencias", "Ciências exatas e naturais"],
  ["agro_ambiente", "Agro e Meio ambiente"],
  ["seguranca", "Segurança pública e Defesa"],
  ["adm_publica", "Administração pública"],
  ["industria", "Indústria e Construção"],
  ["comercio_servicos", "Comércio, Serviços e Transporte"],
  ["cultura_comunicacao", "Cultura, Comunicação e Artes"],
  ["humanas", "Ciências humanas e sociais"],
  ["estudante", "Estudante"],
  ["aposentado", "Aposentado"],
  ["outra", "Outra ou prefiro não dizer"],
];

export const NOME_AREA: Record<string, string> = Object.fromEntries(AREAS);
