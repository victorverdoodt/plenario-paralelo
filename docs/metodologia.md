# Metodologia

## O ciclo diário

1. O job diário ingere as votações novas do Plenário da Câmara e do Senado (`plenario ingerir camara|senado`).
2. Proposições votadas que ainda não têm modelo aparecem em `plenario candidatas`. Cada uma ganha um arquivo em
   `data/proposicoes/` com a posição ideológica e os efeitos esperados, revisado por uma pessoa num pull request.
3. Notícias relevantes viram choques em `data/choques/`, também revisados num pull request.
4. O motor roda cada cenário de `cenarios/` e publica um JSON por cenário com o hash da entrada.

Nada que muda o resultado entra sem passar pelo Git, então todo resultado publicado pode ser refeito.

## Cenário

Um cenário (`cenarios/*.yaml`) define a população, os indicadores, o bem-estar, as sociedades e o eleitorado.
Para testar outra hipótese, crie um arquivo com `extends: base.yaml` e mude só o necessário, ou rode com
`--set caminho=valor`. Listas com `id` (sociedades, indicadores) são mescladas pelo id, e `remover: true` tira um item.

```bash
dotnet run --project src/Plenario.Cli -- simular --cenario cenarios/base.yaml \
  --set sociedades.ponderada.peso.termos.score_raciocinio=2
```

## População

Os agentes são distribuídos pelas UFs na proporção exata do Censo 2022 (SIDRA 4709). Cada agente carrega o peso
populacional da sua UF. Renda, escolaridade, faixa etária, ideologia e scores são sorteados das distribuições do
cenário, que podem variar por região e ter a média deslocada por categoria.

## Indicadores e efeitos

Cada indicador tem valor inicial, limites, uma tendência e uma taxa de reversão diária à tendência. Uma lei aprovada
agenda efeitos: quanto muda, em quanto tempo começa (`defasagem_dias`), por quanto tempo se distribui
(`duracao_dias`) e se a mudança é estrutural (`persistente`, que desloca a tendência) ou passageira.

Além dos indicadores de renda, emprego, preços, dívida, serviços, segurança, ambiente e liberdades, três medem o custo
de fazer as coisas no país: a carga tributária bruta (Tesouro Nacional, 32,22% do PIB em 2024, número revisto no boletim de 2025), a produtividade do
trabalho por hora (FGV IBRE, índice 4º tri 2019 = 100) e o tempo para abrir uma empresa (Mapa de Empresas, em horas).
Eles pesam 3%, 4% e 2% no bem-estar. Sobre o sentido: carga tributária mais alta conta como piora por convenção; o que
ela paga aparece nos outros indicadores (serviços, dívida), que a mesma lei também mexe. As proposições catalogadas antes
desses indicadores existirem não têm efeito sobre eles até serem catalogadas de novo.
As séries reais dos três vêm de relatórios sem API (Boletim da Carga Tributária do Tesouro, boletins trimestrais da
FGV IBRE e Mapa de Empresas): os números de cada publicação ficam escritos em `data/fontes/series.yaml` (fonte
`publicacao`), com o link para o documento, e entram na comparação real × simulado como as demais. A da FGV tem só os
trimestres com número no texto (o resto dos boletins está em gráfico), e a do Mapa de Empresas junta boletins
quadrimestrais e notas do governo; por isso ela fica como não verificada.

Dois indicadores medem condições de vida que as leis mexem devagar: o IDH (Radar IDHM 2026, de PNUD, IBGE e Fundação
João Pinheiro, calculado com a PNAD Contínua: 0,805 em 2024) e a parte da população atendida por rede coletora de esgoto
(SINISA 2025, do Ministério das Cidades: 62,3% em 2024, 59,7% em 2023). Eles pesam 2% e 3% no bem-estar, tirados da renda,
do desemprego, da inflação e dos serviços públicos. Os dois saem uma vez por ano e ficam em `data/fontes/series.yaml`
(fonte `publicacao`); do Radar IDHM entram só os anos com número no texto da divulgação (2012, 2021 e 2024). O SNIS, que o
SINISA substituiu, tem outra metodologia e fica de fora. Sem lei que os mexa, os dois ficam parados no valor de partida,
igual em todas as sociedades.

