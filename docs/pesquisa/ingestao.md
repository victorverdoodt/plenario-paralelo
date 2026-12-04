---
type: explanation
id: pesquisa-ingestao
---
# Como os monitores do Congresso coletam os dados, e o que adotamos

Levantamento feito em dezembro de 2026.

## O que os monitores fazem

| Projeto | Como coleta | O que mede |
| --- | --- | --- |
| [Radar do Congresso](https://congressoemfoco.com.br/noticia/17737/congresso-em-foco-lanca-plataforma-inedita-sobre-acao-dos-parlamentares) (Congresso em Foco) | Dados abertos da Câmara e do Senado | Governismo de cada parlamentar: o voto em plenário comparado com a orientação do líder do governo; abstenção e ausência contam contra ([metodologia descrita aqui](https://www.congressoemfoco.com.br/noticia/5508/governo-ou-oposicao-veja-o-alinhamento-de-cada-deputado-com-lula-nas-votacoes)) |
| [Basômetro](https://www.journalism.co.uk/spotlight-on-interactive-data-journalism-at-brazilian-newspaper-estad-o-de-s-o-paulo/) (Estadão) | Raspagem das votações nos sites das duas Casas | Apoio ao governo por parlamentar e por partido |
| [DIAP](https://mail.diap.org.br/images/stories/analise_governismo_camara_2023-06.pdf) | Votações nominais da Câmara | Governismo por partido, só em votações nominais de mérito com pelo menos 20% de divergência entre governo e oposição; procedimentos à parte; votações simbólicas fora |
| [congressbr](https://www.cambridge.org/core/journals/latin-american-research-review/article/congressbr-an-r-package-for-analyzing-data-from-brazils-chamber-of-deputies-and-federal-senate/697BB8D9ADD0DC4E42DD0D6EC58CB26D) (pacote R acadêmico) | APIs das duas Casas | Pontos ideais por IRT bayesiano, coesão partidária (índice de Rice); alerta que um projeto tem várias votações e que votações secretas não têm voto individual |
| Painéis em lote ([Base dos Dados](https://basedosdados.org), Kaggle) | Arquivos anuais da Câmara | Séries históricas para análise |

## O que adotamos

1. **Carga anual pelos arquivos em lote da Câmara** (`votacoes`, `votacoesProposicoes`, `votacoesOrientacoes`,
   `votacoesVotos`), que são quatro downloads por ano em vez de duas chamadas por votação
   ([lista dos arquivos](https://dadosabertos.camara.leg.br/swagger/arquivos.html)). A API fica para a atualização
   diária. Comando: `plenario ingerir camara-ano --ano 2025`.
2. **Só Plenário, e mérito separado de procedimento.** Requerimentos (retirada de pauta, adiamento, urgência) ficam
   marcados como `procedimental` e não decidem a proposição. `plenario candidatas` só lista proposições com votação de
   mérito.
3. **Orientações de bancada**, incluindo a do Governo, gravadas em cada votação. Servem para o índice de governismo
   (`plenario alinhamento`) e, adiante, para estimar a posição ideológica de cada proposição sem chute manual.
4. **Votações simbólicas e secretas** entram com o resultado, mas sem votos individuais.
5. **Atos do Executivo:** medidas provisórias pela API da Câmara (`ingerir mpv`) e decretos pela lista anual da
   base de legislação do Senado (`ingerir decretos`), com o índice do Planalto como plano B. O Diário Oficial completo em XML (INLABS, da Imprensa Nacional) exige cadastro
   gratuito; dá para trocar a fonte dos decretos por ele guardando o login nos secrets do GitHub.
6. **Fonte em tudo:** cada votação guarda o link oficial, e cada proposição, ato e choque leva a lista de fontes. A
   saída do motor tem uma linha do tempo de eventos com as fontes e o que mudou em cada sociedade, para o site
   mostrar como um mapa de acompanhamento.

## Próximos passos

- Estimar a posição de cada proposição pelos votos (pontos ideais por IRT, como no congressbr), em vez de preencher
  `posicao` à mão.
- Tratar MP rejeitada ou que perdeu a validade: hoje a MP vale desde a publicação e não é revertida.
- Usar a classificação temática da Câmara (`proposicoesTemas`) para sugerir quais indicadores uma proposição afeta.
