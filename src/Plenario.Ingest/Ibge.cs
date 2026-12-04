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

    /// <summary>Censo 2022 por município (tabela 4709, variável 93).</summary>
    public const string UrlCensoMunicipios = "https://apisidra.ibge.gov.br/values/t/4709/n6/all/v/93/p/last";
    /// <summary>Estimativas anuais de população por município, as 10 mais recentes (tabela 6579, variável 9324). Já contam
    /// nascimentos, mortes e migração, então a tendência de cada cidade sai daqui. Todas as datas de uma vez passam do
    /// limite de valores por consulta do SIDRA (400 Bad Request): 10 anos de 5.570 municípios cabem.</summary>
    public const string UrlEstimativasMunicipios = "https://apisidra.ibge.gov.br/values/t/6579/n6/all/v/9324/p/last%2010";

    /// <summary>Municípios com ao menos `minimo` habitantes no Censo 2022, com as estimativas de cada ano.</summary>
    public async Task<List<MunicipioIbge>> Municipios(long minimo, CancellationToken ct = default)
    {
        using var censo = await _http.GetJson(UrlCensoMunicipios, ct);
        var porCodigo = new Dictionary<string, MunicipioIbge>(StringComparer.Ordinal);
        foreach (var l in censo.RootElement.EnumerateArray().Skip(1))
        {
            var cod = l.Str("D1C");
            if (cod is null || cod.Length != 7 || !long.TryParse(l.Str("V"), out var pop) || pop < minimo) continue;
            var nome = l.Str("D1N") ?? cod;
            porCodigo[cod] = new MunicipioIbge
            {
                Codigo = cod,
                Nome = nome.Contains(" - ") ? nome[..nome.LastIndexOf(" - ", StringComparison.Ordinal)] : nome,
                Uf = UfPorCodigo.GetValueOrDefault(cod[..2], "?"),
                Censo2022 = pop,
            };
        }
        using var est = await _http.GetJson(UrlEstimativasMunicipios, ct);
        var cab = est.RootElement.EnumerateArray().First();
        // a coluna do ano é a que o cabeçalho chama de "Ano"; a do município, "Município"
        string? colAno = null, colMun = null;
        foreach (var p in cab.EnumerateObject())
        {
            var t = p.Value.GetString() ?? "";
            if (p.Name.EndsWith("C") && t.StartsWith("Ano", StringComparison.Ordinal)) colAno = p.Name;
            if (p.Name.EndsWith("C") && t.StartsWith("Município", StringComparison.Ordinal)) colMun = p.Name;
        }
        if (colAno is null || colMun is null) throw new InvalidOperationException("cabeçalho inesperado na tabela 6579");
        foreach (var l in est.RootElement.EnumerateArray().Skip(1))
        {
            if (l.Str(colMun) is not { } cod || !porCodigo.TryGetValue(cod, out var m)) continue;
            if (int.TryParse(l.Str(colAno), out var ano) && long.TryParse(l.Str("V"), out var pop)) m.Estimativas[ano] = pop;
        }
        return porCodigo.Values.OrderByDescending(m => m.Censo2022).ToList();
    }
}

public sealed class MunicipioIbge
{
    public string Codigo { get; set; } = "";
    public string Nome { get; set; } = "";
    public string Uf { get; set; } = "";
    public long Censo2022 { get; set; }
    public SortedDictionary<int, long> Estimativas { get; set; } = new();
}