Mais dois indicadores medem serviços públicos de forma direta: `educacao` é o Ideb dos anos finais do fundamental (INEP,
todas as redes: 5,0 em 2023 e 5,3 em 2025) e `mortalidade_infantil` vem das Tábuas Completas de Mortalidade do IBGE
(12,3 por mil nascidos vivos em 2024). Pesam 3% e 2% no bem-estar, tirados dos serviços públicos e da renda. O Ideb sai
a cada dois anos e as tábuas, todo fim de novembro; os dois entram como séries de publicação.

O índice de liberdades (0 a 100) começa no índice de liberdades civis do V-Dem v16 para o Brasil em 2025 (0,871 × 100),
e a série `vdem_liberdades_civis` o calibra quando houver pontos bastantes. O índice de meio ambiente (0 a 100) usa a
mesma regra da segurança com outra série: os focos de queimada do satélite de referência do INPE, somados em 12 meses,
entram como exógena relativa (+10% de focos = −1 ponto), e o calibrador usa a mesma soma como alvo. A escala é convenção
do projeto; o PRODES continua só no ritmo do desmatamento do mapa.

Outras séries ficam no site para conferir, sem entrar na simulação: o Ideb dos anos iniciais e do ensino médio, a
expectativa de vida, os alertas do DETER na Amazônia e no Cerrado, as emissões do SEEG, o Gini anual do IBGE (que
também é alvo do indicador `desigualdade`), o estoque de empregos formais do Novo Caged (SGS 28763), a despesa por
habitante dos estados com saúde e educação (Siconfi, DCA Anexo I-E, despesas liquidadas), o Índice de Percepção da
Corrupção, a democracia liberal do V-Dem, as horas sem energia (DEC e FEC da ANEEL) e os acessos de banda larga fixa
(Anatel).

O índice de segurança (0 a 100) é calibrado pelos homicídios dolosos do Sinesp: a soma dos últimos 12 meses vira taxa
por 100 mil habitantes (213,4 milhões, estimativa do IBGE para 2025) e o índice é `100 − 2,5 × taxa`, ou seja, 0 com
40 homicídios por 100 mil e 100 com nenhum. O valor inicial do cenário (59,4) é essa conta em fevereiro de 2025. A
escala é uma convenção do projeto, escrita no `series.yaml`; o que a calibração usa é a direção e o tamanho das mudanças.

## Bem-estar

O bem-estar de um agente é a soma, em cada indicador, de peso × sentido × variação relativa ao valor inicial.
Os pesos podem mudar por grupo (a inflação pesa mais para o quintil mais pobre). Zero é "igual ao começo".

## Eleitorado

Enquanto a plataforma não tem votos, os agentes votam por conta própria: misturam a afinidade ideológica com a
proposição nos 12 eixos do teste (ADR-7) e o efeito esperado no próprio bem-estar, mais um ruído. A participação pode ter viés por grupo, para
imitar quem de fato vota em plataformas online. Quando há votos reais para a proposição, eles substituem os
sintéticos (`eleitorado.fonte: misto`).

### Votos da plataforma no simulador

Toda manhã, antes de simular, a rodada conta os votos dentro do D1 por proposição, voto e faixas do perfil, e grava
`data/votos-cidadaos/<proposição>.json` (`web/scripts/exportar-votos.ts`). Nenhum id sai do banco. Cada grupo
publicado tem pelo menos 10 pessoas: células menores perdem um atributo por vez (idade, escolaridade, raciocínio,
renda, região) até chegar a 10. O que sobra fica só com o voto, e só sai quando a proposição tem 10 votos ou mais,
a mesma regra do placar. Com o eleitorado `misto`, a proposição que tem esse arquivo é decidida pelos votos reais nas
sociedades direta e ponderada. As outras seguem com o eleitorado sintético.

Conversões: UF vira região. A renda por pessoa em salários mínimos vira quintil (até ½ = q1, ½ a 1 = q2, 1 a 2 = q3,
2 a 5 = q4, mais de 5 = q5; aproximação dos cortes da PNAD). A faixa do teste de matrizes vira o score de raciocínio
no centro da faixa (0,21, 0,625 ou 0,917).

