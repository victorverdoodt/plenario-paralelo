using Plenario.Core.Modelo;

namespace Plenario.Ingest;

/// <summary>População residente por UF do Censo 2022 (SIDRA, tabela 4709, variável 93).</summary>
public sealed class IngestorIbge
{
    public const string UrlPopulacaoUf = "https://apisidra.ibge.gov.br/values/t/4709/n3/all/v/93/p/last";

    public static readonly IReadOnlyDictionary<string, string> UfPorCodigo = new Dictionary<string, string>
    {
        ["11"] = "RO", ["12"] = "AC", ["13"] = "AM", ["14"] = "RR", ["15"] = "PA", ["16"] = "AP", ["17"] = "TO",
        ["21"] = "MA", ["22"] = "PI", ["23"] = "CE", ["24"] = "RN", ["25"] = "PB", ["26"] = "PE", ["27"] = "AL", ["28"] = "SE", ["29"] = "BA",
        ["31"] = "MG", ["32"] = "ES", ["33"] = "RJ", ["35"] = "SP",
        ["41"] = "PR", ["42"] = "SC", ["43"] = "RS",
        ["50"] = "MS", ["51"] = "MT", ["52"] = "GO", ["53"] = "DF",
    };

    private readonly ClienteHttp _http;
    public IngestorIbge(ClienteHttp http) => _http = http;

    public async Task<SortedDictionary<string, long>> PopulacaoPorUf(CancellationToken ct = default)
    {
        using var doc = await _http.GetJson(UrlPopulacaoUf, ct);
        var r = new SortedDictionary<string, long>(StringComparer.Ordinal);
        foreach (var linha in doc.RootElement.EnumerateArray().Skip(1)) // a primeira linha é o cabeçalho
        {
            var cod = linha.Str("D1C");
            if (cod != null && UfPorCodigo.TryGetValue(cod, out var uf) && long.TryParse(linha.Str("V"), out var pop))
                r[uf] = pop;
        }
        if (r.Count != 27) throw new InvalidOperationException($"SIDRA devolveu {r.Count} UFs, esperado 27");
        return r;
    }
}
