using System.Globalization;
using System.Text.Json;
using Plenario.Core.Modelo;

namespace Plenario.Ingest;

/// <summary>
/// Quem está em exercício na Câmara e no Senado e quanto cada um gastou da cota parlamentar no mês.
/// Serve para quem segue um parlamentar no site: ausência nas votações (a Câmara só lista quem votou, então é
/// preciso saber quem estava em exercício) e gastos da cota (CEAP na Câmara, CEAPS no Senado).
/// </summary>
public sealed class IngestorParlamentares
{
    /// <summary>API administrativa do Senado (despesas da CEAPS por ano, em JSON).</summary>
    public const string BaseAdmSenado = "https://adm.senado.gov.br/adm-dadosabertos/api/v1";
    private readonly ClienteHttp _http;

    public IngestorParlamentares(ClienteHttp http) => _http = http;

    /// <summary>Quantos deputados consultar ao mesmo tempo nas despesas (um pedido por deputado e mês).</summary>
    public int Paralelo { get; init; } = 3;

    /// <summary>Deputados em exercício (GET /deputados, que por padrão traz só os da legislatura atual em exercício).</summary>
    public async Task<List<Parlamentar>> Deputados(CancellationToken ct = default)
    {
        var r = new List<Parlamentar>();
        string? url = $"{IngestorCamara.Base}/deputados?itens=100&ordem=ASC&ordenarPor=nome";
        while (url != null)
        {
            using var doc = await _http.GetJson(url, ct);
            foreach (var d in doc.RootElement.Arr("dados"))
                if (MapearDeputado(d) is { } p) r.Add(p);
            url = doc.RootElement.Arr("links").FirstOrDefault(l => l.Str("rel") == "next").Str("href");
        }
        return r;
    }

    public static Parlamentar? MapearDeputado(JsonElement d)
    {
        var id = d.Str("id");
        if (id is null) return null;
        return new Parlamentar
        {
            Id = "camara:" + id, Casa = "camara", Nome = d.Str("nome") ?? "", Partido = d.Str("siglaPartido"), Uf = d.Str("siglaUf"),
            Foto = d.Str("urlFoto"), Url = $"https://www.camara.leg.br/deputados/{id}",
        };
    }

    /// <summary>Senadores em exercício (GET /senador/lista/atual).</summary>
    public async Task<List<Parlamentar>> Senadores(CancellationToken ct = default)
    {
        using var doc = await _http.GetJson($"{IngestorSenado.Base}/senador/lista/atual", ct);
        return MapearSenadores(doc.RootElement);
    }

    public static List<Parlamentar> MapearSenadores(JsonElement raiz)
    {
        var r = new List<Parlamentar>();
        if (!raiz.TryGetProperty("ListaParlamentarEmExercicio", out var lista)
            || !lista.TryGetProperty("Parlamentares", out var ps)
            || !ps.TryGetProperty("Parlamentar", out var p)) return r;
        // A API do Senado vem de XML: com um item só, a lista vira objeto.
        var itens = p.ValueKind == JsonValueKind.Array ? p.EnumerateArray().ToList() : new List<JsonElement> { p };
        foreach (var item in itens)
        {
            var ident = item.TryGetProperty("IdentificacaoParlamentar", out var i) ? i : item;
            var cod = ident.Str("CodigoParlamentar");
            if (cod is null) continue;
            r.Add(new Parlamentar
            {
                Id = "senado:" + cod, Casa = "senado", Nome = ident.Str("NomeParlamentar") ?? "",
                Partido = ident.Str("SiglaPartidoParlamentar"), Uf = ident.Str("UfParlamentar"),
                Foto = ident.Str("UrlFotoParlamentar"),
                Url = ident.Str("UrlPaginaParlamentar") ?? $"https://www25.senado.leg.br/web/senadores/senador/-/perfil/{cod}",
            });
        }
        return r;
    }