## Monte a sua sociedade

O motor publica, ao lado de cada resultado, o arquivo `<cenario>-sociedades.json`. Ele contém os votos de cada
agente sintético, os atributos e as respostas de cada lei. Com ele, o site refaz no navegador qualquer regra de
decisão: quem decide (região, renda, idade, escolaridade, posição nos eixos), como os votos contam (1 pessoa, 1 voto
ou peso pelo score), o quórum, a correção pela população, a contagem por região e o atalho "como você", que usa o
resultado do teste. O teste `npm run test:sim` confere que o navegador chega aos mesmos números do motor.

## Fontes do Executivo

Os decretos vêm da base de legislação do Senado (`legis.senado.leg.br/dadosabertos/legislacao/lista`), que é aberta
e estável. O site do Planalto fica só como plano B, porque recusa conexões de robôs. Medidas provisórias vêm da API
do Congresso.

## Catalogação por IA

A IA transforma notícias em choques e proposições em modelos de efeito, sempre às cegas (sem autor nem partido), com
saída JSON validada contra limites públicos (`config/ia.yaml`). O provedor é configurável: `gemini` (Gemini 4 Hydrogen,
camada gratuita, até 5 pedidos por minuto e 20 por dia, e o que passar fica para a rodada seguinte) ou `claude` (API da
Anthropic). Sem chave nenhuma, o modo `manual` grava os pedidos em `data/ia/pedidos/`. Cada resposta guarda o modelo, o
hash do prompt e o hash da entrada, e o custo vai para `data/ia/custos.csv`.


Além das proposições em pauta, a rodada cataloga até 10 por dia das que já tiveram votação de mérito no plenário da
Câmara e ainda não têm modelo (`catalogar proposicoes --decididas`), das mais votadas para as menos. Sem isso, a
linha do tempo antes de hoje não teria nenhuma lei decidida, e as sociedades só divergiriam no futuro.

## Mapa vivo

A faixa "ao vivo", os balões e as camadas do mapa traduzem os indicadores nacionais da sociedade escolhida, no dia simulado, em números por estado. A base de cada UF é oficial. A simulação só aplica a variação desde o início do cenário (`web/src/sim/impacto.ts`, com testes que conferem os totais nacionais).

| Número | Base por UF | Como a simulação mexe |
|---|---|---|
| Mortes violentas | Anuário Brasileiro de Segurança Pública 2025 (FBSP), taxa por 100 mil em 2024 (20,8 no Brasil, 44.127 mortes) | proporcional a (100 − índice de segurança) / (100 − valor inicial) |
| Pobreza e extrema pobreza | IBGE, Síntese de Indicadores Sociais 2025, PNAD Contínua 2024, linhas de US$ 8,30 e US$ 3,00 por dia (PPC 2021): 26,6% e 4,8% no Brasil | elasticidade −1,5 à renda e +2 ao Gini (extrema: −2 e +3) |
| Renda por pessoa | IBGE, rendimento domiciliar per capita 2025 (R$ 2.316 no Brasil) | proporcional ao rendimento médio do trabalho |
| Desigualdade | IBGE, PNAD Contínua 2025, Gini do rendimento domiciliar per capita por UF (SIDRA 7435; 0,511 no Brasil) | proporcional ao Gini nacional da simulação |
| Educação | INEP, Ideb 2025 dos anos finais por UF (5,3 no Brasil). O valor do Paraná (5,9) veio da imprensa e precisa ser conferido na planilha do INEP | proporcional ao indicador `educacao` |
| Tempo agora | Open-Meteo (CC BY 4.0), consultada pelo navegador com as coordenadas fixas das 27 capitais | não entra na simulação, só no mapa |
| Ar agora | Open-Meteo Air Quality, PM2,5 do modelo CAMS (Copernicus), nas mesmas coordenadas. É modelo global de ~45 km, não medição de estação | não entra na simulação, só no mapa |

As elasticidades são **suposições** de visualização, na faixa da literatura de crescimento e pobreza (Bourguignon, 2003). Elas servem para mostrar a direção e a ordem de grandeza, não para prever o número exato. A população é a do Censo 2022.

