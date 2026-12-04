using System.Globalization;
using System.Text.Json;
using Plenario.Core.Config;
using Plenario.Core.Modelo;

namespace Plenario.Ingest;

/// <summary>Uma série real acompanhada ao lado da simulação (data/fontes/series.yaml).</summary>
public sealed class SerieConfig
{
    public string Id { get; set; } = "";
    public string Nome { get; set; } = "";
    public string? Unidade { get; set; }
    /// <summary>bcb-sgs (Banco Central), sidra (IBGE), yahoo (cotações de bolsa e commodities) ou ipea-atlas (Atlas da Violência).</summary>
    public string Fonte { get; set; } = "bcb-sgs";
    public string Codigo { get; set; } = "";
    /// <summary>Filtro opcional dentro da série (ex. sigla da UF no Atlas da Violência).</summary>
    public string? Filtro { get; set; }
    public string Grupo { get; set; } = "economia";
    /// <summary>Indicador da simulação que esta série mede, para comparar real e simulado.</summary>
    public string? Indicador { get; set; }
    public string Desde { get; set; } = "2019-01-01";
    public bool Verificada { get; set; }
    public bool Ativa { get; set; } = true;
    public string? Nota { get; set; }

    /// <summary>Página onde qualquer pessoa confere o número na fonte.</summary>
    public string UrlPublica => Fonte switch
    {
        "bcb-sgs" => $"https://www3.bcb.gov.br/sgspub/consultarvalores/consultarValoresSeries.do?method=consultarValores&optSelecionaSerie={Codigo}",
        "yahoo" => $"https://finance.yahoo.com/quote/{Uri.EscapeDataString(Codigo)}/history",
        "ipea-atlas" => "https://www.ipea.gov.br/atlasviolencia/dados-series",
        "sidra" => "https://sidra.ibge.gov.br/tabela/" + Codigo.Split('/', StringSplitOptions.RemoveEmptyEntries).ElementAtOrDefault(1),
        _ => "",
    };
}

public sealed class ListaSeries
{
    public List<SerieConfig> Series { get; set; } = new();
    public static ListaSeries Carregar(string arquivo) =>
        CarregadorCenario.Yaml.Deserialize<ListaSeries>(File.ReadAllText(arquivo)) ?? new();
}



public sealed class ColetorSeries
{
    private readonly HttpClient _http;

    public ColetorSeries(HttpClient? http = null)
    {
        _http = http ?? new HttpClient(new HttpClientHandler { AutomaticDecompression = System.Net.DecompressionMethods.All }) { Timeout = TimeSpan.FromSeconds(60) };
        if (!_http.DefaultRequestHeaders.Contains("User-Agent"))
            _http.DefaultRequestHeaders.Add("User-Agent", "plenario-paralelo/0.1 (pesquisa)");
    }

    public async Task<List<PontoReal>> Baixar(SerieConfig s, DateOnly ate, CancellationToken ct = default)
    {
        var desde = DateOnly.Parse(s.Desde, CultureInfo.InvariantCulture);
        switch (s.Fonte)
        {
            case "bcb-sgs":
            {
                // a API do SGS limita séries diárias a 10 anos por consulta
                var r = new List<PontoReal>();
                for (var ini = desde; ini <= ate; ini = ini.AddYears(5))
                {
                    var fim = new[] { ini.AddYears(5).AddDays(-1), ate }.Min();
                    var url = $"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{s.Codigo}/dados?formato=json&dataInicial={ini:dd/MM/yyyy}&dataFinal={fim:dd/MM/yyyy}";
                    r.AddRange(LerSgs(await _http.GetStringAsync(url, ct)));
                }
                return r;
            }
            case "yahoo":
            {
                var p1 = new DateTimeOffset(desde.ToDateTime(TimeOnly.MinValue), TimeSpan.Zero).ToUnixTimeSeconds();
                var p2 = new DateTimeOffset(ate.ToDateTime(TimeOnly.MaxValue), TimeSpan.Zero).ToUnixTimeSeconds();
                var url = $"https://query1.finance.yahoo.com/v8/finance/chart/{Uri.EscapeDataString(s.Codigo)}?period1={p1}&period2={p2}&interval=1d";
                return LerYahoo(await _http.GetStringAsync(url, ct));
            }
            case "sidra":
            {
                // codigo = caminho da consulta no SIDRA do IBGE, ex. /t/8888/n1/all/v/12607/p/all/c544/129314
                var url = "https://apisidra.ibge.gov.br/values" + s.Codigo;
                return LerSidra(await _http.GetStringAsync(url, ct));
            }
            case "ipea-atlas":
            {
                // API nova do Atlas (2026): abrangência 1 = Brasil, 3 = UF (filtro = código IBGE da UF, ex. 35 = SP).
                var url = $"https://www.ipea.gov.br/dados-api/series-values/{s.Codigo}/{(s.Filtro is null ? 1 : 3)}";
                return LerIpea(await _http.GetStringAsync(url, ct), s.Filtro);
            }
            default:
                throw new ArgumentException($"fonte de série desconhecida: {s.Fonte}");
        }
    }

