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
    /// <summary>bcb-sgs (Banco Central), sidra (IBGE), yahoo (cotações de bolsa e commodities), ipea-atlas (Atlas da Violência),
    /// sinesp-vde (MJSP) ou publicacao (números de um relatório oficial sem API, copiados no series.yaml com a página de cada um).</summary>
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

    /// <summary>Página da série escrita à mão no series.yaml, quando a regra abaixo não acha a certa.</summary>
    public string? Pagina { get; set; }

    /// <summary>Só para fonte publicacao: data (AAAA-MM-DD, fim do período) → valor publicado.</summary>
    public Dictionary<string, double>? Valores { get; set; }

    /// <summary>Usa esta série para calibrar um indicador que ela não mede na mesma unidade (ex. homicídios por mês →
    /// índice de segurança), com uma conversão escrita no series.yaml. Diferente de <see cref="Indicador"/>, não
    /// aparece no site como "real × simulado".</summary>
    public AlvoCalibracao? Calibra { get; set; }

    /// <summary>
    /// Página onde qualquer pessoa confere o número na fonte. No Banco Central, a página do conjunto no Portal de Dados
    /// Abertos quando ela existe (campo pagina no series.yaml); sem ela, os últimos 24 valores direto da API oficial
    /// (o link antigo do SGS abre em branco sem uma sessão, e a busca do portal não acha pelo código).
    /// </summary>
    public string UrlPublica => Pagina ?? Fonte switch
    {
        "bcb-sgs" => $"https://api.bcb.gov.br/dados/serie/bcdata.sgs.{Codigo}/dados/ultimos/24?formato=json",
        "sinesp-vde" => "https://www.gov.br/mj/pt-br/assuntos/sua-seguranca/seguranca-publica/estatistica/dados-nacionais-1/base-de-dados-e-notas-metodologicas-dos-gestores-estaduais-sinesp-vde-2015-a-2025",
        "yahoo" => $"https://finance.yahoo.com/quote/{Uri.EscapeDataString(Codigo)}/history",
        "ipea-atlas" => "https://www.ipea.gov.br/atlasviolencia/dados-series",
        "sidra" => "https://sidra.ibge.gov.br/tabela/" + Codigo.Split('/', StringSplitOptions.RemoveEmptyEntries).ElementAtOrDefault(1),
        _ => "",
    };
}

/// <summary>
/// Conversão de uma série real para a unidade de um indicador, só para a calibração:
/// soma dos últimos <see cref="JanelaMeses"/> meses (tira a sazonalidade), dividida pela população e multiplicada por
/// <see cref="Por"/> (taxa anual por 100 mil), e então <c>indicador = Base + Fator × taxa</c>.
/// </summary>
public sealed class AlvoCalibracao
{
    public string Indicador { get; set; } = "";
    public int JanelaMeses { get; set; } = 1;
    public double Populacao { get; set; } = 1;
    public double Por { get; set; } = 1;
    public double Base { get; set; }
    public double Fator { get; set; } = 1;

    public List<PontoReal> Aplicar(IReadOnlyList<PontoReal> pontos)
    {
        var ordenados = pontos.OrderBy(p => p.Data).ToList();
        var r = new List<PontoReal>();
        for (int i = JanelaMeses - 1; i < ordenados.Count; i++)
        {
            // só soma janelas de meses seguidos: um buraco na série não vira uma taxa menor
            var ini = ordenados[i - JanelaMeses + 1].Data;
            if ((ordenados[i].Data.Year - ini.Year) * 12 + ordenados[i].Data.Month - ini.Month != JanelaMeses - 1) continue;
            double soma = 0;
            for (int k = i - JanelaMeses + 1; k <= i; k++) soma += ordenados[k].Valor;
            r.Add(new PontoReal(ordenados[i].Data, Math.Round(Base + Fator * soma / Populacao * Por, 4)));
        }
        return r;
    }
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

