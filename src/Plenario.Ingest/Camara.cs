using System.Globalization;
using System.Text.Json;
using Plenario.Core.Modelo;

namespace Plenario.Ingest;

/// <summary>
/// Votações do Plenário da Câmara pela API de Dados Abertos (https://dadosabertos.camara.leg.br/api/v2).
/// </summary>
public sealed class IngestorCamara
{
    public const string Base = "https://dadosabertos.camara.leg.br/api/v2";
    private readonly ClienteHttp _http;

    public IngestorCamara(ClienteHttp http) => _http = http;

    /// <summary>Quantas votações detalhar ao mesmo tempo (3 pedidos cada): rápido sem pesar na API da Câmara.</summary>
    public int Paralelo { get; init; } = 3;

    /// <param name="conhecidas">Ids já gravados: não são detalhados de novo, a não ser que sejam de <paramref name="refazerDesde"/>
    /// em diante (votações recentes ainda podem ser corrigidas pela Câmara). Nulo = detalha todas.</param>
    public async Task<List<Votacao>> Votacoes(DateOnly de, DateOnly ate, CancellationToken ct = default,
        IReadOnlySet<string>? conhecidas = null, DateOnly? refazerDesde = null)
    {
        var r = new List<Votacao>();
        using var vagas = new SemaphoreSlim(Math.Max(1, Paralelo));
        int puladas = 0, falhas = 0;
        // A API limita o intervalo de datas por consulta; vamos mês a mês.
        for (var ini = de; ini <= ate; ini = ini.AddMonths(1))
        {
            var fim = new[] { ini.AddMonths(1).AddDays(-1), ate }.Min();
            string? url = $"{Base}/votacoes?dataInicio={ini:yyyy-MM-dd}&dataFim={fim:yyyy-MM-dd}&idOrgao=180&itens=200&ordem=ASC&ordenarPor=dataHoraRegistro";
            while (url != null)
            {
                using var doc = await _http.GetJson(url, ct);
                var ids = new List<string>();
                foreach (var item in doc.RootElement.Arr("dados"))
                {
                    var id = item.Str("id");
                    if (id is null) continue;
                    var data = DateOnly.TryParse(item.Str("data"), CultureInfo.InvariantCulture, out var d) ? d : (DateOnly?)null;
                    if (conhecidas is not null && conhecidas.Contains("camara:" + id) && (refazerDesde is null || data is null || data < refazerDesde))
                    { puladas++; continue; }
                    ids.Add(id);
                }
                // detalha em paralelo, mas devolve na ordem da lista
                var tarefas = ids.Select(async id =>
                {
                    await vagas.WaitAsync(ct);
                    try { return await Detalhar(id, ct); }
                    catch (HttpRequestException ex) when (ex.Message.Contains(" 404 "))
                    {
                        // a lista às vezes traz votações cujo detalhe ainda não foi publicado: pula e segue
                        Console.Error.WriteLine($"aviso: votação {id} sem detalhe na API (404), pulada");
                        return null;
                    }
                    catch (HttpRequestException ex)
                    {
                        // uma votação que falhou (mesmo depois de esperar) não derruba a coleta inteira: fica para a próxima rodada
                        Interlocked.Increment(ref falhas);
                        Console.Error.WriteLine($"aviso: votação {id} não baixou ({ex.Message}); fica para a próxima rodada");
                        return null;
                    }
                    finally { vagas.Release(); }
                }).ToList();
                foreach (var v in await Task.WhenAll(tarefas)) if (v is not null) r.Add(v);
                url = doc.RootElement.Arr("links").FirstOrDefault(l => l.Str("rel") == "next").Str("href");
            }
        }
        if (puladas > 0) Console.WriteLine($"  {puladas} votações já gravadas não foram baixadas de novo");
        if (falhas > 0) Console.WriteLine($"  {falhas} votações não baixaram e ficam para a próxima rodada");
        // se quase nada veio, a API está fora: melhor falhar e avisar do que gravar um mês pela metade sem dizer nada
        if (falhas > 0 && falhas > r.Count) throw new HttpRequestException($"a API da Câmara recusou {falhas} de {falhas + r.Count} votações");
        return r;
    }

