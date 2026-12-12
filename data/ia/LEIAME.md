# Catalogação por IA: custos e modo manual

- `custos.csv`: uma linha por execução da catalogação pela API (modelo, modo, tokens e custo estimado em US$).
- `pedidos/`: no modo manual (`--ia manual` ou `modo: manual` em `config/ia.yaml`), cada pedido ao modelo fica aqui,
  com o prompt (`sistema`), o conteúdo (`usuario`) e o esquema da resposta.
- `noticias/AAAA/AAAA-MM-DD.json`: registro de que a IA leu as notícias do dia, com a resposta inteira (choques e
  notícias descartadas com o motivo). Dia sem registro (faltou cota, deu erro) é lido de novo na rodada seguinte.
- `respostas/`: a resposta de cada pedido, com o mesmo nome. Quem responde segue o mesmo prompt e o mesmo esquema.
  Ao rodar o comando de novo, a resposta passa pela mesma validação automática do modo pela API e o pedido sai da fila.

Fluxo manual:

    dotnet run --project src/Plenario.Cli -- catalogar choques --ia manual --dia 2026-12-03
    # responder data/ia/pedidos/*.json em data/ia/respostas/
    dotnet run --project src/Plenario.Cli -- catalogar choques --ia manual --dia 2026-12-03
