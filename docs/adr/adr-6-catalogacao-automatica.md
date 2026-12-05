---
type: adr
id: adr-6
status: accepted
date: 2026-12-04
---
# Notícias e proposições catalogadas por IA, sem revisão humana, com trilha de auditoria

## Contexto

A simulação precisa de dois insumos diários: fatos do mundo real (choques) e as proposições que o Congresso vai votar,
com seus efeitos estimados. Escrever isso à mão não escala, e o projeto quer funcionar sozinho. O risco é a IA enviesar
a votação (estimar efeitos melhores para um lado) ou inventar fatos.

## Decisão

1. **Fontes de qualidade, em lista pública.** As notícias vêm só dos feeds em `data/fontes/noticias.yaml`: agências
   públicas com redação (Agência Brasil, Agência Câmara, Agência Senado), veículos profissionais e, marcado como
   `governo`, o portal gov.br. Guardamos título, resumo curto e link; o texto completo fica no site de origem.
2. **A IA rascunha, regras fixas decidem.** O Claude (modelo em `config/ia.yaml`) lê as notícias do dia e propõe
   choques; lê o conteúdo de cada proposição em pauta e propõe um resumo neutro, argumentos a favor e contra, posição
   nos eixos e efeitos. A validação automática então:
   - descarta indicador que não existe e UF inválida;
   - corta o tamanho dos efeitos (padrão: 5% do valor inicial para notícias, 15% para leis) e os prazos;
   - recusa choque que não cita uma notícia realmente coletada;
   - recusa choque sustentado só por comunicado do governo: precisa de uma agência ou de um veículo de imprensa, ou de
     duas fontes diferentes;
   - limita quantos choques entram por dia.
3. **Às cegas.** A catalogação de proposições recebe só tipo, ementa, ementa detalhada e palavras-chave. Autor,
   partido e orientação do governo não são buscados, e nomes de parlamentares e siglas de partido são removidos do
   texto antes do envio.
4. **Publicação automática, auditável.** O que passa na validação é gravado em `data/choques/auto/` e
   `data/proposicoes/auto/` e entra no git pela rotina diária. Cada arquivo traz `auditoria` com o modelo, o caminho e
   o SHA-256 do prompt (em `prompts/`), o SHA-256 do texto enviado, a confiança declarada e cada ajuste feito pela
   validação. Para corrigir, basta editar ou apagar o arquivo; a simulação é refeita do zero a cada dia.
5. **Prazo de voto igual ao da Câmara.** Uma proposição abre para o cidadão no primeiro dia em que aparece na pauta do
   Plenário (ou quando entra um requerimento de urgência para ela) e fecha no dia em que o Plenário vota o mérito.
   Proposição catalogada sem lista de votações se liga sozinha à última votação de mérito de cada Casa.

## Consequências

- O projeto roda sem ninguém revisando. Erros aparecem no histórico do git e podem ser revertidos.
- A simulação continua determinística: ela lê os YAML gravados, não chama a IA.
- Custo estimado: uma chamada por dia para as notícias e até 15 por dia para proposições. Sem o segredo
  `ANTHROPIC_API_KEY`, a coleta continua e só a catalogação fica parada.
- Chamadas usadas: {{> endpoint gemini/gerar}} e, na alternativa, {{> endpoint anthropic/mensagens}}.
- Viés residual do modelo é possível. Mitigações: prompt público, entrada cega, argumentos dos dois lados com o mesmo
  tamanho e limites duros nos efeitos.