    /// <param name="ultimoConhecido">Último ponto já gravado: fontes pesadas (Sinesp) só baixam do ano dele em diante.</param>
    public async Task<List<PontoReal>> Baixar(SerieConfig s, DateOnly ate, CancellationToken ct = default, DateOnly? ultimoConhecido = null)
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
            case "sinesp-vde":
            {
                // Planilha anual do Sinesp (MJSP) com vítimas por município e mês, ~20 MB por ano.
                // codigo = nome do evento (ex. "Homicídio doloso"); filtro = sigla da UF (vazio = Brasil).
                int de = Math.Max(desde.Year, 2015);
                if (ultimoConhecido is { } u && u.Year > de) de = u.Year - (u.Month <= 2 ? 1 : 0);
                using var grande = new HttpClient(new HttpClientHandler { AutomaticDecompression = System.Net.DecompressionMethods.All })
                    { Timeout = TimeSpan.FromMinutes(10) };
                grande.DefaultRequestHeaders.Add("User-Agent", "plenario-paralelo/0.1 (pesquisa)");
                var r = new List<PontoReal>();
                for (int ano = de; ano <= ate.Year; ano++)
                {
                    var url = $"https://www.gov.br/mj/pt-br/assuntos/sua-seguranca/seguranca-publica/estatistica/download/dnsp-base-de-dados/bancovde-{ano}.xlsx/@@download/file";
                    // Várias séries saem da mesma planilha: baixa cada ano uma vez por execução.
                    if (!PlanilhasSinesp.TryGetValue(ano, out var bytes))
                    {
                        using var resp = await grande.GetAsync(url, ct);
                        if (resp.StatusCode == System.Net.HttpStatusCode.NotFound && ano == ate.Year) break; // planilha do ano ainda não saiu
                        resp.EnsureSuccessStatusCode();
                        bytes = await resp.Content.ReadAsByteArrayAsync(ct);
                        PlanilhasSinesp[ano] = bytes;
                    }
                    using var mem = new MemoryStream(bytes, writable: false);
                    r.AddRange(LerSinesp(mem, s.Codigo, s.Filtro));
                }
                return r;
            }
            case "publicacao":
                // Relatórios oficiais sem API (Tesouro, FGV IBRE, Mapa de Empresas): os números ficam no series.yaml,
                // cada série com a página da publicação. Atualizar quando sair um relatório novo.
                return (s.Valores ?? new())
                    .Select(kv => new PontoReal(DateOnly.Parse(kv.Key, CultureInfo.InvariantCulture), kv.Value))
                    .Where(p => p.Data >= desde && p.Data <= ate)
                    .OrderBy(p => p.Data).ToList();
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

    private static readonly Dictionary<int, byte[]> PlanilhasSinesp = new();

