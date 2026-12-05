# Licenças dos dados

O **código** do Plenário Paralelo é distribuído sob a [licença MIT](LICENSE).

Os **dados de terceiros** guardados neste repositório e publicados no site continuam sob a licença de cada fonte. A
tabela abaixo diz de onde vem cada conjunto e como citá-lo. Quem reutilizar estes arquivos precisa manter a atribuição
e seguir os termos da fonte original.

| Dados | Onde ficam | Fonte | Licença / termos |
| --- | --- | --- | --- |
| Prédios (contornos e alturas) | `web/public/predios/` | Overture Maps Foundation, que inclui dados de © colaboradores do OpenStreetMap | [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Os arquivos derivados continuam sob ODbL (compartilhar pela mesma licença) |
| Relevo dos hexágonos | `web/src/dados/hexes.json` | Copernicus DEM GLO-90, © DLR e Airbus, fornecido pela ESA | Licença do Copernicus DEM: uso livre com atribuição |
| Cobertura do solo | `web/src/dados/hexes.json` | ESA WorldCover 2021 | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Rodovias, rios e divisas | `web/src/dados/` | Natural Earth | Domínio público |
| Perda de cobertura florestal | `web/src/dados/desmatamento.json` | Hansen/UMD/Google/USGS/NASA, Global Forest Change | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Desmatamento (Amazônia e Cerrado) | `data/series/`, `web/src/dados/prodes.ts` | INPE, PRODES (TerraBrasilis) | Dados abertos do INPE: citar a fonte (ver termos no TerraBrasilis) |
| Clima e chuva em tempo real | consultado pelo navegador | Open-Meteo | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| Votações, pauta e proposições | `data/votacoes/`, `data/pauta/`, `data/proposicoes-camara/` | Câmara dos Deputados e Senado Federal (dados abertos) | Dados abertos governamentais: uso livre, com citação da fonte |
| Decretos e medidas provisórias | `data/atos/` | Senado Federal, base de legislação (dados abertos) | Dados abertos governamentais: uso livre, com citação da fonte |
| Selic, câmbio, IPCA, dívida, IBC-Br, crédito e IC-Br | `data/series/` | Banco Central do Brasil (SGS) | Dados abertos do BCB: uso livre, com citação da fonte |
| Desocupação, produção industrial, safra e população (também o crescimento das cidades no mapa) | `data/series/`, `data/ibge/`, `web/src/dados/crescimento.json` | IBGE (SIDRA e estimativas de população) | Dados abertos do IBGE: uso livre, com citação da fonte |
| Homicídios e outros crimes | `data/series/` | Ministério da Justiça e Segurança Pública, Sinesp VDE | Dados abertos governamentais: uso livre, com citação da fonte |
| Taxa de homicídios | `data/series/` | Ipea e FBSP, Atlas da Violência | Uso livre, com citação da fonte |
| Carga tributária | `data/fontes/series.yaml` | Tesouro Nacional, Boletim da Carga Tributária Bruta | Publicação oficial: citar a fonte |
| IDH | `data/fontes/series.yaml` | PNUD, IBGE e Fundação João Pinheiro, Radar IDHM 2026 | Publicação oficial: citar a fonte |
| Saneamento (coleta de esgoto) | `data/fontes/series.yaml` | Ministério das Cidades, SINISA | Dados abertos governamentais: uso livre, com citação da fonte |
| Focos de queimada e alertas do DETER | `data/series/` | INPE, Programa Queimadas e DETER (TerraBrasilis) | Dados abertos do INPE: gratuitos, citar a fonte |
| Ideb (Brasil e UF) | `data/fontes/series.yaml`, `web/src/sim/impacto.ts` | INEP | Dados públicos do INEP: citar a fonte |
| Mortalidade infantil e expectativa de vida | `data/fontes/series.yaml` | IBGE, Tábuas Completas de Mortalidade | Dados abertos do IBGE: uso livre, com citação da fonte |
| Gini por UF | `data/series/`, `web/src/sim/impacto.ts` | IBGE, PNAD Contínua (SIDRA 7435) | Dados abertos do IBGE: uso livre, com citação da fonte |
| Despesa dos estados por função | `data/series/` | Tesouro Nacional, Siconfi (DCA) | Dados abertos governamentais: uso livre, com citação da fonte |
| Empregos formais (Novo Caged) | `data/series/` | Ministério do Trabalho, via SGS do Banco Central | Dados abertos governamentais: uso livre, com citação da fonte |
| Liberdades civis e democracia liberal | `data/fontes/series.yaml` | V-Dem v16, via Our World in Data | [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/): derivados destes números seguem a mesma licença |
| Índice de Percepção da Corrupção | `data/fontes/series.yaml` | Transparência Internacional | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): "Corruption Perceptions Index by Transparency International is licensed under CC BY 4.0" |
| Emissões de gases de efeito estufa | `data/fontes/series.yaml` | Observatório do Clima, SEEG 13 | Sem licença explícita; o SEEG pede citação ("Fonte: SEEG, seeg.eco.br") |
| Horas e interrupções sem energia (DEC, FEC) | `data/fontes/series.yaml` | ANEEL | Dados públicos: citar a fonte |
| Acessos de banda larga fixa | `data/fontes/series.yaml` | Anatel | Dados abertos governamentais: citar a fonte |
| Qualidade do ar agora | consultado pelo navegador | Open-Meteo Air Quality, modelo CAMS (Copernicus) | Atribuir CAMS e Open-Meteo; uso não comercial gratuito |
| Produtividade do trabalho | `data/fontes/series.yaml` | FGV IBRE, Observatório da Produtividade | Números copiados das publicações, com citação. Não redistribuímos os relatórios |
| Ibovespa | `data/series/` | Cotação via Yahoo Finance | Só para referência no site. A redistribuição em massa segue os termos do Yahoo |
| Notícias | `data/noticias/` | Feeds RSS de Agência Brasil, Agência Câmara, Agência Senado, Folha e g1 | Guardamos só título, resumo curto e link. O texto e os direitos são de cada veículo |

Os arquivos que a IA cataloga (`data/choques/auto/`, `data/proposicoes/auto/`, `data/ia/`) e os resultados da simulação
(`out/` e o site) são produzidos pelo projeto e seguem a licença MIT, sem prejuízo das licenças dos dados de entrada
citados acima.

Se você é titular de algum destes dados e acha que a atribuição está incompleta, abra uma issue.
