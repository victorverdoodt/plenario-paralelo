using System.Globalization;
using System.Net;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using System.Xml;
using System.Xml.Linq;
using Plenario.Core.Config;

namespace Plenario.Ingest;

/// <summary>Uma fonte de notícias da lista pública data/fontes/noticias.yaml.</summary>
public sealed class FonteNoticias
{
    public string Id { get; set; } = "";
    public string Nome { get; set; } = "";
    public string Url { get; set; } = "";
    /// <summary>agencia: agência pública com redação (EBC, Câmara, Senado); imprensa: veículo profissional; governo: comunicado oficial do Executivo.</summary>
    public string Qualidade { get; set; } = "imprensa";
    public bool Ativa { get; set; } = true;
    public bool Verificada { get; set; }
}

public sealed class ListaFontesNoticias
{
    public List<FonteNoticias> Fontes { get; set; } = new();

    public static ListaFontesNoticias Carregar(string arquivo) =>
        CarregadorCenario.Yaml.Deserialize<ListaFontesNoticias>(File.ReadAllText(arquivo)) ?? new();
}

/// <summary>Uma notícia coletada. Só título, resumo curto e link: o texto completo fica no site de origem.</summary>
public sealed class Noticia
{
    /// <summary>Hash curto do link normalizado. Estável entre coletas.</summary>
    public string Id { get; set; } = "";
    public string Fonte { get; set; } = "";
    public string Qualidade { get; set; } = "";
    public string Titulo { get; set; } = "";
    public string? Resumo { get; set; }
    public string Url { get; set; } = "";
    public DateTimeOffset Publicada { get; set; }
}

public sealed record ResultadoFonte(string Fonte, bool Ok, int Itens, string? Erro);

public static class LeitorFeed
{
    private static readonly XNamespace Atom = "http://www.w3.org/2005/Atom";
    private const int MaxResumo = 600;

    /// <summary>Lê RSS 2.0 ou Atom. Se o XML estiver quebrado (acontece em feeds oficiais), cai para uma leitura tolerante.</summary>
    public static List<Noticia> Ler(string xml, FonteNoticias fonte)
    {
        List<(string titulo, string? link, string? data, string? resumo)> brutos;
        try
        {
            var doc = XDocument.Parse(xml, LoadOptions.None);
            brutos = LerXml(doc);
        }
        catch (XmlException)
        {
            brutos = LerTolerante(xml);
        }

        var lista = new List<Noticia>();
        foreach (var (titulo, link, data, resumo) in brutos)
        {
            var t = Limpar(titulo);
            if (string.IsNullOrWhiteSpace(t) || string.IsNullOrWhiteSpace(link)) continue;
            var url = NormalizarUrl(link.Trim());
            var r = Limpar(resumo);
            lista.Add(new Noticia
            {
                Id = IdDe(url),
                Fonte = fonte.Id,
                Qualidade = fonte.Qualidade,
                Titulo = t,
                Resumo = string.IsNullOrEmpty(r) ? null : (r.Length > MaxResumo ? r[..MaxResumo].TrimEnd() + "…" : r),
                Url = url,
                Publicada = LerData(data) ?? DateTimeOffset.MinValue,
            });
        }
        return lista;
    }

    private static List<(string, string?, string?, string?)> LerXml(XDocument doc)
    {
        var saida = new List<(string, string?, string?, string?)>();
        var raiz = doc.Root!;
        if (raiz.Name == Atom + "feed")
        {
            foreach (var e in raiz.Elements(Atom + "entry"))
            {
                var link = e.Elements(Atom + "link").FirstOrDefault(l => (string?)l.Attribute("rel") is null or "alternate");
                saida.Add(((string?)e.Element(Atom + "title") ?? "",
                    (string?)link?.Attribute("href"),
                    (string?)e.Element(Atom + "published") ?? (string?)e.Element(Atom + "updated"),
                    (string?)e.Element(Atom + "summary") ?? (string?)e.Element(Atom + "content")));
            }
            return saida;
        }
        foreach (var i in raiz.Descendants().Where(x => x.Name.LocalName == "item"))
        {
            string? Filho(string nome) => i.Elements().FirstOrDefault(x => x.Name.LocalName == nome)?.Value;
            saida.Add((Filho("title") ?? "", Filho("link") ?? Filho("guid"), Filho("pubDate") ?? Filho("date"), Filho("description")));
        }
        return saida;
    }

