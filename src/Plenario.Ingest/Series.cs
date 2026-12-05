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
    /// sinesp-vde (MJSP), inpe-queimadas (focos de queimada do satélite de referência), siconfi-dca (despesa por função
    /// dos estados, Tesouro Nacional) ou publicacao (números de um relatório oficial sem API, copiados no series.yaml com a página de cada um).</summary>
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
        "inpe-queimadas" => "https://data.inpe.br/queimadas/estatisticas/?tipo=paises&item=brasil",
        "siconfi-dca" => "https://siconfi.tesouro.gov.br/siconfi/pages/public/consulta_finbra/finbra_list.jsf",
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
            case "inpe-queimadas":
                return await BaixarQueimadas(desde, ate, ultimoConhecido, ct);
            case "siconfi-dca":
                return await BaixarSiconfi(s, desde, ate, ultimoConhecido, ct);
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

    // ---------------- Focos de queimada (INPE, Programa Queimadas) ----------------

    private const string Queimadas = "https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/";

    private static HttpClient ClienteGrande()
    {
        var c = new HttpClient(new HttpClientHandler { AutomaticDecompression = System.Net.DecompressionMethods.All }) { Timeout = TimeSpan.FromMinutes(15) };
        c.DefaultRequestHeaders.Add("User-Agent", "plenario-paralelo/0.1 (pesquisa)");
        return c;
    }

    /// <summary>
    /// Focos por mês no Brasil, só do satélite de referência (AQUA), o único comparável ano a ano. Anos fechados vêm do
    /// arquivo anual "Brasil_sat_ref" (~10 MB, só a referência); o ano corrente, dos arquivos mensais com todos os
    /// satélites (até ~140 MB), filtrando a referência. O mês em curso fica de fora: a contagem parcial pareceria queda.
    /// </summary>
    private async Task<List<PontoReal>> BaixarQueimadas(DateOnly desde, DateOnly ate, DateOnly? ultimo, CancellationToken ct)
    {
        using var grande = ClienteGrande();
        var r = new List<PontoReal>();
        int de = Math.Max(desde.Year, 2003);
        if (ultimo is { } u && u.Year > de) de = u.Year; // anos anteriores já estão fechados no disco
        for (int ano = de; ano <= ate.Year; ano++)
        {
            using (var resp = await grande.GetAsync($"{Queimadas}anual/Brasil_sat_ref/focos_br_ref_{ano}.zip", ct))
            {
                if (resp.IsSuccessStatusCode)
                {
                    using var mem = new MemoryStream(await resp.Content.ReadAsByteArrayAsync(ct), writable: false);
                    r.AddRange(LerFocosZip(mem, satelite: null));
                    continue;
                }
                if (resp.StatusCode != System.Net.HttpStatusCode.NotFound) resp.EnsureSuccessStatusCode();
            }
            // os arquivos mensais fechados não mudam: só baixa os meses que ainda não estão no disco (até ~140 MB cada)
            int mesIni = ultimo is { } u2 && u2.Year == ano ? u2.Month + 1 : 1;
            for (int mes = mesIni; mes <= 12; mes++)
            {
                if (new DateOnly(ano, mes, 1).AddMonths(1) > ate) break;
                var nome = $"{Queimadas}mensal/Brasil/focos_mensal_br_{ano}{mes:00}";
                using var resp = await grande.GetAsync(nome + ".csv", HttpCompletionOption.ResponseHeadersRead, ct);
                if (resp.IsSuccessStatusCode)
                {
                    await using var csv = await resp.Content.ReadAsStreamAsync(ct);
                    r.AddRange(LerFocosCsv(csv, SateliteReferencia));
                    continue;
                }
                // meses mais antigos ficam compactados
                using var respZip = await grande.GetAsync(nome + ".zip", ct);
                if (respZip.StatusCode == System.Net.HttpStatusCode.NotFound) continue;
                respZip.EnsureSuccessStatusCode();
                using var mem = new MemoryStream(await respZip.Content.ReadAsByteArrayAsync(ct), writable: false);
                r.AddRange(LerFocosZip(mem, SateliteReferencia));
            }
        }
        return r.GroupBy(p => p.Data).Select(g => new PontoReal(g.Key, g.Sum(p => p.Valor))).OrderBy(p => p.Data).ToList();
    }

    /// <summary>Nome do satélite de referência no campo satelite dos arquivos do INPE ("AQUA_M-T").</summary>
    public const string SateliteReferencia = "AQUA";

    public static List<PontoReal> LerFocosZip(Stream zip, string? satelite)
    {
        using var z = new System.IO.Compression.ZipArchive(zip, System.IO.Compression.ZipArchiveMode.Read);
        var r = new List<PontoReal>();
        foreach (var e in z.Entries.Where(e => e.FullName.EndsWith(".csv", StringComparison.OrdinalIgnoreCase)))
        {
            using var s = e.Open();
            r.AddRange(LerFocosCsv(s, satelite));
        }
        return r;
    }

    /// <summary>
    /// Conta os focos por mês num CSV do INPE (colunas id, lat, lon, data_hora_gmt, satelite, ...). Lê linha a linha,
    /// sem carregar o arquivo. Com <paramref name="satelite"/>, só conta as linhas cujo satélite começa com ele.
    /// </summary>
    public static List<PontoReal> LerFocosCsv(Stream csv, string? satelite)
    {
        using var rd = new StreamReader(csv, System.Text.Encoding.UTF8);
        var cab = rd.ReadLine();
        if (cab is null) return new();
        var colunas = cab.Split(',').Select(c => Normalizar(c.Trim('"'))).ToList();
        int iData = colunas.FindIndex(c => c is "data_hora_gmt" or "datahora" or "data_hora" or "data_pas");
        if (iData < 0) iData = colunas.FindIndex(c => c.StartsWith("data", StringComparison.Ordinal));
        if (iData < 0) throw new InvalidOperationException("CSV de focos sem coluna de data: " + cab);
        int iSat = colunas.FindIndex(c => c is "satelite" or "satellite");
        if (satelite != null && iSat < 0) throw new InvalidOperationException("CSV de focos sem coluna satelite: " + cab);
        var soma = new SortedDictionary<DateOnly, double>();
        string? linha;
        while ((linha = rd.ReadLine()) != null)
        {
            if (linha.Length == 0) continue;
            // os campos usados vêm antes do nome do município, o único que pode ter vírgula entre aspas
            var campos = linha.Split(',', Math.Max(iData, iSat) + 2);
            if (campos.Length <= Math.Max(iData, iSat)) continue;
            if (satelite != null && !campos[iSat].Trim('"').StartsWith(satelite, StringComparison.OrdinalIgnoreCase)) continue;
            var d = campos[iData].Trim('"');
            // 2026-12-04 00:00:00 ou 2026/12/04 00:00:00
            if (d.Length < 7 || !int.TryParse(d.AsSpan(0, 4), out var ano) || !int.TryParse(d.AsSpan(5, 2), out var mes) || mes is < 1 or > 12) continue;
            var k = new DateOnly(ano, mes, 1);
            soma[k] = soma.GetValueOrDefault(k) + 1;
        }
        return soma.Select(kv => new PontoReal(kv.Key, kv.Value)).ToList();
    }

    // ---------------- Despesa por função dos estados (Tesouro Nacional, Siconfi, DCA Anexo I-E) ----------------

    /// <summary>Códigos IBGE das 27 UFs (o ente estadual no Siconfi).</summary>
    public static readonly int[] CodigosUf = { 11, 12, 13, 14, 15, 16, 17, 21, 22, 23, 24, 25, 26, 27, 28, 29, 31, 32, 33, 35, 41, 42, 43, 50, 51, 52, 53 };

    /// <summary>
    /// Despesa liquidada numa função de governo (codigo = conta, ex. "10 - Saúde"), em R$ por habitante: soma dos 27
    /// estados dividida pela população que o próprio Siconfi informa, ou um estado só (filtro = código IBGE da UF).
    /// A DCA de um ano sai até abril do ano seguinte; um ano em que falte algum estado fica de fora, para não sair baixo.
    /// </summary>
    private async Task<List<PontoReal>> BaixarSiconfi(SerieConfig s, DateOnly desde, DateOnly ate, DateOnly? ultimo, CancellationToken ct)
    {
        var entes = s.Filtro is null ? CodigosUf : new[] { int.Parse(s.Filtro, CultureInfo.InvariantCulture) };
        int de = desde.Year;
        if (ultimo is { } u && u.Year - 1 > de) de = u.Year - 1; // a DCA pode ser retificada no ano seguinte
        var r = new List<PontoReal>();
        for (int ano = de; ano < ate.Year; ano++)
        {
            double valor = 0, pop = 0;
            int achados = 0;
            foreach (var ente in entes)
            {
                double? v = null, p = null;
                for (int offset = 0; ; )
                {
                    var url = $"https://apidatalake.tesouro.gov.br/ords/siconfi/tt/dca?an_exercicio={ano}&no_anexo=DCA-Anexo%20I-E&id_ente={ente}&offset={offset}";
                    var pag = LerSiconfiDca(await _http.GetStringAsync(url, ct), s.Codigo);
                    v ??= pag.Valor; p ??= pag.Populacao;
                    if (!pag.Mais || pag.Itens == 0 || v is not null) break;
                    offset += pag.Itens;
                }
                if (v is null || p is null or <= 0) continue;
                valor += v.Value; pop += p.Value; achados++;
            }
            if (achados < entes.Length || pop <= 0) continue;
            r.Add(new(new DateOnly(ano, 12, 31), Math.Round(valor / pop, 2)));
        }
        return r;
    }

    public sealed record PaginaSiconfi(double? Valor, double? Populacao, int Itens, bool Mais);

    /// <summary>
    /// Uma página da API do Siconfi (ORDS: items, hasMore). Acha a linha da função pedida na coluna "Despesas
    /// Liquidadas"; havendo mais de uma (intraorçamentárias separadas), usa a "exceto intraorçamentárias".
    /// </summary>
    public static PaginaSiconfi LerSiconfiDca(string json, string conta)
    {
        using var doc = JsonDocument.Parse(json);
        var raiz = doc.RootElement;
        var itens = raiz.TryGetProperty("items", out var it) ? it.EnumerateArray().ToList() : new();
        bool mais = raiz.TryGetProperty("hasMore", out var hm) && hm.ValueKind == JsonValueKind.True;
        string alvo = Normalizar(conta);
        static double? Num(JsonElement e, string nome) => e.TryGetProperty(nome, out var v) ? v.ValueKind switch
        {
            JsonValueKind.Number => v.GetDouble(),
            JsonValueKind.String when double.TryParse(v.GetString(), NumberStyles.Float, CultureInfo.InvariantCulture, out var x) => x,
            _ => null,
        } : null;
        var linhas = itens.Where(e => Normalizar(e.Str("conta") ?? "") == alvo && Normalizar(e.Str("coluna") ?? "") == "despesas liquidadas").ToList();
        var escolhida = linhas.FirstOrDefault(e => Normalizar(e.Str("rotulo") ?? "").Contains("exceto intra"));
        if (escolhida.ValueKind == JsonValueKind.Undefined && linhas.Count > 0) escolhida = linhas[0];
        double? pop = itens.Select(e => Num(e, "populacao")).FirstOrDefault(x => x is > 0);
        return new(escolhida.ValueKind == JsonValueKind.Undefined ? null : Num(escolhida, "valor"), pop, itens.Count, mais);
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
