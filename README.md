# Plenário Paralelo

**E se cada lei votada no Congresso fosse decidida pelos cidadãos?** O Plenário Paralelo é uma simulação aberta que
compara o Brasil governado pela Câmara e pelo Senado reais com o Brasil que teria saído das mesmas votações decididas
por todo mundo, com voto igual (democracia direta) ou com o voto pesado por testes (democracia ponderada).

Todas as sociedades começam iguais e recebem os mesmos choques do mundo real (juros, câmbio, safra, violência,
notícias). A única diferença entre elas é quem decide cada proposição. Tudo o que muda o resultado (pesos, efeitos das
leis, fórmulas, prompts da IA) é público e versionado aqui, e cada resultado traz o hash da entrada para qualquer pessoa
refazer a conta.

**Site:** [plenario-paralelo.pages.dev](https://plenario-paralelo.pages.dev)

![O Brasil em miniatura: indicadores à esquerda, linha do tempo à direita e o mapa 3D no meio](docs/img/brasil.jpg)

## Sumário

- [O que dá para fazer no site](#o-que-dá-para-fazer-no-site)
- [Como funciona](#como-funciona)
- [Metodologia](#metodologia)
- [Fontes de dados](#fontes-de-dados)
- [Coleta diária](#coleta-diária)
- [Segurança e anti-fraude](#segurança-e-anti-fraude)
- [Privacidade e LGPD](#privacidade-e-lgpd)
- [Rodar localmente](#rodar-localmente)
- [Estrutura do repositório](#estrutura-do-repositório)
- [Como contribuir](#como-contribuir)
- [Licença](#licença)

## O que dá para fazer no site

| | |
| --- | --- |
| **Ver o Brasil de cada sociedade.** Um mapa 3D em hexágonos com relevo, florestas, rios, cidades e prédios reais reage aos indicadores da sociedade escolhida. A linha do tempo mostra cada lei, decreto, notícia e dado oficial, com a fonte, e segue depois de hoje como projeção. | ![Mapa colorido pelo desmatamento](docs/img/desmatamento.jpg) |
| **Votar no que está na pauta.** "Em votação" lista as proposições na pauta do Plenário da Câmara, com um resumo neutro e argumentos a favor e contra do mesmo tamanho. O voto abre quando a proposição entra na pauta e fecha no dia em que os deputados votam. | ![Proposições em votação com argumentos a favor e contra](docs/img/em-votacao.jpg) |
| **Ver como votaram.** "Como votaram" traz as votações do Plenário da Câmara e do Senado e o voto de cada parlamentar, com busca por nome, partido ou UF. | ![Voto de cada parlamentar numa votação nominal](docs/img/votos-parlamentares.jpg) |
| **Seguir deputados e senadores.** Toque em "☆ Seguir" em "Como votaram" ou busque em "Seguindo". Com login, a lista fica na conta e vale em qualquer aparelho. A central mostra cada voto nominal de mérito, os dias em que o parlamentar faltou às votações do Plenário (com a ausência justificada do Senado à parte) e os gastos da cota parlamentar do mês, com o link oficial. O botão "Seguindo" no topo conta as novidades desde a última visita, e dá para receber um aviso por dia no celular ou no computador. | |
| **Montar a sua sociedade.** Escolha quem decide (região, renda, idade, escolaridade, área, posição nos 12 eixos) e como os votos contam. Há atalhos prontos: tecnocracia, epistocracia, consenso de 2/3, federativo, só jovens, só os mais pobres e outros. O navegador refaz todas as votações e mostra o Brasil que sairia dali. | ![Monte a sua sociedade](docs/img/monte-a-sua.jpg) |
| **Comparar projeções.** Até hoje o caminho é simulado com os dados reais; depois, cada sociedade segue com as leis que aprovou. A faixa em volta da curva é o erro do modelo medido em meses que ele não viu. | ![Projeções por indicador](docs/img/projecoes.jpg) |
| **Conferir o Brasil real.** Selic, dólar, Ibovespa, commodities, desemprego, homicídios e outras séries oficiais, atualizadas todo dia, com o link da fonte. | ![Séries oficiais do Brasil real](docs/img/brasil-real.jpg) |

### Participar

Para votar, a pessoa entra (Google ou link por e-mail), aceita o uso dos dados, informa o perfil em faixas e faz o
teste de eixos. São uns 10 minutos com o teste curto. Os testes de matrizes e de conhecimento político são opcionais.

<p>
  <img src="docs/img/participar.jpg" alt="Passo a passo para participar, com o tempo de cada etapa" width="100%">
</p>

<p>
  <img src="docs/img/resultado-teste.png" alt="Resultado do teste de eixos: ideologia mais perto, jeito de decidir e pensador" width="32%">
  <img src="docs/img/voto-registrado.png" alt="Voto registrado, com botões para compartilhar" width="32%">
  <img src="docs/img/meu-perfil.png" alt="Meu perfil: dados em faixas e os 12 eixos" width="32%">
</p>

- **Teste de eixos, curto ou completo.** 12 eixos, de economia a "quem decide". O curto tem 36 afirmações (3 por
  eixo); o completo tem 60 (5 por eixo). Quem fez o curto pode completar depois respondendo só as 24 que faltam.
- **Ideologias, jeito de decidir e pensadores.** O resultado mostra as 3 ideologias mais perto, o método de decisão
  mais perto (ligado a uma sociedade ou a um atalho do Monte a sua) e os 3 pensadores e estadistas históricos mais
  parecidos, com ilustrações próprias. Só entram pessoas já falecidas, cada uma com a obra ou o ato que embasa a
  posição; políticos vivos ficam de fora, por neutralidade.
- **Subir de nível (opcional).** O teste de matrizes (raciocínio com figuras, 12 itens gerados por regras abertas) e o
  de conhecimento político (12 perguntas factuais sobre as regras do jogo, com a fonte de cada uma) dão peso ao voto nas
  sociedades ponderadas. Sem eles, o voto conta igual na Direta e com o peso mínimo nas ponderadas.
- **Compartilhar.** Depois de votar, o cartão "Voto registrado!" tem Compartilhar, WhatsApp e Copiar link. Nas
  proposições que a Câmara já votou, quem votou antes vê "Você votou X. A Câmara aprovou/rejeitou". O link `/p/<id>`
  tem prévia com o título da proposição e não identifica quem votou nem como. O resultado do teste também vira uma
  imagem gerada no navegador.
- **Meu perfil.** Mostra o que está guardado no servidor (faixas, votos com data, conta sem e-mail), com download em
  JSON, atualização do perfil e os botões para apagar o perfil e os votos ou a conta inteira.

## Como funciona

```mermaid
flowchart LR
  A[APIs da Câmara, Senado, IBGE, BCB, Sinesp] -->|coleta diária| B[data/ no Git]
  N[Notícias e pauta] -->|IA às cegas + validação| B
  V[Votos da plataforma, D1] -->|agregados, grupos de 10+| B
  B --> M[Motor C# determinístico]
  M -->|JSON com hash| S[Site Three.js no Cloudflare Pages]
  S -->|voto, perfil em faixas| V
```

1. **Todo dia às 06:00 (Brasília)** um job do GitHub Actions coleta as votações, a pauta, os atos do Executivo, as
   notícias e as séries oficiais, e grava tudo em `data/`. O commit é a trilha de auditoria.
2. **A IA cataloga às cegas.** Cada proposição em pauta recebe um resumo neutro, argumentos dos dois lados, a posição
   nos 12 eixos e os efeitos esperados nos indicadores. O texto vai sem autor, partido nem orientação do governo, e a
   saída passa por limites duros (efeito máximo, prazos, indicadores válidos). Notícias viram choques só com uma fonte
   de imprensa real coletada. Cada arquivo guarda o modelo, o hash do prompt e o hash da entrada (ADR-6).
3. **O motor simula.** Um motor em C# (.NET 8), determinístico, roda cada cenário de `cenarios/` com os mesmos choques
   para todas as sociedades e publica um JSON por cenário.
4. **O site desenha.** O site (Vite, TypeScript, Three.js) lê o JSON e mostra o Brasil de cada sociedade. A API de
   participação roda em Pages Functions com banco D1, tudo no plano gratuito da Cloudflare (ADR-1).

## Metodologia

A metodologia completa está em [docs/metodologia.md](docs/metodologia.md), a calibração em
[docs/calibracao.md](docs/calibracao.md) e as decisões em [docs/adr/](docs/adr/).

### As sociedades e os modos de apuração

| Sociedade | Quem decide cada proposição |
| --- | --- |
| **Congresso** (indireta) | O resultado real da Câmara e do Senado. |
| **Direta** | A maioria simples de quem votou: 1 pessoa, 1 voto. |
| **Ponderada** | A maioria de quem votou, com cada voto pesando `0,5 + 1,0 × raciocínio + 0,5 × conhecimento`, entre 0,25 e 3 (ADR-5). O cenário `epistocracia-forte` testa pesos maiores. |
| **Direta corrigida** | A Direta reponderada para a amostra ter a composição da população por região e renda (pós-estratificação). Ela mostra o tamanho do viés de quem participa. |
| **Monte a sua** | Qualquer combinação de filtro, peso, quórum e contagem por região, refeita no navegador com os mesmos eleitores simulados. Um teste (`npm run test:sim`) confere que o navegador chega aos mesmos números do motor. |

Enquanto uma proposição não tem votos reais suficientes, quem vota são agentes sintéticos distribuídos pelas UFs na
proporção do Censo 2022. Cada agente mistura a afinidade ideológica com a proposição nos 12 eixos e o efeito esperado
no próprio bem-estar, mais um ruído, e a participação tem viés por renda e escolaridade, como na vida real. Quando a
proposição tem votos da plataforma (agregados em grupos de 10 ou mais), eles substituem os sintéticos nas sociedades
Direta e Ponderada. As faixas dos testes viram scores pelo centro da faixa (0,21, 0,625 ou 0,917).

No placar da plataforma, com menos de 10 votos o site mostra só quantos faltam; de 10 a 99 avisa que a amostra é muito
pequena; com 100 ou mais, mostra a margem de erro de 95% e diz "empate técnico" quando a diferença é menor que duas
margens. Quem vota escolheu participar, então essa margem é um piso.

### Indicadores e bem-estar

Cada indicador tem valor inicial, limites, tendência e reversão diária à tendência. Uma lei aprovada agenda efeitos
com defasagem, duração e, se for estrutural, mudança na tendência. O bem-estar de cada agente soma, em cada indicador,
peso × sentido × variação relativa ao início, com pesos que mudam por grupo (a inflação pesa mais para os mais pobres).

| Indicador | Calibração |
| --- | --- |
| Renda, desemprego, inflação, Gini, dívida | IBGE (PNAD Contínua, IPCA) e Banco Central. Selic, câmbio, commodities (IC-Br), produção industrial e safra entram como choques iguais em todas as sociedades, com elasticidades públicas em `cenarios/base.yaml`. |
| Segurança (0 a 100) | Homicídios dolosos do Sinesp: a soma de 12 meses vira taxa por 100 mil, e o índice é `100 − 2,5 × taxa` (0 com 40 homicídios por 100 mil, 100 com nenhum). |
| Carga tributária | Tesouro Nacional, Boletim da Carga Tributária Bruta (32,22% do PIB em 2024). |
| Produtividade | FGV IBRE, produtividade do trabalho por hora (4º tri 2019 = 100). |
| Burocracia | Tempo para abrir uma empresa, Mapa de Empresas do governo federal (horas). |
| IDH | Radar IDHM 2026 (PNUD, IBGE e Fundação João Pinheiro, com a PNAD Contínua): 0,805 em 2024. |
| Saneamento | População atendida por rede coletora de esgoto, SINISA 2025 do Ministério das Cidades: 62,3% em 2024. |
| Desmatamento | Perda de cobertura arbórea por hexágono de 2001 a 2024 (Global Forest Change, Hansen/UMD). Depois de 2024, o ritmo de cada hex é o médio de 2020 a 2024 corrigido pelo PRODES/INPE (Amazônia ×0,33 e Cerrado ×0,60, a razão entre a taxa mais recente e a média do período) e multiplicado por quanto o índice de meio ambiente da sociedade piorou ou melhorou. |
| Pobreza, renda e mortes por UF (mapa) | Base oficial por UF (IBGE, Síntese de Indicadores Sociais; FBSP, Anuário de Segurança Pública 2025). A simulação só aplica a variação desde o início, com elasticidades de visualização indicadas como suposição. |

Valores sem fonte ainda (serviços públicos, liberdades, a ideologia dos agentes nos 10 eixos novos) estão marcados como
suposição em [docs/calibracao.md](docs/calibracao.md). A calibração automática ajusta tendências e escalas contra as
séries reais e guarda o erro de validação de cada indicador; é esse erro que desenha a faixa de 80% das projeções.
Cada rodada também guarda a projeção do dia em `data/projecoes/`, e o comando `auditar` a confere com o dado oficial
quando ele sai (`data/auditoria/`).

### Mapa 3D com relevo, prédios e ruas reais

<p>
  <img src="docs/img/rio-relevo.jpg" alt="Rio de Janeiro com relevo real e a mancha urbana" width="64%">
  <img src="docs/img/rio-ruas.jpg" alt="Centro do Rio com prédios e ruas reais, no celular" width="32%">
</p>

- **Terreno:** cada hexágono (raio de 0,3 grau) tem a altitude do Copernicus DEM GLO-90, a cobertura do solo do ESA
  WorldCover 2021 (a fração de floresta define as árvores) e os rios, rodovias e divisas do Natural Earth.
- **Prédios:** as 27 capitais e as 289 cidades com 100 mil habitantes ou mais (Censo 2022) têm os prédios do Overture
  Maps (OpenStreetMap e mapeamentos por satélite), com contorno orientado e altura registrada quando existe. O desenho
  muda com o zoom: células de ~1 km de longe, prédio a prédio no centro.
- **Crescimento:** a mancha urbana de cada cidade acompanha a população estimada pelo IBGE para o dia simulado. A taxa
  sai das estimativas anuais por município feitas depois do Censo 2022: no passado a mancha encolhe, na projeção ganha
  células novas encostadas na borda.
- **Ruas:** o tema de transporte do Overture, das vias expressas às ruas locais, com carros e pessoas ilustrativos de
  perto.
- **Clima agora:** temperatura e chuva das 27 capitais pela Open-Meteo, consultada pelo navegador.

### Limites

- Os efeitos de cada lei são estimativas públicas, com fonte, que podem ser contestadas num pull request. Continuam
  sendo hipóteses.
- Quem vota na plataforma não representa o Brasil. A Direta corrigida existe para mostrar o tamanho desse viés.
- O peso por teste é, na prática, uma epistocracia. O projeto o trata como objeto de estudo, não como proposta. O teste
  de matrizes não é um teste de QI validado; por isso o score se chama "raciocínio".
- Ainda não entram: as expectativas do boletim Focus como choques futuros, a correlação entre os eixos dos agentes e um
  crescimento das cidades que dependa da sociedade (hoje ele segue o IBGE, igual em todas).

## Fontes de dados

| Dado | Fonte |
| --- | --- |
| Votações, pauta, proposições e votos nominais | [Câmara dos Deputados, Dados Abertos](https://dadosabertos.camara.leg.br) e [Senado Federal, Dados Abertos](https://www12.senado.leg.br/dados-abertos) |
| Deputados e senadores em exercício, cota parlamentar (CEAP e CEAPS) | [Câmara, Dados Abertos](https://dadosabertos.camara.leg.br) (`/deputados`, `/deputados/{id}/despesas`) e [Senado, Dados Abertos](https://www12.senado.leg.br/dados-abertos) (`/senador/lista/atual` e a API administrativa `despesas_ceaps`) |
| Decretos e medidas provisórias | [Senado Federal, base de legislação](https://legis.senado.leg.br/dadosabertos) |
| População por UF e município, desocupação, produção industrial, safra | [IBGE, SIDRA](https://sidra.ibge.gov.br) (Censo 2022, tabela 4709; estimativas, tabela 6579) |
| Selic, câmbio, IPCA, dívida, IBC-Br, crédito, IC-Br | [Banco Central, SGS](https://dadosabertos.bcb.gov.br/dataset/29265-sgs) |
| Homicídios e outros crimes | [Ministério da Justiça, Sinesp VDE](https://www.gov.br/mj/pt-br/assuntos/sua-seguranca/seguranca-publica/estatistica/dados-nacionais-1/base-de-dados-e-notas-metodologicas-dos-gestores-estaduais-sinesp-vde-2015-a-2025) e [Atlas da Violência (Ipea e FBSP)](https://www.ipea.gov.br/atlasviolencia/) |
| IDH | [PNUD, IBGE e Fundação João Pinheiro, Radar IDHM 2026](https://www.undp.org/pt/node/586216) |
| Saneamento | [Ministério das Cidades, SINISA 2025](https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/saneamento/sinisa/resultados-sinisa/RELATORIO_SINISA_ESGOTAMENTO_SANITARIO_2025.pdf) |
| Mortes violentas por UF | [Fórum Brasileiro de Segurança Pública, Anuário 2025](https://forumseguranca.org.br/anuario-brasileiro-seguranca-publica/) |
| Carga tributária | [Tesouro Nacional, Boletim da Carga Tributária Bruta 2025](https://cdn.tesouro.gov.br/sistemas-internos/apex/producao/sistemas/thot/arquivos/publicacoes/54334_1699660/Boletim_CTB_2025.pdf) |
| Produtividade do trabalho | [FGV IBRE, Observatório da Produtividade](https://ibre.fgv.br/observatorio-produtividade) |
| Tempo para abrir empresa | [Mapa de Empresas](https://www.gov.br/empresas-e-negocios/pt-br/mapa-de-empresas) |
| Desmatamento | [INPE, PRODES (TerraBrasilis)](https://terrabrasilis.dpi.inpe.br) e [Global Forest Change (Hansen/UMD/Google/USGS/NASA)](https://glad.earthengine.app/view/global-forest-change) |
| Relevo | [Copernicus DEM GLO-90](https://dataspace.copernicus.eu/explore-data/data-collections/copernicus-contributing-missions/collections-description/COP-DEM) |
| Cobertura do solo | [ESA WorldCover 2021](https://esa-worldcover.org) |
| Rios, rodovias e divisas | [Natural Earth](https://www.naturalearthdata.com) |
| Prédios e ruas | [Overture Maps](https://overturemaps.org) (inclui © colaboradores do [OpenStreetMap](https://www.openstreetmap.org/copyright)) |
| Clima agora | [Open-Meteo](https://open-meteo.com) |
| Notícias | Feeds RSS da Agência Brasil, Agência Câmara, Agência Senado, Folha e g1 (lista em `data/fontes/noticias.yaml`) |
| Retratos dos pensadores | [Wikidata](https://www.wikidata.org) e [Wikimedia Commons](https://commons.wikimedia.org), só imagens em domínio público, CC0, CC BY ou CC BY-SA, redesenhadas e vetorizadas, com o crédito ao lado |

A licença e a atribuição de cada conjunto estão em [DADOS-LICENCAS.md](DADOS-LICENCAS.md).

## Coleta diária

O workflow [`diario.yml`](.github/workflows/diario.yml) roda às 09:00 UTC (06:00 em Brasília) e faz, nesta ordem:

1. **Coleta em paralelo** as votações da Câmara e do Senado, MPs, decretos, notícias, pauta, proposições, séries
   oficiais e população por município. Se uma fonte falha, as outras seguem.
2. **Coleta incremental.** Pega só a última semana; votações já gravadas não são detalhadas de novo, as notícias do dia
   se juntam ao arquivo que já existe e a população por município só é baixada de novo a cada 30 dias. Uma recarga do
   passado é feita à mão com `de=AAAA-MM-DD`. A Câmara espera e tenta de novo quando recebe 429.
3. **Cataloga com IA** as notícias de ontem, as proposições em pauta e até 10 por dia das já votadas sem modelo (o que
   dá decisões ao passado da linha do tempo). A cota diária do Gemini é somada entre as rodadas.
4. **Exporta os votos da plataforma**, contados dentro do D1 e agregados em grupos de 10 ou mais.
5. **Calibra** contra as séries reais, **grava** tudo no repositório e **roda os cenários** com `hoje` = a data da
   rodada.
6. **Publica** o site no Cloudflare Pages com os resultados.

Hoje o repositório tem mais de 3.900 votações do Plenário, das quais mais de 780 com o voto de cada parlamentar. As
demais são simbólicas: o presidente anuncia o resultado sem registrar votos, e o site diz isso em vez de mostrar placar.

## Segurança e anti-fraude

O voto é aberto a qualquer pessoa com e-mail, então a defesa contra contas falsas é uma fórmula pública, aplicada sem
olhar o conteúdo do voto ([ADR-8](docs/adr/adr-8-contas-falsas.md)):

- **Uma caixa de e-mail, uma conta.** O e-mail é normalizado antes do HMAC (minúsculas, sem `+apelido`, sem pontos no
  Gmail), e o login com Google cai na mesma conta do link por e-mail. Domínios de e-mail descartável são recusados.
- **Turnstile** da Cloudflare no pedido do link por e-mail, no máximo 3 links por hora, e link de uso único que vale
  15 minutos.
- **Limite por IP:** no máximo 5 contas novas por IP em 24 horas, contadas com um HMAC do IP salgado pelo dia, sem
  ligação com a conta, apagado em 24 horas.
- **Peso por conta:** conta criada depois da abertura da proposição não conta para ela; o peso cresce com a idade da
  conta até 14 dias; o link por e-mail vale 0,8 e o Google 1; contas com menos de 30 dias somam no máximo 20% do peso
  de cada proposição.
- **Detecção de picos:** um dia com votos muito acima da média de 14 dias da proposição (z > 6, com 30 votos ou mais)
  marca "pico em análise", e o placar aparece com e sem aquele dia.
- **Perfil exigido na API:** `POST /api/votar` responde 403 com o que falta, não só o botão.
- Cookies `__Host-`, `X-Frame-Options: DENY`, `frame-ancestors 'none'`, `nosniff` e segredos só nos cofres do GitHub e
  da Cloudflare.

## Privacidade e LGPD

Opinião política é dado pessoal sensível (LGPD, art. 5º, II, e art. 11). Por isso
([ADR-4](docs/adr/adr-4-transparencia-e-privacidade.md) e [ADR-9](docs/adr/adr-9-perfil-para-votar.md)):

- **Consentimento destacado**, numa caixa própria, com a finalidade escrita: ponderar e corrigir os votos.
- **O e-mail não é guardado.** A conta é um id aleatório, e o perfil fica ligado só a ele.
- **Só faixas no servidor:** UF, faixa etária, escolaridade, renda por pessoa, área (opcional), a faixa de cada eixo e
  a faixa dos testes opcionais. As respostas dos testes e os scores ficam no navegador.
- **Nada sai sem agregação.** Os votos que entram na simulação e o placar só saem em grupos de 10 pessoas ou mais;
  células menores perdem atributos até chegar a 10.
- **Acesso, portabilidade e exclusão** (art. 18): Meu perfil mostra tudo o que está guardado, com download em JSON;
  `POST /api/apagar` apaga o perfil e os votos, ou a conta inteira.
- **Nada de dado individual no repositório.** Código, pesos, efeitos e votações do Congresso são públicos; e-mails,
  ids, respostas e votos individuais nunca.
- **Quem você segue fica na conta.** Com login, a lista de deputados e senadores seguidos, os filtros e o que já foi
  lido ficam na tabela `seguindo_conta`, ligados só ao id aleatório da conta, para valer em qualquer aparelho. Eles
  aparecem em Meu perfil e no download dos dados, e somem ao apagar a conta. Sem login, a lista fica só no navegador
  e sobe para a conta no primeiro login. Os avisos no aparelho (web push) são por aparelho: com login, a inscrição
  aponta para a conta e segue a lista dela. O aviso por e-mail ficou de fora de propósito, porque o servidor não
  guarda e-mail.

## Rodar localmente

Precisa do [.NET 8](https://dotnet.microsoft.com/download) e do Node 22 (`web/.nvmrc`).

```bash
# testes do motor e do site
dotnet test
cd web && npm ci && npm run test:sim && npm run test:api && cd ..

# simular com os dados reais do repositório
dotnet run --project src/Plenario.Cli -- simular --cenario cenarios/base.yaml --saida out --set hoje=$(date +%F)
dotnet run --project src/Plenario.Cli -- abertas --saida out/abertas.json
dotnet run --project src/Plenario.Cli -- exportar-votacoes --saida out/votacoes

# abrir o site com esse resultado
mkdir -p web/public/resultados && cp -r out/. web/public/resultados/
cd web && VITE_DADOS_URL=. npm run dev
```

O `scripts/testar-local.sh` (ou `.ps1` no Windows) faz a coleta e a simulação de ponta a ponta. Sem rodar o motor, `npm run dev` abre o exemplo com dados fictícios que vem em `web/public/dados/`. Outros comandos:

```bash
# testar uma hipótese sem mudar o arquivo
dotnet run --project src/Plenario.Cli -- simular --cenario cenarios/base.yaml \
  --set sociedades.ponderada.peso.termos.score_raciocinio=2
# coletar votações de um período
dotnet run --project src/Plenario.Cli -- ingerir camara --de 2025-02-01 --ate 2025-02-28
# proposições votadas que ainda não têm modelo
dotnet run --project src/Plenario.Cli -- candidatas
# guardar a projeção de hoje e conferir as guardadas com o dado oficial (docs/metodologia.md, "Futuro e projeções")
dotnet run --project src/Plenario.Cli -- fotografar --resultado out/base.json
dotnet run --project src/Plenario.Cli -- auditar
```

Parâmetros de URL do site: `?foco=RJ` chega perto de uma capital, `?dados=<url>` abre outro resultado, `?cenario=`
troca o cenário e `?leve` força o modo leve do 3D.

A API de participação (login, perfil, votos) roda em Pages Functions com D1. Para usá-la localmente, aplique as
migrações com `npx wrangler d1 migrations apply plenario-paralelo-votos --local`, crie um `web/.dev.vars` com os
segredos listados no topo de [`web/wrangler.toml`](web/wrangler.toml) e rode `npm run build && npx wrangler pages dev dist`.

## Estrutura do repositório

| Pasta | O que tem |
| --- | --- |
| `cenarios/` | Cenários: população, indicadores, bem-estar, sociedades e eleitorado. Herdam com `extends`. |
| `config/` | Limites da IA e áreas da Tecnocracia por área. |
| `data/votacoes/`, `data/pauta/`, `data/atos/` | Votações, pauta e atos do Executivo, gravados pela coleta diária. |
| `data/proposicoes/` | Uma proposição por arquivo: posição nos eixos e efeitos esperados, com a fonte e a auditoria da IA. |
| `data/choques/`, `data/noticias/` | Choques externos e as notícias que os sustentam. |
| `data/series/`, `data/fontes/` | Séries oficiais e a lista de fontes. |
| `data/votos-cidadaos/` | Votos da plataforma, só agregados em grupos de 10 ou mais pessoas. |
| `prompts/` | Prompts públicos da catalogação por IA. |
| `src/Plenario.Core` | Motor determinístico. |
| `src/Plenario.Ingest` | Clientes das APIs da Câmara, do Senado, do IBGE, do BCB e das demais fontes. |
| `src/Plenario.Cli` | Linha de comando. |
| `web/src` | Site (Vite, TypeScript, Three.js). |
| `web/servidor`, `web/functions`, `web/migrations` | API de participação e banco D1. |
| `scripts/geo/` | Geração do terreno, do desmatamento, dos prédios e das ruas. |
| `docs/` | Metodologia, calibração, ADRs, requisitos e propostas, documentados no [VVPost](https://github.com/victorverdoodt/vvpost-community). |

## Como contribuir

Com um modelo de lei:

1. Rode `plenario candidatas` para ver as proposições votadas sem modelo.
2. Crie ou corrija `data/proposicoes/<SIGLA>-<NUMERO>-<ANO>.yaml` com `votacoes`, `posicao`, `efeitos` e `fonte`
   (veja `exemplos/dados/proposicoes/`).
3. Abra um pull request explicando de onde vieram os números.

Para contestar um efeito, um peso ou uma calibração, abra um pull request ou uma issue com a fonte.

## Licença

O código está sob a [licença MIT](LICENSE). Os dados de terceiros seguem a licença de cada fonte, com a lista completa
e a atribuição em [DADOS-LICENCAS.md](DADOS-LICENCAS.md).
