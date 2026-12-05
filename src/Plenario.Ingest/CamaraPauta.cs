using System.Globalization;
using System.Text.Json;
using Plenario.Core.Modelo;

namespace Plenario.Ingest;

/// <summary>Proposição recém-apresentada na Câmara (catálogo diário, sem autor: o autor não entra no modelo).</summary>
public sealed class ProposicaoCamara
{
    public string Id { get; set; } = "";
    public string IdCamara { get; set; } = "";
    public string Sigla { get; set; } = "";
    public string? Ementa { get; set; }
    public DateOnly Apresentada { get; set; }
    public string Url { get; set; } = "";
}

/// <summary>Texto que vai para a catalogação às cegas: só o conteúdo da proposta.</summary>
public sealed record TextoProposicao(string Id, string Sigla, string Ementa, string? EmentaDetalhada, string? Keywords, string? UrlInteiroTeor);

public sealed class IngestorPautaCamara
{
    private readonly ClienteHttp _http;
    public IngestorPautaCamara(ClienteHttp http) => _http = http;

    public static readonly string[] TiposPadrao = { "PL", "PLP", "PEC", "MPV", "PDL" };
    /// <summary>Tipos que decidem conteúdo e podem aparecer na pauta do Plenário.</summary>
    public static readonly HashSet<string> TiposPauta = new(StringComparer.Ordinal) { "PL", "PLP", "PEC", "MPV", "PDL", "PLV", "PRC", "PLN" };

    public static string UrlPagina(string idCamara) =>
        $"https://www.camara.leg.br/proposicoesWeb/fichadetramitacao?idProposicao={idCamara}";

    /// <summary>Itens da pauta do Plenário (órgão 180) entre as datas.</summary>
    public async Task<List<ItemPauta>> Pauta(DateOnly de, DateOnly ate, CancellationToken ct = default)
    {
        var r = new List<ItemPauta>();
        string? url = $"{IngestorCamara.Base}/eventos?idOrgao=180&dataInicio={de:yyyy-MM-dd}&dataFim={ate:yyyy-MM-dd}&itens=100&ordem=ASC&ordenarPor=dataHoraInicio";
        while (url != null)
        {
            using var doc = await _http.GetJson(url, ct);
            foreach (var ev in doc.RootElement.Arr("dados"))
            {
                var id = ev.Str("id");
                var inicio = ev.Str("dataHoraInicio");
                if (id is null || inicio is null) continue;
                using var pauta = await _http.GetJson($"{IngestorCamara.Base}/eventos/{id}/pauta", ct);
                r.AddRange(MapearPauta(pauta.RootElement, id, DateOnly.Parse(inicio[..10], CultureInfo.InvariantCulture)));
            }
            url = doc.RootElement.Arr("links").FirstOrDefault(l => l.Str("rel") == "next").Str("href");
        }
        return r;
    }

    public static List<ItemPauta> MapearPauta(JsonElement raiz, string evento, DateOnly data)
    {
        var r = new List<ItemPauta>();
        foreach (var item in raiz.Arr("dados"))
        {
            var prop = item.TryGetProperty("proposicao_", out var p) ? p : default;
            var rel = item.TryGetProperty("proposicaoRelacionada_", out var q) ? q : default;
            var siglaTipo = prop.Str("siglaTipo");
            // Requerimento (urgência, retirada de pauta...) não é mérito: o que interessa é a proposição a que ele se refere.
            bool ehRequerimento = siglaTipo is "REQ" or "RCP" or "INC";
            var alvo = ehRequerimento ? rel : prop;
            var (sigla, numero, ano) = (alvo.Str("siglaTipo"), alvo.Str("numero"), alvo.Int("ano"));
            // só proposições de verdade: pareceres (PEP, PPP), emendas e afins ficam de fora
            if (sigla is null || numero is null || ano is null || ano <= 0 || numero.Trim('0').Length == 0
                || !TiposPauta.Contains(sigla)) continue;
            var idCamara = alvo.Str("id");
            r.Add(new ItemPauta
            {
                Proposicao = IdProposicao.Normalizar(sigla, numero, ano.Value),
                IdCamara = idCamara,
                Sigla = $"{sigla} {numero}/{ano}",
                Ementa = alvo.Str("ementa"),
                Data = data,
                Evento = "camara:evento:" + evento,
                Regime = item.Str("regime"),
                Motivo = ehRequerimento ? "urgencia" : "pauta",
                Situacao = item.Str("situacaoItem"),
                Url = idCamara is null ? null : UrlPagina(idCamara),
            });
        }
        return r;
    }