Os balões "no país" (roubo e furto de veículo, roubo de carga, latrocínio, estupro, feminicídio, mortes por intervenção policial, desaparecidos, mortes no trânsito, armas apreendidas) usam a soma real dos últimos 12 meses do Sinesp (MJSP), e não a simulação. O assalto de rua (roubo a pedestre, de celular) não está na base nacional.

O contador "desde que você chegou" soma as mortes violentas no ritmo do cenário escolhido durante o tempo real em que a página está aberta. Os balões sorteiam um estado com chance proporcional ao número (mortes, pessoas na pobreza ou população) e comparam a sociedade escolhida com o Congresso (ou com a Direta, quando o Congresso é a escolhida).


### Terreno real

Cada hexágono do diorama (raio de 0,3 grau) vem de `web/src/dados/hexes.json`, gerado por `scripts/geo/gerar_hexes.py`:
estado pelo contorno do Natural Earth 1:10m (domínio público), altitude média do Copernicus DEM GLO-90 (© DLR e Airbus,
fornecido pela ESA) em degraus de 200 m, e a cobertura do solo do ESA WorldCover 2021 (CC BY 4.0): a fração de
floresta define quantas árvores o hex tem, e agro, área urbana e água tingem o chão. Rios principais e rodovias são
os traçados do Natural Earth 1:10m. As capitais continuam desenhadas em volta da posição real.

### Prédios reais

As 27 capitais têm os prédios do Overture Maps (release 2026-11-18, ODbL; reúne OpenStreetMap e os mapeamentos por
satélite da Microsoft e do Google), extraídos por `scripts/geo/predios/` num raio de 0,3 grau em volta de cada capital e
publicados em `web/public/predios/UF.json`. O arquivo de uma cidade só é baixado quando a câmera chega perto dela, e o
desenho muda com o zoom: de longe, células de ~1 km com a fração do chão coberta por prédios e a altura média; mais
perto, células de ~280 m no centro; bem perto, os 12 mil maiores prédios do centro, um a um. A altura é a registrada
(metros ou andares × 3 m) quando ao menos 30% dos prédios da célula a têm, o que acontece sobretudo em São Paulo,
Brasília, Fortaleza e parte do Rio; nos demais, dois andares (6 m). Ela é exagerada para a maquete: até 600 vezes de
longe e cerca de 2 vezes na rua.

As outras 289 cidades com 100 mil habitantes ou mais (Censo 2022 do IBGE) têm os prédios do mesmo release, extraídos
por `scripts/geo/predios/ov_cidades.py` num raio que cresce com a população (0,05 grau para 100 mil habitantes, até
0,15 grau para as maiores), com células de ~450 m de longe, de ~220 m no centro e até 5 mil prédios um a um. Ficam em
`web/public/predios/m/<código IBGE>.json`, com o índice em `indice.json`. A câmera mostra os prédios do lugar mais próximo
do centro da tela, seja capital ou não.

De perto (nível rua), cada lugar mostra **todos** os prédios do centro (raio de 0,015 grau nas capitais e 0,01 nas
outras cidades, até 20 mil, os mais perto do centro primeiro), cada um com o retângulo orientado do contorno real
(comprimento, largura e direção) e a altura do Overture ou, sem ela, andares x 3 m. Saem de
`scripts/geo/predios/ov_rua.py` em `web/public/predios/r/<id>.bin` (Int16, 6 valores por prédio; ver `LEIAME.json`)
e só são baixados quando a câmera chega perto. Nos níveis cidade e bairro, cada célula vira alguns prédios de tamanho
e cor sorteados de forma estável: a posição da mancha urbana é real, o desenho dentro da célula não. Sem altura
registrada, a altura é sorteada entre 1 e 4 andares. A cidade inteira assenta numa base plana na altura do degrau
mais alto sob ela, porque o mapa é feito de hexágonos de ~33 km em degraus e uma cidade cobre vários deles.