    /// <summary>Gastos da CEAP de cada deputado nos meses pedidos (GET /deputados/{id}/despesas?ano&amp;mes).</summary>
    public async Task<List<GastoMensal>> GastosCamara(IReadOnlyList<Parlamentar> deputados, IReadOnlyList<DateOnly> meses, CancellationToken ct = default)
    {
        using var vagas = new SemaphoreSlim(Math.Max(1, Paralelo));
        int falhas = 0;
        var tarefas = deputados.SelectMany(d => meses.Select(m => (d, m))).Select(async x =>
        {
            await vagas.WaitAsync(ct);
            try
            {
                var num = x.d.Id.Split(':')[1];
                var itens = new List<JsonElement>();
                var docs = new List<JsonDocument>();
                string? url = $"{IngestorCamara.Base}/deputados/{num}/despesas?ano={x.m.Year}&mes={x.m.Month}&itens=100";
                try
                {
                    while (url != null)
                    {
                        var doc = await _http.GetJson(url, ct);
                        docs.Add(doc);
                        itens.AddRange(doc.RootElement.Arr("dados"));
                        url = doc.RootElement.Arr("links").FirstOrDefault(l => l.Str("rel") == "next").Str("href");
                    }
                    return Resumir(x.d, x.m, itens.Select(DespesaCamara));
                }
                finally { foreach (var d in docs) d.Dispose(); }
            }
            catch (HttpRequestException ex)
            {
                // um deputado que falhou fica com o que já estava gravado; tenta de novo na próxima rodada
                Interlocked.Increment(ref falhas);
                Console.Error.WriteLine($"aviso: despesas de {x.d.Id} em {x.m:yyyy-MM} não baixaram ({ex.Message})");
                return null;
            }
            finally { vagas.Release(); }
        }).ToList();
        var r = (await Task.WhenAll(tarefas)).Where(g => g is not null).Select(g => g!).ToList();
        if (falhas > 0) Console.WriteLine($"  {falhas} consultas de despesas da Câmara ficam para a próxima rodada");
        if (falhas > 0 && falhas > r.Count) throw new HttpRequestException($"a API da Câmara recusou {falhas} de {falhas + r.Count} consultas de despesas");
        return r;
    }

    public static Despesa DespesaCamara(JsonElement e) => new()
    {
        Data = Dia(e.Str("dataDocumento")),
        Tipo = Limpar(e.Str("tipoDespesa")) ?? "Outros",
        Fornecedor = Limpar(e.Str("nomeFornecedor")),
        Valor = ValorCamara(e),
        Url = string.IsNullOrWhiteSpace(e.Str("urlDocumento")) ? null : e.Str("urlDocumento"),
    };

    /// <summary>
    /// O que a Câmara reembolsou: o valor líquido (documento menos glosa). A API já devolveu o líquido com o sinal
    /// trocado em documentos comuns (nota de R$ 200 com valorLiquido -200), o que somava gasto como se fosse
    /// devolução; nesse caso vale documento menos glosa. Negativo de verdade só quando o próprio documento é negativo
    /// (compensação de bilhete aéreo): fora de passagem aérea, um valor negativo é tomado pelo módulo.
    /// </summary>
    public static decimal ValorCamara(JsonElement e)
    {
        var doc = Dec(e, "valorDocumento");
        var liq = Dec(e, "valorLiquido");
        var glosa = Dec(e, "valorGlosa") ?? 0;
        if (liq is null) return (doc ?? 0) - glosa;
        if (liq < 0 && doc > 0) return Math.Max(0, doc.Value - Math.Abs(glosa));
        var passagem = (e.Str("tipoDespesa") ?? "").Contains("PASSAGE", StringComparison.OrdinalIgnoreCase);
        return liq < 0 && !passagem ? Math.Abs(liq.Value) : liq.Value;
    }

    /// <summary>Gastos da CEAPS de todos os senadores no ano (um arquivo por ano), filtrados pelos meses pedidos.</summary>
    public async Task<List<GastoMensal>> GastosSenado(IReadOnlyList<Parlamentar> senadores, IReadOnlyList<DateOnly> meses, CancellationToken ct = default)
    {
        var r = new List<GastoMensal>();
        foreach (var ano in meses.Select(m => m.Year).Distinct())
        {
            using var doc = await _http.GetJson($"{BaseAdmSenado}/senadores/despesas_ceaps/{ano}", ct);
            r.AddRange(ResumirSenado(doc.RootElement, senadores, meses.Where(m => m.Year == ano).ToList()));
        }
        return r;
    }

