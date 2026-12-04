using System.Globalization;
using System.Text.Json;
using Plenario.Core.Modelo;

namespace Plenario.Ingest;

/// <summary>Votações do Plenário do Senado pela API de Dados Abertos (https://legis.senado.leg.br/dadosabertos).</summary>
public sealed class IngestorSenado
{
    public const string Base = "https://legis.senado.leg.br/dadosabertos";
    private readonly ClienteHttp _http;

    public IngestorSenado(ClienteHttp http) => _http = http;

    public async Task<List<Votacao>> Votacoes(DateOnly de, DateOnly ate, CancellationToken ct = default)
    {
        var r = new List<Votacao>();
        for (var ini = de; ini <= ate; ini = ini.AddMonths(1))
        {
            var fim = new[] { ini.AddMonths(1).AddDays(-1), ate }.Min();
            using var doc = await _http.GetJson($"{Base}/votacao?dataInicio={ini:yyyy-MM-dd}&dataFim={fim:yyyy-MM-dd}", ct);
            if (doc.RootElement.ValueKind != JsonValueKind.Array) continue;
            r.AddRange(doc.RootElement.EnumerateArray().Select(Mapear));
        }
        return r;
    }

    public static Votacao Mapear(JsonElement e)
    {
        var dataTexto = e.Str("dataSessao") ?? "";
        var v = new Votacao
        {
            Id = "senado:" + e.Str("codigoSessaoVotacao"),
            Casa = "senado",
            Url = e.Str("codigoMateria") is { } mat ? $"https://www25.senado.leg.br/web/atividade/materias/-/materia/{mat}" : null,
            Data = DateOnly.FromDateTime(DateTime.Parse(dataTexto, CultureInfo.InvariantCulture)),
            Descricao = e.Str("descricaoVotacao") ?? e.Str("ementa"),
            Aprovada = e.Str("resultadoVotacao") switch { "A" => true, "R" => false, _ => null },
        };
        v.Procedimental = Classificacao.EhProcedimental(v.Descricao);
        var ident = e.Str("identificacao");
        var prop = ident != null ? IdProposicao.DeIdentificacao(ident) : null;
        if (prop is null && e.Str("sigla") is { } s && e.Str("numero") is { } n && e.Int("ano") is { } a)
            prop = IdProposicao.Normalizar(s, n, a);
        if (prop != null) v.Proposicoes.Add(prop);

        foreach (var voto in e.Arr("votos"))
        {
            var nv = new VotoParlamentar
            {
                Parlamentar = "senado:" + voto.Str("codigoParlamentar"),
                Nome = voto.Str("nomeParlamentar") ?? "",
                Partido = voto.Str("siglaPartidoParlamentar"),
                Uf = voto.Str("siglaUFParlamentar"),
                Voto = NormalizarVoto.De(voto.Str("siglaVotoParlamentar")),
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
        // Quando a lista nominal não vem (votação simbólica), usa os totais que a API informar.
        if (v.Nominais.Count == 0)
        {
            v.Placar.Sim = e.Int("totalVotosSim") ?? 0;
            v.Placar.Nao = e.Int("totalVotosNao") ?? 0;
            v.Placar.Abstencao = e.Int("totalVotosAbstencao") ?? 0;
        }
        return v;
    }
}