As ruas do centro de cada lugar (raio de 0,04 grau nas capitais e 0,03 nas outras cidades) vêm do tema
transportation do mesmo release do Overture, das vias expressas às ruas locais (sem trilhas, calçadas e acessos
internos), extraídas por `scripts/geo/predios/ov_vias.py` em `web/public/predios/v/<id>.bin` e desenhadas como faixas
com a largura típica de cada classe. De perto, carros andam por elas e pessoas pelas calçadas, em tamanho real e um
pouco mais rápidos que na vida real para o movimento aparecer; são ilustrativos, não dados de tráfego. De longe, o
mapa continua a maquete, com peças maiores que o real para serem vistas.

### Crescimento das cidades

A mancha urbana do nível cidade (as células de ~1 km ou ~450 m em volta do centro) acompanha a população estimada pelo
IBGE para o dia simulado. Para cada capital e cada cidade com prédios, `web/scripts/gerar-crescimento.ts` tira de
`data/ibge/municipios.json` (Censo 2022 e estimativas anuais, SIDRA 6579, coletadas pela rodada diária) uma taxa de
crescimento por ajuste log-linear nas estimativas feitas depois do Censo, e grava `web/src/dados/crescimento.json` antes
de cada build (`web/src/sim/crescimento.ts`, com testes). As estimativas de antes do Censo ficam de fora (estavam na base
antiga), e o próprio Censo só entra quando há uma estimativa só: as estimativas corrigem a cobertura do Censo (em São
Paulo, 3,9% a mais em 2024), e ligar as duas pontas daria um crescimento que não houve. A taxa fica entre −3% e +5% ao ano.

A mancha medida é a do release dos prédios (Overture, 2026-11-18). Em outro dia, ela tem `exp(taxa × anos)` dessa área:
a área acompanha a população, com densidade constante, o que é uma simplificação. Antes da data dos prédios, as células
mais longe do centro somem; depois, entram células novas encostadas na mancha (vizinhas de três ou mais ocupadas, só em
terra e dentro dos hexes da cidade), com 60% da cobertura média das vizinhas. Onde a cidade cresce é medido; o desenho
das células novas é ilustrativo. O crescimento é o mesmo em todas as sociedades: a simulação ainda não liga migração a
renda ou emprego. Os prédios um a um (nível rua) são os do release e não mudam.

### Desmatamento

`web/src/dados/desmatamento.json`, gerado por `scripts/geo/gerar_desmatamento.py`, traz para cada hexágono a perda de
cobertura arbórea de cada ano de 2001 a 2024, medida por satélite (Hansen/UMD/Google/USGS/NASA, Global Forest Change
v1.12, CC BY 4.0), em fração da área do hex. O dado é de perda de árvores, não só de desmatamento legal ou ilegal: inclui
corte de silvicultura (eucalipto e pinus no Sul e Sudeste) e perda por fogo. O script lê a camada `lossyear` em
amostragem (uma linha a cada 40 e uma coluna a cada 4, ~1 km), por isso hexes pequenos têm imprecisão de alguns pontos.

Depois de 2024 o site projeta: cada hex segue perdendo no seu ritmo médio de 2020 a 2024, corrigido pelo PRODES/INPE
(a taxa oficial de corte raso): na Amazônia e no Cerrado o ritmo é multiplicado pela razão entre a taxa mais recente
(estimativa 2026: 3.335 km² e 5.517 km²) e a média de 2020 a 2024 (10.213 km² e 9.149 km²), cerca de 0,33 e 0,60.
Nos outros biomas, sem série PRODES recente, fica o ritmo do satélite. Até o início da simulação o
ritmo é o real; dali em diante ele é multiplicado por (100 − meio ambiente) ÷ (100 − meio ambiente inicial), entre 0 e 3:
com o índice parado o ritmo é o de hoje, se ele cai a perda acelera, e a 100 ela para. A projeção não faz rebrota. As
árvores do hex somem na fração da floresta que a perda projetada leva, e a camada "Desmatamento" pinta cada hex pela
perda medida mais a projetada, de 0 a 30% ou mais da área.

## Placar da plataforma

Com 10 votos ou mais numa proposição, a API publica a divisão sim/não/abstenção. Abaixo disso, publica só a quantidade, para o site dizer quantos faltam. O aviso muda com o tamanho da amostra (`web/src/sim/amostra.ts`):

