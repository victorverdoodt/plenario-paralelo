---
type: guide
id: calibracao
status: em andamento
---
# Calibração do cenário base

Cada número do `cenarios/base.yaml` com a origem e o estado. "Verificado" quer dizer conferido na fonte oficial;
"suposição" quer dizer valor de partida que precisa de fonte ou de estimativa melhor. Toda troca de valor entra por
pull request citando a fonte.

## Indicadores (1º/02/2025)

| Indicador | Valor | Fonte | Estado |
| --- | --- | --- | --- |
| `renda_media` | R$ 3.343 | IBGE, PNAD Contínua, trimestre nov/24 a jan/25, rendimento real habitual de todos os trabalhos ([Agência Brasil](https://agenciabrasil.ebc.com.br/economia/noticia/2025-02/taxa-de-desemprego-sobe-para-65-no-trimestre-encerrado-em-janeiro)) | verificado |
| `desemprego` | 6,5% | IBGE, PNAD Contínua, mesmo trimestre ([IBGE](https://agenciadenoticias.ibge.gov.br/agencia-noticias/42753-taxa-de-desocupacao-vai-a-6-5-no-trimestre-encerrado-em-janeiro.html)) | verificado |
| `inflacao` | 4,56% | IBGE, IPCA 12 meses até jan/25 ([IBGE](https://agenciadenoticias.ibge.gov.br/agencia-noticias/42631-ipca-desacelera-para-0-16-menor-taxa-para-janeiro-desde-1994.html)) | verificado |
| `desigualdade` | 0,506 | IBGE, Gini do rendimento domiciliar per capita 2024 ([Agência Gov](https://agenciagov.ebc.com.br/noticias/202505/desigualdade-cai-ao-menor-nivel-desde-2012-indica-ibge)) | verificado |
| `divida_publica` | 76,1% do PIB | Banco Central, dívida bruta do governo geral, dez/24 ([BCB](https://www.bcb.gov.br/content/estatisticas/hist_estatisticasfiscais/202501_Texto_de_estatisticas_fiscais.pdf)) | verificado |
| `servicos_publicos` | 50 | índice de referência | suposição |
| `seguranca` | 59,4 | 100 − 2,5 × homicídios por 100 mil habitantes em 12 meses (Sinesp, mar/24 a fev/25: 16,3); ver "Calibração automática" | convenção calibrada |
| `meio_ambiente` | 50 | índice de referência; a variação é calibrada pelos focos de queimada do satélite de referência (INPE), soma de 12 meses: +10% de focos = −1 ponto | convenção calibrada |
| `liberdades` | 87,1 | V-Dem v16, índice de liberdades civis do Brasil em 2025 (0,871) × 100 ([Our World in Data](https://ourworldindata.org/grapher/civil-liberties-index-vdem?country=~BRA)) | verificado |
| `idh` | 0,805 | PNUD, IBGE e FJP, Radar IDHM 2026: IDHM do Brasil em 2024, calculado com a PNAD Contínua ([PNUD](https://www.undp.org/pt/node/586216)) | verificado |
| `educacao` | 5,0 | INEP, Ideb 2023 dos anos finais do fundamental, todas as redes; 5,3 em 2025 ([Agência Gov](https://agenciagov.ebc.com.br/noticias/202608/ideb-avanca-em-todas-as-etapas-da-educacao-basica)) | verificado |
| `mortalidade_infantil` | 12,3 por mil | IBGE, Tábuas Completas de Mortalidade 2024 ([IBGE](https://biblioteca.ibge.gov.br/visualizacao/periodicos/3097/tcmb_2024.pdf)) | verificado |
| `saneamento` | 62,3% | Ministério das Cidades, SINISA 2025: população total atendida por rede coletora de esgoto em 2024, IES0001 ([relatório](https://www.gov.br/cidades/pt-br/acesso-a-informacao/acoes-e-programas/saneamento/sinisa/resultados-sinisa/RELATORIO_SINISA_ESGOTAMENTO_SANITARIO_2025.pdf), p. 20) | verificado |

## População

| Parâmetro | Fonte | Estado |
| --- | --- | --- |
| População por UF | IBGE, Censo 2022, SIDRA 4709 | verificado |
| Renda por região | Proporções por quintil são estimativas. Referência para calibrar: renda domiciliar per capita 2024 de R$ 2.020 no Brasil, R$ 2.499 no Sul e R$ 1.319 no Nordeste (IBGE) | suposição |
| Escolaridade | aproximação da PNAD Contínua Educação 2023 | suposição |
| Faixa etária do eleitorado | aproximação do TSE 2024 | suposição |
| Ideologia (eixos e ajustes) | sem fonte ainda; candidatos: Estudo Eleitoral Brasileiro (ESEB), LAPOP/Barômetro das Américas | suposição |
| Scores de raciocínio e conhecimento | sintéticos até haver dados da plataforma | suposição |

## Dinâmica

Taxas de reversão, pesos do bem-estar e o viés de participação do eleitorado sintético são escolhas de modelo, não
medidas. Ficam como suposição até haver séries históricas para ajustar (por exemplo, quanto tempo o desemprego leva
para voltar à tendência depois de um choque).

## Próximos passos

1. Trocar os quatro índices de referência por séries oficiais (Atlas da Violência, PRODES, V-Dem).
2. Calibrar renda e escolaridade por região a partir das tabelas do SIDRA, gerando o YAML por script.
3. Estimar a ideologia por região e renda a partir do ESEB.

## Séries reais como parâmetros (exógenas)

Desde dezembro de 2026, séries reais coletadas todo dia (lista em `data/fontes/series.yaml`) entram na simulação
pelo bloco `exogenas` do cenário. Cada mês, a variação da série vira um choque igual nas três sociedades:

| Série | Fonte | Afeta | Ideia |
| --- | --- | --- | --- |
| Selic (meta) | Banco Central, SGS 432 | desemprego, inflação, dívida | juros altos esfriam a economia com ~6 meses de defasagem; na dívida entra o nível (juros acima de 9% fazem a dívida crescer todo mês) |
| Dólar | Banco Central, SGS 1 | inflação | repasse cambial |
| IC-Br agropecuária | Banco Central, SGS 27575 | inflação, renda | preço da comida e renda do campo |
| IC-Br energia | Banco Central, SGS 27577 | inflação | combustível e luz |
| IC-Br metal | Banco Central, SGS 27576 | renda | renda da mineração |
| Produção industrial | IBGE, PIM com ajuste sazonal (tabela 8888, variável 12607) | desemprego | atividade industrial, sem o sobe e desce do calendário |
| Safra de grãos | IBGE, LSPA (tabela 6588) | renda, inflação | agro e preço dos alimentos |
| Homicídios dolosos | Sinesp VDE (MJSP), mensal, soma de 12 meses | segurança | +10% de homicídios tira 3 pontos do índice, de forma persistente. O Atlas da Violência (anual) fica no site para conferir. |

As elasticidades em `cenarios/base.yaml` são ordens de grandeza, marcadas como suposição. Para testar outra, use
`--set` ou um cenário que herde do base. O IC-Br geral fica só no site, porque somá-lo aos subíndices contaria o mesmo efeito duas vezes. Ibovespa, cotações de soja, petróleo, café, milho e minério, endividamento
e inadimplência das famílias são acompanhados no site (aba "Brasil real") e podem virar exógenas do mesmo jeito.

## Calibração automática contra o Brasil real

O comando `calibrar --cenario cenarios/base.yaml` compara a trajetória da sociedade indireta (o Brasil real: mesmos
choques e as leis que o Congresso de fato aprovou) com as séries oficiais que medem cada indicador. Hoje são três:
desocupação da PNAD (desemprego), IPCA em 12 meses (inflação) e dívida bruta (dívida pública). Para cada um, ajusta:

| Parâmetro | O que é |
| --- | --- |
| `tendencia` | para onde o indicador anda quando nada o empurra. É a parte do caminho real que o modelo ainda não explica. |
| `reversao` | quão rápido ele anda até a tendência (fração por dia), escolhida numa grade de 0 a 0,03. |
| `escala_exogenas` | multiplica as elasticidades das exógenas desse indicador, de 0 a 3. 1 = as suposições do cenário. |

A **segurança** não tem estatística oficial única de 0 a 100, então o alvo dela vem dos homicídios dolosos do Sinesp
por uma conversão escrita no `series.yaml` (campo `calibra` da série `homicidios_sinesp`): a soma dos últimos 12 meses
vira taxa por 100 mil habitantes (213,4 milhões, estimativa do IBGE para 2025) e o índice é `100 − 2,5 × taxa`, ou seja,
0 com 40 homicídios por 100 mil e 100 com nenhum. O valor inicial do cenário (59,4) é essa conta em fevereiro de 2025.
Quando um índice não tem série nem conversão assim, mas tem exatamente uma exógena relativa e absoluta, o alvo é
derivado dela (`Calibrador.AlvoDerivado`): `inicial + elasticidade × (soma de 12 meses / soma no início − 1)`. O que o
calibrador ganha com isso é a tendência e a reversão, que mantêm a projeção do futuro coerente com o ritmo real dos
homicídios.

A busca é determinística: grade para escala e reversão, mínimos quadrados para a tendência. Uma penalidade leve puxa
a escala para 1 e a tendência para o valor inicial, para o ajuste não decorar ruído. O resultado vai para
`data/calibracao/base.yaml`, com o erro de cada indicador antes e depois. O `erro_validacao` mede o erro nos últimos
6 meses quando a calibração usa só os meses anteriores. Se ele for muito maior que `erro_depois`, o ajuste decorou
em vez de explicar.

O cenário aplica esse arquivo em toda rodada (`calibracao:` no base.yaml), e ele entra no hash da entrada. O workflow
diário recalibra todo dia e grava o arquivo no commit, então cada mudança fica no histórico. Para rodar sem a
calibração, use `--set calibracao=`.

A calibração é igual para as quatro sociedades e não mexe nos efeitos das leis. Então ela não favorece nenhum modo
de decidir: só faz o ponto de partida comum seguir o Brasil que de fato aconteceu.