    public async Task<Votacao> Detalhar(string id, CancellationToken ct = default)
    {
        // os três pedidos da mesma votação saem juntos
        var tDet = _http.GetJson($"{Base}/votacoes/{id}", ct);
        var tVotos = _http.GetJson($"{Base}/votacoes/{id}/votos", ct);
        var tOrient = _http.GetJson($"{Base}/votacoes/{id}/orientacoes", ct);
        await Task.WhenAll(tDet, tVotos, tOrient);
        using var det = tDet.Result;
        using var votos = tVotos.Result;
        using var orient = tOrient.Result;
        var v = Mapear(det.RootElement.GetProperty("dados"), votos.RootElement);
        foreach (var o in orient.RootElement.Arr("dados"))
            if (o.Str("siglaBancada") is { } b) v.Orientacoes[b] = NormalizarVoto.De(o.Str("orientacaoVoto") ?? o.Str("orientacao"));
        return v;
    }

    /// <summary>Página pública da votação: a sessão do Plenário (evento) na Câmara; sem evento, a ficha da proposição;
    /// só em último caso o registro na API, que no navegador aparece como JSON cru.</summary>
    public static string UrlVotacao(JsonElement v)
    {
        var evento = v.Str("idEvento") ?? UltimoSegmento(v.Str("uriEvento"));
        if (!string.IsNullOrEmpty(evento)) return $"https://www.camara.leg.br/evento-legislativo/{evento}";
        var prop = UltimoSegmento(v.Str("uriProposicaoObjeto"));
        if (prop is null)
            foreach (var p in v.Arr("proposicoesAfetadas")) { prop = p.Str("id"); if (prop != null) break; }
        if (!string.IsNullOrEmpty(prop)) return IngestorPautaCamara.UrlPagina(prop);
        return $"{Base}/votacoes/{v.Str("id")}";
    }

    private static string? UltimoSegmento(string? uri) =>
        string.IsNullOrEmpty(uri) ? null : uri.TrimEnd('/').Split('/')[^1];

    public static Votacao Mapear(JsonElement dados, JsonElement votosRaiz)
    {
        var v = new Votacao
        {
            Id = "camara:" + dados.Str("id"),
            Casa = "camara",
            Url = UrlVotacao(dados),
            Data = DateOnly.Parse((dados.Str("data") ?? dados.Str("dataHoraRegistro")!)[..10], CultureInfo.InvariantCulture),
            Descricao = dados.Str("descricao") ?? dados.Str("descUltimaAberturaVotacao"),
            Aprovada = dados.Int("aprovacao") switch { 1 => true, 0 => false, _ => null },
        };
        v.Procedimental = Classificacao.EhProcedimental(v.Descricao);
        foreach (var p in dados.Arr("proposicoesAfetadas"))
        {
            var sigla = p.Str("siglaTipo");
            var numero = p.Str("numero");
            var ano = p.Int("ano");
            if (sigla != null && numero != null && ano != null)
                v.Proposicoes.Add(IdProposicao.Normalizar(sigla, numero, ano.Value));
        }
        foreach (var voto in votosRaiz.Arr("dados"))
        {
            var dep = voto.TryGetProperty("deputado_", out var d) ? d : default;
            var nv = new VotoParlamentar
            {
                Parlamentar = "camara:" + dep.Str("id"),
                Nome = dep.Str("nome") ?? "",
                Partido = dep.Str("siglaPartido"),
                Uf = dep.Str("siglaUf"),
                Voto = NormalizarVoto.De(voto.Str("tipoVoto")),
            };
            v.Nominais.Add(nv);
            switch (nv.Voto)
            {
                case "sim": v.Placar.Sim++; break;
                case "nao": v.Placar.Nao++; break;
                case "abstencao": v.Placar.Abstencao++; break;
                default: v.Placar.Outros++; break;
            }
        }
        return v;
    }
}