    public static List<GastoMensal> ResumirSenado(JsonElement raiz, IReadOnlyList<Parlamentar> senadores, IReadOnlyList<DateOnly> meses)
    {
        var porId = senadores.ToDictionary(s => s.Id);
        var porNome = senadores.GroupBy(s => Chave(s.Nome)).Where(g => g.Count() == 1).ToDictionary(g => g.Key, g => g.First());
        var itens = raiz.ValueKind == JsonValueKind.Array ? raiz.EnumerateArray() : raiz.Arr("dados");
        var grupos = new Dictionary<(string, DateOnly), (Parlamentar p, List<Despesa> d)>();
        foreach (var e in itens)
        {
            int? ano = e.Int("ano"), mes = e.Int("mes");
            var data = Dia(e.Str("data") ?? e.Str("dataDocumento"));
            if (ano is null || mes is null) { if (data is null) continue; ano = data.Value.Year; mes = data.Value.Month; }
            var m = new DateOnly(ano.Value, mes.Value, 1);
            if (!meses.Contains(m)) continue;
            // o código do senador liga ao voto nominal; sem ele, o nome (só se for único)
            var cod = e.Str("codSenador") ?? e.Str("codigoSenador") ?? e.Str("codigoParlamentar");
            Parlamentar? p = cod != null ? porId.GetValueOrDefault("senado:" + cod) : null;
            p ??= porNome.GetValueOrDefault(Chave(e.Str("nomeSenador") ?? e.Str("senador") ?? ""));
            if (p is null) continue;
            var k = (p.Id, m);
            if (!grupos.TryGetValue(k, out var g)) grupos[k] = g = (p, new List<Despesa>());
            g.d.Add(new Despesa
            {
                Data = data,
                Tipo = Limpar(e.Str("tipoDespesa")) ?? "Outros",
                Fornecedor = Limpar(e.Str("fornecedor") ?? e.Str("nomeFornecedor")),
                Valor = Dec(e, "valorReembolsado") ?? Dec(e, "valor") ?? 0,
            });
        }
        return grupos.Select(kv => Resumir(kv.Value.p, kv.Key.Item2, kv.Value.d)).ToList();
    }

    /// <summary>Quantas despesas individuais guardar por mês (as maiores).</summary>
    public const int MaioresPorMes = 5;

    public static GastoMensal Resumir(Parlamentar p, DateOnly mes, IEnumerable<Despesa> despesas)
    {
        var lista = despesas.ToList();
        return new GastoMensal
        {
            Parlamentar = p.Id, Nome = p.Nome, Mes = mes.ToString("yyyy-MM"),
            Total = lista.Sum(d => d.Valor), Documentos = lista.Count,
            PorTipo = lista.GroupBy(d => d.Tipo).OrderByDescending(g => g.Sum(d => d.Valor)).ThenBy(g => g.Key, StringComparer.Ordinal)
                .ToDictionary(g => g.Key, g => g.Sum(d => d.Valor)),
            Maiores = lista.Where(d => d.Valor > 0).OrderByDescending(d => d.Valor).ThenBy(d => d.Data).ThenBy(d => d.Fornecedor, StringComparer.Ordinal).Take(MaioresPorMes).ToList(),
            Ultima = lista.Max(d => d.Data),
        };
    }

    static string Chave(string nome) => new string(nome.Normalize(System.Text.NormalizationForm.FormD)
        .Where(c => CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark).ToArray()).Trim().ToUpperInvariant();

    static string? Limpar(string? s) => string.IsNullOrWhiteSpace(s) ? null : string.Join(' ', s.Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries));

    static DateOnly? Dia(string? s) =>
        s != null && s.Length >= 10 && DateOnly.TryParseExact(s[..10], "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var d) ? d
        : s != null && s.Length >= 10 && DateOnly.TryParseExact(s[..10], "dd/MM/yyyy", CultureInfo.InvariantCulture, DateTimeStyles.None, out var b) ? b
        : null;

    /// <summary>Valor em número JSON ou em texto ("1234.56" ou "1.234,56").</summary>
    public static decimal? Dec(JsonElement e, string nome)
    {
        if (e.ValueKind != JsonValueKind.Object || !e.TryGetProperty(nome, out var v)) return null;
        if (v.ValueKind == JsonValueKind.Number) return v.GetDecimal();
        if (v.ValueKind != JsonValueKind.String) return null;
        var t = v.GetString()!.Trim();
        if (t.Contains(',')) t = t.Replace(".", "").Replace(',', '.');
        return decimal.TryParse(t, NumberStyles.Number, CultureInfo.InvariantCulture, out var d) ? d : null;
    }
}