    /// <summary>
    /// Soma as vítimas de um evento por mês na planilha do Sinesp (colunas uf, evento, data_referencia, total_vitima).
    /// Lê o xlsx direto (zip + XML), sem biblioteca, linha a linha.
    /// </summary>
    public static List<PontoReal> LerSinesp(Stream xlsx, string evento, string? uf)
    {
        using var zip = new System.IO.Compression.ZipArchive(xlsx, System.IO.Compression.ZipArchiveMode.Read);
        var textos = new List<string>();
        if (zip.GetEntry("xl/sharedStrings.xml") is { } ss)
        {
            using var rd = System.Xml.XmlReader.Create(ss.Open());
            var atual = new System.Text.StringBuilder();
            bool dentro = false;
            // ReadElementContentAsString já avança para o nó seguinte: nesse caso não chama Read de novo.
            rd.Read();
            while (!rd.EOF)
            {
                if (dentro && rd.NodeType == System.Xml.XmlNodeType.Element && rd.LocalName == "t") { atual.Append(rd.ReadElementContentAsString()); continue; }
                if (rd.NodeType == System.Xml.XmlNodeType.Element && rd.LocalName == "si") { atual.Clear(); dentro = true; if (rd.IsEmptyElement) { textos.Add(""); dentro = false; } }
                else if (rd.NodeType == System.Xml.XmlNodeType.EndElement && rd.LocalName == "si") { textos.Add(atual.ToString()); dentro = false; }
                rd.Read();
            }
        }
        var folha = zip.GetEntry("xl/worksheets/sheet1.xml") ?? zip.Entries.First(e => e.FullName.StartsWith("xl/worksheets/sheet", StringComparison.Ordinal));
        string alvo = Normalizar(evento);
        var cab = new Dictionary<string, string>(); // nome → coluna (A, B...)
        var soma = new SortedDictionary<DateOnly, double>();
        using (var rd = System.Xml.XmlReader.Create(folha.Open()))
        {
            var linha = new Dictionary<string, string>();
            bool primeira = true;
            string? Campo(string nome) => cab.TryGetValue(nome, out var c) && linha.TryGetValue(c, out var v) ? v : null;
            void Somar()
            {
                if (Normalizar(Campo("evento") ?? "") != alvo) return;
                if (uf != null && !string.Equals(Campo("uf"), uf, StringComparison.OrdinalIgnoreCase)) return;
                // Eventos com vítima (homicídio, latrocínio, estupro) vêm em total_vitima; os sem vítima (roubo de
                // veículo, apreensões, desaparecidos) só têm o número de ocorrências, em "total".
                bool temVitima = double.TryParse(Campo("total_vitima"), NumberStyles.Float, CultureInfo.InvariantCulture, out var n) && n > 0;
                if (!temVitima && !double.TryParse(Campo("total"), NumberStyles.Float, CultureInfo.InvariantCulture, out n)) return;
                if (DataSinesp(Campo("data_referencia")) is not { } d) return;
                var mes = new DateOnly(d.Year, d.Month, 1);
                soma[mes] = soma.GetValueOrDefault(mes) + n;
            }
            string? col = null, tipo = null;
            rd.Read();
            while (!rd.EOF)
            {
                if (rd.NodeType == System.Xml.XmlNodeType.Element && (rd.LocalName == "v" || (rd.LocalName == "t" && tipo == "inlineStr")) && col != null)
                {
                    var v = rd.ReadElementContentAsString();
                    linha[col] = tipo == "s" && int.TryParse(v, out var k) && k < textos.Count ? textos[k] : v;
                    continue;
                }
                if (rd.NodeType == System.Xml.XmlNodeType.Element && rd.LocalName == "row") linha.Clear();
                else if (rd.NodeType == System.Xml.XmlNodeType.Element && rd.LocalName == "c")
                {
                    col = new string((rd.GetAttribute("r") ?? "").TakeWhile(char.IsLetter).ToArray());
                    tipo = rd.GetAttribute("t");
                }
                else if (rd.NodeType == System.Xml.XmlNodeType.EndElement && rd.LocalName == "row")
                {
                    if (primeira) { foreach (var (c, n) in linha) cab[Normalizar(n)] = c; primeira = false; }
                    else Somar();
                }
                rd.Read();
            }
        }
        return soma.Select(kv => new PontoReal(kv.Key, kv.Value)).ToList();
    }

    private static DateOnly? DataSinesp(string? v)
    {
        if (string.IsNullOrWhiteSpace(v)) return null;
        if (double.TryParse(v, NumberStyles.Float, CultureInfo.InvariantCulture, out var serial) && serial > 20000 && serial < 80000)
            return DateOnly.FromDateTime(DateTime.FromOADate(serial));
        foreach (var f in new[] { "yyyy-MM-dd", "dd/MM/yyyy", "yyyy-MM-dd HH:mm:ss", "yyyy-MM-ddTHH:mm:ss" })
            if (DateTime.TryParseExact(v, f, CultureInfo.InvariantCulture, DateTimeStyles.None, out var dt)) return DateOnly.FromDateTime(dt);
        return null;
    }

    private static string Normalizar(string s)
    {
        var d = s.Trim().ToLowerInvariant().Normalize(System.Text.NormalizationForm.FormD);
        return new string(d.Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark).ToArray());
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