    private static readonly Regex ItemRx = new(@"<item\b[^>]*>(.*?)</item>", RegexOptions.Singleline | RegexOptions.IgnoreCase);

    private static List<(string, string?, string?, string?)> LerTolerante(string xml)
    {
        string? Tag(string bloco, string nome)
        {
            var m = Regex.Match(bloco, $@"<{nome}\b[^>]*>(.*?)</{nome}>", RegexOptions.Singleline | RegexOptions.IgnoreCase);
            if (!m.Success) return null;
            var v = m.Groups[1].Value.Trim();
            if (v.StartsWith("<![CDATA[")) v = v[9..].TrimEnd()[..^3];
            return WebUtility.HtmlDecode(v);
        }
        return ItemRx.Matches(xml)
            .Select(m => m.Groups[1].Value)
            .Select(b => (Tag(b, "title") ?? "", Tag(b, "link") ?? Tag(b, "guid"), Tag(b, "pubDate"), Tag(b, "description")))
            .ToList();
    }

    private static readonly Regex Html = new(@"<[^>]*>", RegexOptions.Singleline);
    private static readonly Regex Espacos = new(@"\s+");

    public static string Limpar(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto)) return "";
        var t = WebUtility.HtmlDecode(Html.Replace(texto, " "));
        t = WebUtility.HtmlDecode(Html.Replace(t, " ")); // HTML escapado dentro de description
        return Espacos.Replace(t, " ").Trim();
    }

    public static DateTimeOffset? LerData(string? texto)
    {
        if (string.IsNullOrWhiteSpace(texto)) return null;
        var t = texto.Trim();
        if (DateTimeOffset.TryParse(t, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var d)) return d;
        // RFC 822 com fuso numérico ("-0300") ou nome ("GMT")
        var semDia = Regex.Replace(t, @"^[A-Za-z]{3},\s*", "");
        string[] formatos = { "d MMM yyyy HH:mm:ss zzz", "d MMM yyyy HH:mm zzz", "d MMM yyyy HH:mm:ss 'GMT'", "d MMM yyyy HH:mm:ss 'UT'" };
        var ajustado = Regex.Replace(semDia, @"([+-]\d{2})(\d{2})$", "$1:$2");
        if (DateTimeOffset.TryParseExact(ajustado, formatos, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out d)) return d;
        return null;
    }

    public static string NormalizarUrl(string url)
    {
        if (!Uri.TryCreate(url, UriKind.Absolute, out var u)) return url;
        // tira parâmetros de rastreamento, que mudam o link sem mudar a notícia
        var query = string.Join("&", (u.Query.TrimStart('?')).Split('&', StringSplitOptions.RemoveEmptyEntries)
            .Where(p => !p.StartsWith("utm_", StringComparison.OrdinalIgnoreCase)));
        var b = new UriBuilder(u) { Query = query, Fragment = "" };
        if (b.Scheme == "http") { b.Scheme = "https"; b.Port = -1; }
        return b.Uri.AbsoluteUri;
    }

    public static string IdDe(string url) =>
        Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(url)))[..12].ToLowerInvariant();
}

public sealed class ColetorNoticias
{
    private readonly HttpClient _http;

    public ColetorNoticias(HttpClient? http = null)
    {
        // o g1 manda gzip mesmo sem o cliente pedir
        _http = http ?? new HttpClient(new HttpClientHandler { AutomaticDecompression = DecompressionMethods.All }) { Timeout = TimeSpan.FromSeconds(30) };
        if (!_http.DefaultRequestHeaders.Contains("User-Agent"))
            _http.DefaultRequestHeaders.Add("User-Agent", "plenario-paralelo/0.1 (pesquisa; +https://github.com/victorverdoodt/plenario-paralelo)");
    }