- **Menos de 10 votos**: "faltam X votos", com uma barra de progresso.
- **De 10 a 99**: "amostra muito pequena: não representa a opinião do país".
- **100 ou mais**: margem de erro de 95% sobre sim × não, 1,96·√(p(1−p)/n). Quando a diferença é menor que duas margens, o site diz "empate técnico".

Quem vota escolheu participar, e a amostra não é sorteada, então a margem é um piso. Enquanto menos de 5.000 pessoas tiverem votado, a gaveta mostra o selo "base ainda pequena".

## Futuro e projeções

A rodada diária roda os cenários com `--set hoje=<data>`. O cenário base tem `horizonte_meses: 24`, então o fim vira hoje + 24 meses. Até hoje, o motor usa os choques reais (séries oficiais) e as leis votadas. Depois de hoje, não há choque novo: cada indicador segue a tendência e a reversão calibradas, mais o efeito das leis que cada sociedade aprovou. O site abre a linha do tempo em "hoje" e marca o trecho projetado.

**Faixa de incerteza.** A calibração separa os últimos 6 meses com dado real e mede o erro do modelo neles sem tê-los usado (`erro_validacao`). O resultado publica esse erro por indicador em `incerteza`. O site desenha a faixa de 80% (P10 a P90) em volta da sociedade escolhida: ±1,28 × erro × √(meses desde hoje ÷ 6). Indicador sem série oficial (serviços, segurança, meio ambiente, liberdades) não tem como medir o erro, e a projeção aparece sem faixa.

**Registro e auditoria das projeções.** Toda rodada diária guarda uma foto do que o cenário base projetava naquele
dia (`fotografar`): o valor no último dia de cada mês, do mês de hoje até o fim do horizonte, por sociedade e indicador,
com o erro que desenhava a faixa, a versão do motor e o hash da entrada. A foto vai para `data/projecoes/base/<dia>.json`
no mesmo commit dos dados que a geraram e nunca é refeita, então o histórico do git prova o que foi projetado e quando.
Depois, o comando `auditar` confere as fotos com o dado oficial que já saiu e grava `data/auditoria/base.json`:

- Só a sociedade indireta é conferida. Ela é o Brasil real (as leis que o Congresso aprovou); as outras são
  contrafactuais e não têm dado oficial.
- O alvo de cada indicador é o mesmo da calibração (série do `series.yaml`, conversão do campo `calibra` ou alvo
  derivado), com a mesma convenção de datas: a série mensal vale no último dia do mês.
- Entra na conta uma foto por mês, a primeira do mês (a "safra"), para cada mês com dado oficial a partir da foto.
  O horizonte é quantos meses separam a foto do mês medido (0 = o próprio mês).
- Para cada comparação: projetado, real, erro (projetado − real), a faixa de 80% da foto e se o real caiu dentro.
  O resumo por horizonte (até 2, 3 a 5, 6 a 11 e 12 a 24 meses) traz o erro médio absoluto, o viés e a cobertura da
  faixa. Uma faixa bem calibrada acerta perto de 80% das vezes; muito menos que isso quer dizer que ela é estreita demais.

O site mostra, em cada gráfico de projeção, os pontos do dado oficial e a frase "projetamos X para o mês M; o dado
oficial foi Y", com o resumo das conferências. As fotos começam na primeira rodada diária com este registro (dezembro de 2026): projeções
anteriores não foram guardadas e não são reconstruídas, porque rodar o motor de hoje sobre o passado não é o que foi
projetado na época.

**Ainda não entra** (próximos passos): as expectativas do boletim Focus do Banco Central como choques futuros (IPCA, Selic, câmbio, PIB) e o voto da plataforma decidindo a Direta a partir da data em que a votação fecha.

## Limites que precisam estar claros

- Os efeitos de cada lei são estimativas. Eles são públicos, têm fonte e podem ser contestados num pull request,
  mas continuam sendo hipóteses.
- Quem vota na plataforma não representa o Brasil. A sociedade "direta corrigida" existe para mostrar o tamanho
  desse viés.
- O peso por score é, na prática, uma epistocracia. O projeto o trata como objeto de estudo, não como proposta.
  Um teste de matrizes online não é um teste de QI validado; o score se chama "raciocínio" por isso.
