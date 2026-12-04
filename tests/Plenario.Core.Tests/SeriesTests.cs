using Plenario.Ingest;
using Xunit;

namespace Plenario.Core.Tests;

public class SeriesTests
{
    [Fact]
    public void LeSgsDoBancoCentral()
    {
        // formato real de api.bcb.gov.br/dados/serie/bcdata.sgs.1/dados (conferido em 2026-12-04)
        var r = ColetorSeries.LerSgs("""[{"data":"02/12/2026","valor":"5.5912"},{"data":"03/12/2026","valor":"5.6065"}]""");
        Assert.Equal(2, r.Count);
        Assert.Equal(new DateOnly(2026, 12, 3), r[1].Data);
        Assert.Equal(5.6065, r[1].Valor);
    }

    [Fact]
    public void LeYahooIgnorandoDiasSemCotacao()
    {
        const string json = """
            {"chart":{"result":[{"timestamp":[1764709200,1764795600,1764882000],
              "indicators":{"quote":[{"close":[158000.123,null,159500.5]}]}}],"error":null}}
            """;
        var r = ColetorSeries.LerYahoo(json);
        Assert.Equal(2, r.Count);
        Assert.Equal(158000.12, r[0].Valor);
    }

    [Fact]
    public void SerieDiariaViraSemanalEMensalFica()
    {
        var diaria = Enumerable.Range(0, 70).Select(i => new PontoReal(new DateOnly(2026, 1, 1).AddDays(i), i)).ToList();
        Assert.InRange(ColetorSeries.Semanal(diaria).Count, 10, 11);
        var mensal = Enumerable.Range(0, 12).Select(i => new PontoReal(new DateOnly(2026, 1, 1).AddMonths(i), i)).ToList();
        Assert.Equal(12, ColetorSeries.Semanal(mensal).Count);
    }

    [Fact]
    public void MesclarFicaComOValorRevisado()
    {
        var a = new[] { new PontoReal(new(2026, 1, 1), 1), new PontoReal(new(2026, 2, 1), 2) };
        var b = new[] { new PontoReal(new(2026, 2, 1), 2.5), new PontoReal(new(2026, 3, 1), 3) };
        var m = ColetorSeries.Mesclar(a, b);
        Assert.Equal(new[] { 1, 2.5, 3 }, m.Select(p => p.Valor));
    }
}

public class CorrecoesDoTesteLocalTests
{
    [Fact]
    public void FeedLatin1SemCharsetNoCabecalhoSaiComAcento()
    {
        var xml = "<?xml version=\"1.0\" encoding=\"ISO-8859-1\"?><rss><channel><item><title>Ex-ministro será presidente do TCU</title><link>https://f/1</link></item></channel></rss>";
        var bytes = System.Text.Encoding.Latin1.GetBytes(xml);
        var n = LeitorFeed.Ler(ColetorNoticias.Decodificar(bytes), new FonteNoticias { Id = "folha" });
        Assert.Equal("Ex-ministro será presidente do TCU", n[0].Titulo);
    }

    [Theory]
    [InlineData("Proposta de Emenda à Constituição nº 1, de 2025 - Primeiro turno", false)]
    [InlineData("PEC 1/2025 - Primeiro turno, com dispensa de interstício", false)]
    [InlineData("Requerimento de urgência para o PL 10/2026", true)]
    [InlineData("Requerimento de adiamento da votação em primeiro turno", true)]
    [InlineData("Votação nominal do PL 10/2026", false)]
    public void ClassificaTurnoDePecComoMerito(string descricao, bool procedimental) =>
        Assert.Equal(procedimental, Classificacao.EhProcedimental(descricao));

    [Fact]
    public void PautaIgnoraPareceres()
    {
        using var doc = System.Text.Json.JsonDocument.Parse("""
            {"dados":[{"proposicao_":{"id":1,"siglaTipo":"PEP","numero":1,"ano":0}},
                      {"proposicao_":{"id":2,"siglaTipo":"PPP","numero":"1","ano":"0"}},
                      {"proposicao_":{"id":3,"siglaTipo":"PEC","numero":34,"ano":2024}}]}
            """);
        var itens = IngestorPautaCamara.MapearPauta(doc.RootElement, "1", new DateOnly(2026, 12, 2));
        Assert.Equal("PEC-34-2024", Assert.Single(itens).Proposicao);
    }
}

public class ArquivosDeFontesTests
{
    private static string Raiz()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (d != null && !File.Exists(Path.Combine(d.FullName, "PlenarioParalelo.sln"))) d = d.Parent;
        return d!.FullName;
    }

    [Fact]
    public void ListasDeFontesCarregam()
    {
        var series = ListaSeries.Carregar(Path.Combine(Raiz(), "data/fontes/series.yaml"));
        Assert.Contains(series.Series, s => s.Id == "selic_meta" && s.Codigo == "432");
        Assert.Equal(series.Series.Count, series.Series.Select(s => s.Id).Distinct().Count());
        var noticias = ListaFontesNoticias.Carregar(Path.Combine(Raiz(), "data/fontes/noticias.yaml"));
        Assert.Contains(noticias.Fontes, f => f.Id == "agencia-brasil" && f.Ativa);
        var ia = Plenario.Ingest.Ia.ConfigIa.Carregar(Path.Combine(Raiz(), "config/ia.yaml"));
        Assert.Equal("claude-opus-5-5", ia.Modelo);
    }
}

public class GravarDiaTests
{
    [Fact]
    public void ColetaNovaCorrigeNoticiaGravadaComErro()
    {
        var arq = Path.Combine(Path.GetTempPath(), $"noticias-{Guid.NewGuid():N}.json");
        var quando = new DateTimeOffset(2026, 12, 4, 10, 0, 0, TimeSpan.Zero);
        ColetorNoticias.GravarDia(arq, new() { new Noticia { Id = "a", Titulo = "Ex-ministro ser� presidente", Url = "u", Publicada = quando } });
        var tudo = ColetorNoticias.GravarDia(arq, new() { new Noticia { Id = "a", Titulo = "Ex-ministro será presidente", Url = "u", Publicada = quando } });
        Assert.Equal("Ex-ministro será presidente", Assert.Single(tudo).Titulo);
        File.Delete(arq);
    }
}