    /// <summary>Baixa todas as fontes ativas. Uma fonte fora do ar não derruba as outras.</summary>
    public async Task<(List<Noticia> Noticias, List<ResultadoFonte> Relatorio)> Coletar(
        IEnumerable<FonteNoticias> fontes, DateTimeOffset desde, CancellationToken ct = default)
    {
        var todas = new List<Noticia>();
        var relatorio = new List<ResultadoFonte>();
        foreach (var f in fontes.Where(f => f.Ativa))
        {
            try
            {
                var xml = Decodificar(await _http.GetByteArrayAsync(f.Url, ct));
                var itens = LeitorFeed.Ler(xml, f);
                var recentes = itens.Where(n => n.Publicada >= desde || n.Publicada == DateTimeOffset.MinValue).ToList();
                todas.AddRange(recentes);
                relatorio.Add(new ResultadoFonte(f.Id, true, recentes.Count, itens.Count == 0 ? "feed sem itens" : null));
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or XmlException)
            {
                relatorio.Add(new ResultadoFonte(f.Id, false, 0, ex.Message));
            }
        }
        return (Deduplicar(todas), relatorio);
    }

    /// <summary>
    /// Respeita o encoding declarado no XML (a Folha serve ISO-8859-1 sem charset no cabeçalho HTTP).
    /// </summary>
    public static string Decodificar(byte[] bytes)
    {
        if (bytes.Length >= 3 && bytes[0] == 0xEF && bytes[1] == 0xBB && bytes[2] == 0xBF)
            return Encoding.UTF8.GetString(bytes, 3, bytes.Length - 3);
        var inicio = Encoding.ASCII.GetString(bytes, 0, Math.Min(bytes.Length, 200));
        var m = Regex.Match(inicio, @"encoding\s*=\s*[""']([A-Za-z0-9_\-]+)[""']");
        var enc = Encoding.UTF8;
        if (m.Success)
        {
            var nome = m.Groups[1].Value.ToLowerInvariant();
            enc = nome switch
            {
                "iso-8859-1" or "latin1" or "latin-1" => Encoding.Latin1,
                // windows-1252 é um superconjunto de latin1 nos caracteres que importam aqui
                "windows-1252" or "cp1252" => Encoding.Latin1,
                "us-ascii" or "ascii" => Encoding.ASCII,
                _ => Encoding.UTF8,
            };
        }
        return enc.GetString(bytes);
    }

    /// <summary>Remove a mesma notícia vinda de feeds diferentes (mesmo link ou mesmo título).</summary>
    public static List<Noticia> Deduplicar(IEnumerable<Noticia> noticias)
    {
        var vistos = new HashSet<string>();
        var saida = new List<Noticia>();
        foreach (var n in noticias.OrderBy(n => n.Publicada).ThenBy(n => n.Id, StringComparer.Ordinal))
        {
            var chaveTitulo = Classificacao.SemAcento(n.Titulo).ToLowerInvariant();
            if (vistos.Add(n.Id) & vistos.Add("t:" + chaveTitulo)) saida.Add(n);
        }
        return saida;
    }

    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    /// <summary>Junta com o que já existe no arquivo do dia (a coleta pode rodar mais de uma vez).</summary>
    public static List<Noticia> GravarDia(string arquivo, List<Noticia> novas)
    {
        var existentes = File.Exists(arquivo)
            ? JsonSerializer.Deserialize<List<Noticia>>(File.ReadAllText(arquivo), Json) ?? new()
            : new();
        // a coleta nova vem primeiro: se a mesma notícia já estava gravada, vale a versão de agora (corrige erros antigos)
        var tudo = Deduplicar(novas.Concat(existentes));
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(arquivo))!);
        File.WriteAllText(arquivo, JsonSerializer.Serialize(tudo, Json) + "\n");
        return tudo;
    }
}