    /// <summary>Proposições apresentadas no período (catálogo diário).</summary>
    public async Task<List<ProposicaoCamara>> Apresentadas(DateOnly de, DateOnly ate, IEnumerable<string> tipos, CancellationToken ct = default)
    {
        var r = new List<ProposicaoCamara>();
        foreach (var tipo in tipos)
        {
            string? url = $"{IngestorCamara.Base}/proposicoes?siglaTipo={tipo}&dataApresentacaoInicio={de:yyyy-MM-dd}&dataApresentacaoFim={ate:yyyy-MM-dd}&itens=100&ordem=ASC&ordenarPor=id";
            while (url != null)
            {
                using var doc = await _http.GetJson(url, ct);
                foreach (var p in doc.RootElement.Arr("dados"))
                    if (MapearProposicao(p) is { } m) r.Add(m);
                url = doc.RootElement.Arr("links").FirstOrDefault(l => l.Str("rel") == "next").Str("href");
            }
        }
        return r;
    }

    public static ProposicaoCamara? MapearProposicao(JsonElement p)
    {
        var (sigla, numero, ano, id) = (p.Str("siglaTipo"), p.Str("numero"), p.Int("ano"), p.Str("id"));
        if (sigla is null || numero is null || ano is null || id is null) return null;
        var data = p.Str("dataApresentacao");
        return new ProposicaoCamara
        {
            Id = IdProposicao.Normalizar(sigla, numero, ano.Value),
            IdCamara = id,
            Sigla = $"{sigla} {numero}/{ano}",
            Ementa = p.Str("ementa"),
            Apresentada = data is null ? new DateOnly(ano.Value, 1, 1) : DateOnly.Parse(data[..10], CultureInfo.InvariantCulture),
            Url = UrlPagina(id),
        };
    }

    /// <summary>Id interno da Câmara a partir do id do projeto ("PL-1087-2025"), ou null se não achar.</summary>
    public async Task<string?> IdPorSigla(string idProposicao, CancellationToken ct = default)
    {
        var partes = idProposicao.Split('-');
        if (partes.Length != 3) return null;
        using var doc = await _http.GetJson($"{IngestorCamara.Base}/proposicoes?siglaTipo={partes[0]}&numero={partes[1]}&ano={partes[2]}&itens=5", ct);
        return doc.RootElement.Arr("dados").FirstOrDefault().Str("id");
    }

    /// <summary>Temas oficiais da proposição, como a Câmara classifica (ex.: "Saúde", "Direito Penal e Processual Penal").</summary>
    public async Task<List<string>> Temas(string idCamara, CancellationToken ct = default)
    {
        using var doc = await _http.GetJson($"{IngestorCamara.Base}/proposicoes/{idCamara}/temas", ct);
        return doc.RootElement.Arr("dados").Select(t => t.Str("tema")).OfType<string>().Where(t => t.Length > 0)
            .Distinct().OrderBy(t => t, StringComparer.Ordinal).ToList();
    }

    /// <summary>Conteúdo da proposição para catalogar. Não busca autores nem partidos, de propósito.</summary>
    public async Task<TextoProposicao> Texto(string idCamara, CancellationToken ct = default)
    {
        using var doc = await _http.GetJson($"{IngestorCamara.Base}/proposicoes/{idCamara}", ct);
        var d = doc.RootElement.GetProperty("dados");
        var sigla = $"{d.Str("siglaTipo")} {d.Str("numero")}/{d.Str("ano")}";
        return new TextoProposicao(
            IdProposicao.Normalizar(d.Str("siglaTipo")!, d.Str("numero")!, d.Int("ano")!.Value),
            sigla, d.Str("ementa") ?? "", d.Str("ementaDetalhada"), d.Str("keywords"), d.Str("urlInteiroTeor"));
    }
}
