using System.Globalization;
using System.Net;
using System.Text.RegularExpressions;
using Plenario.Core.Modelo;

namespace Plenario.Ingest;

/// <summary>
/// Atos do Executivo. Medidas provisórias vêm da API da Câmara (proposições do tipo MPV).
/// Decretos vêm do índice anual do Planalto (planalto.gov.br/ccivil_03/.../decreto/_decretosAAAA.htm),
/// porque o DOU completo (INLABS) exige cadastro; a troca para o INLABS é o próximo passo.
/// </summary>
public sealed partial class IngestorExecutivo
{
    private readonly ClienteHttp _http;
    private readonly HttpClient _html;

    public IngestorExecutivo(ClienteHttp http, HttpClient? html = null)
    {
        _http = http;
        _html = html ?? new HttpClient { Timeout = TimeSpan.FromSeconds(60) };
    }

    public async Task<List<AtoExecutivo>> MedidasProvisorias(int ano, CancellationToken ct = default)
    {
        var r = new List<AtoExecutivo>();
        string? url = $"{IngestorCamara.Base}/proposicoes?siglaTipo=MPV&ano={ano}&itens=100&ordem=ASC&ordenarPor=id";
        while (url != null)
        {
            using var doc = await _http.GetJson(url, ct);
            foreach (var p in doc.RootElement.Arr("dados"))
            {
                var numero = p.Str("numero");
                if (numero is null) continue;
                var id = p.Str("id");
                // A lista não traz a data; o detalhe traz dataApresentacao (dia em que a MP chega ao Congresso).
                using var det = await _http.GetJson($"{IngestorCamara.Base}/proposicoes/{id}", ct);
                var dados = det.RootElement.GetProperty("dados");
                var data = dados.Str("dataApresentacao");
                if (data is null) continue;
                r.Add(new AtoExecutivo
                {
                    Id = $"mpv:{numero}-{ano}",
                    Tipo = "mpv",
                    Numero = numero,
                    Data = DateOnly.Parse(data[..10], CultureInfo.InvariantCulture),
                    Ementa = p.Str("ementa"),
                    Url = $"https://www.camara.leg.br/proposicoesWeb/fichadetramitacao?idProposicao={id}",
                });
            }
            url = doc.RootElement.Arr("links").FirstOrDefault(l => l.Str("rel") == "next").Str("href");
        }
        return r;
    }

    public static string UrlIndiceDecretos(int ano)
    {
        // O Planalto agrupa os atos por mandato na pasta.
        int inicioMandato = ano - ((ano - 2023) % 4 + 4) % 4;
        return $"https://www.planalto.gov.br/ccivil_03/_ato{inicioMandato}-{inicioMandato + 3}/{ano}/decreto/_decretos{ano}.htm";
    }

    public async Task<List<AtoExecutivo>> Decretos(int ano, CancellationToken ct = default)
    {
        var url = UrlIndiceDecretos(ano);
        var bytes = await _html.GetByteArrayAsync(url, ct);
        // As páginas antigas do Planalto usam windows-1252; as novas, UTF-8.
        var html = System.Text.Encoding.UTF8.GetString(bytes);
        if (html.Contains('�'))
        {
            System.Text.Encoding.RegisterProvider(System.Text.CodePagesEncodingProvider.Instance);
            html = System.Text.Encoding.GetEncoding(1252).GetString(bytes);
        }
        return ParseIndiceDecretos(html, url);
    }

    /// <summary>
    /// Cada decreto aparece como um link "Decreto nº 13.196, de 2.12.2026" para dNNNNN.htm, seguido de
    /// "Publicado no DOU de ..." e da ementa, até o próximo link de decreto.
    /// </summary>
    public static List<AtoExecutivo> ParseIndiceDecretos(string html, string urlBase)
    {
        var r = new List<AtoExecutivo>();
        var links = LinkDecreto().Matches(html);
        for (int i = 0; i < links.Count; i++)
        {
            var m = links[i];
            var texto = Texto(m.Groups["texto"].Value);
            var cab = CabecalhoDecreto().Match(texto);
            if (!cab.Success) continue;
            var numero = cab.Groups["num"].Value.Replace(".", "");
            if (!DateOnly.TryParseExact(cab.Groups["data"].Value.Replace("º", "").Replace("°", "").Replace("o.", "."), new[] { "d.M.yyyy", "dd.MM.yyyy" },
                    CultureInfo.InvariantCulture, DateTimeStyles.None, out var data)) continue;
            int fim = i + 1 < links.Count ? links[i + 1].Index : html.Length;
            var depois = Texto(html[(m.Index + m.Length)..fim]);
            var ementa = PublicadoDou().Replace(depois, "").Trim(' ', '.', '-', '–');
            r.Add(new AtoExecutivo
            {
                Id = $"decreto:{numero}-{data.Year}",
                Tipo = "decreto",
                Numero = numero,
                Data = data,
                Ementa = string.IsNullOrWhiteSpace(ementa) ? null : ementa,
                Url = new Uri(new Uri(urlBase), m.Groups["href"].Value).ToString(),
            });
        }
        return r.GroupBy(a => a.Id).Select(g => g.First()).OrderBy(a => a.Data).ThenBy(a => a.Id, StringComparer.Ordinal).ToList();
    }

    private static string Texto(string html) =>
        Espacos().Replace(WebUtility.HtmlDecode(Tags().Replace(html, " ")), " ").Trim();

    [GeneratedRegex(@"<a[^>]+href\s*=\s*""(?<href>[^""]*?[dD]\d+[^""]*?\.htm)""[^>]*>(?<texto>.*?)</a>", RegexOptions.Singleline | RegexOptions.IgnoreCase)]
    private static partial Regex LinkDecreto();

    [GeneratedRegex(@"Decreto\s+n[ºo°]?\s*(?<num>[\d\.]+)\s*,\s*de\s*(?<data>\d{1,2}[ºo°]?\.\d{1,2}\.\d{4})", RegexOptions.IgnoreCase)]
    private static partial Regex CabecalhoDecreto();

    [GeneratedRegex(@"Publicad[oa]\s+no\s+DOU\s+de\s+[\d\.]+(\s*-\s*Edi[çc][ãa]o\s+extra(\s*[A-Z]\b)?)?", RegexOptions.IgnoreCase)]
    private static partial Regex PublicadoDou();

    [GeneratedRegex(@"<[^>]+>")]
    private static partial Regex Tags();

    [GeneratedRegex(@"\s+")]
    private static partial Regex Espacos();
}