    public static List<PontoReal> LerSgs(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var r = new List<PontoReal>();
        foreach (var e in doc.RootElement.EnumerateArray())
        {
            if (e.Str("data") is not { } d || e.Str("valor") is not { } v) continue;
            if (!double.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out var x)) continue;
            r.Add(new(DateOnly.ParseExact(d, "dd/MM/yyyy", CultureInfo.InvariantCulture), x));
        }
        return r;
    }

    public static List<PontoReal> LerYahoo(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var res = doc.RootElement.GetProperty("chart").GetProperty("result")[0];
        var ts = res.GetProperty("timestamp").EnumerateArray().Select(t => t.GetInt64()).ToList();
        var close = res.GetProperty("indicators").GetProperty("quote")[0].GetProperty("close").EnumerateArray().ToList();
        var r = new List<PontoReal>();
        for (int i = 0; i < ts.Count && i < close.Count; i++)
        {
            if (close[i].ValueKind != JsonValueKind.Number) continue; // feriado ou falha: vem null
            // data no fuso de Brasília (o pregão fecha às 17h/18h)
            var dia = DateOnly.FromDateTime(DateTimeOffset.FromUnixTimeSeconds(ts[i]).ToOffset(TimeSpan.FromHours(-3)).DateTime);
            r.Add(new(dia, Math.Round(close[i].GetDouble(), 2)));
        }
        return r;
    }

    /// <summary>
    /// Resposta do SIDRA: a primeira linha é o cabeçalho; a dimensão de período é a que se chama Mês, Trimestre ou Ano.
    /// Valores sem dado vêm como "..", "..." ou "-" e são ignorados.
    /// </summary>
    public static List<PontoReal> LerSidra(string json)
    {
        using var doc = JsonDocument.Parse(json);
        var linhas = doc.RootElement.EnumerateArray().ToList();
        if (linhas.Count < 2) return new();
        var cab = linhas[0];
        string? chave = null, tipo = null;
        foreach (var p in cab.EnumerateObject())
        {
            var rot = p.Value.GetString() ?? "";
            foreach (var t in new[] { "Mês", "Trimestre Móvel", "Trimestre", "Ano" })
                if (rot == $"{t} (Código)") { chave = p.Name; tipo = t; break; }
            if (chave != null) break;
        }
        if (chave is null) throw new InvalidOperationException("resposta do SIDRA sem dimensão de período");
        var r = new List<PontoReal>();
        foreach (var l in linhas.Skip(1))
        {
            var cod = l.Str(chave);
            if (cod is null || !double.TryParse(l.Str("V"), NumberStyles.Float, CultureInfo.InvariantCulture, out var v)) continue;
            int ano = int.Parse(cod[..4]);
            var data = tipo switch
            {
                "Ano" => new DateOnly(ano, 12, 31),
                "Trimestre" => new DateOnly(ano, int.Parse(cod[4..]) * 3, 1),
                _ => new DateOnly(ano, int.Parse(cod[4..6]), 1),
            };
            r.Add(new(data, v));
        }
        return r;
    }

    public static List<PontoReal> LerIpea(string json, string? filtro)
    {
        using var doc = JsonDocument.Parse(json);
        var r = new List<PontoReal>();
        foreach (var e in doc.RootElement.EnumerateArray())
        {
            if (filtro != null && !string.Equals(e.Str("regiao_id") ?? e.Str("sigla") ?? e.Str("cod"), filtro, StringComparison.OrdinalIgnoreCase)) continue;
            var p = e.Str("periodo");
            var v = e.Str("valor");
            if (p is null || v is null || p.Length < 4) continue;
            if (!double.TryParse(v.Replace(',', '.'), NumberStyles.Float, CultureInfo.InvariantCulture, out var x)) continue;
            // Os dados do Atlas são anuais ("2024-01-15T00:00:00.000Z" = ano de 2024): o valor fica no fim do ano.
            var data = new DateOnly(int.Parse(p[..4], CultureInfo.InvariantCulture), 12, 31);
            r.Add(new(data, x));
        }
        return r;
    }

    /// <summary>Junta com o que já está em disco (a fonte pode revisar valores; o novo vence).</summary>
    public static List<PontoReal> Mesclar(IEnumerable<PontoReal> antigos, IEnumerable<PontoReal> novos)
    {
        var d = antigos.ToDictionary(p => p.Data);
        foreach (var p in novos) d[p.Data] = p;
        return d.Values.OrderBy(p => p.Data).ToList();
    }

    /// <summary>Séries diárias viram semanais (último valor da semana) para o site ficar leve.</summary>
    public static List<PontoReal> Semanal(IEnumerable<PontoReal> pontos)
    {
        var lista = pontos.OrderBy(p => p.Data).ToList();
        if (lista.Count < 3) return lista;
        var mediaDias = (lista[^1].Data.DayNumber - lista[0].Data.DayNumber) / (double)(lista.Count - 1);
        if (mediaDias > 5) return lista; // já é mensal ou anual
        return lista.GroupBy(p => p.Data.DayNumber / 7).Select(g => g.Last()).ToList();
    }
}
