using Plenario.Core.Modelo;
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
    [InlineData("Alteração do Regime de Tramitação desta proposição em virtude da alteração do regime do PL 5875/2013", true)]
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

public class SidraTests
{
    [Fact]
    public void LeSidraAchandoADimensaoDePeriodo()
    {
        // cabeçalho real da tabela 6588 (conferido em 2026-12-04); valores sem dado vêm como "..."
        const string json = """
            [{"NC":"Nível Territorial (Código)","V":"Valor","D1C":"Brasil (Código)","D2C":"Variável (Código)","D3C":"Mês (Código)","D4C":"Produto das lavouras (Código)"},
             {"NC":"1","V":"355811361","D1C":"1","D2C":"35","D3C":"202610","D4C":"39428"},
             {"NC":"1","V":"...","D1C":"1","D2C":"35","D3C":"202611","D4C":"39428"}]
            """;
        var r = ColetorSeries.LerSidra(json);
        var p = Assert.Single(r);
        Assert.Equal(new DateOnly(2026, 10, 1), p.Data);
        Assert.Equal(355811361, p.Valor);
    }
}

public class ExogenasTests
{
    [Fact]
    public void VariacaoMensalViraChoqueNoMesSeguinte()
    {
        var series = new Dictionary<string, List<PontoReal>>
        {
            ["selic_meta"] = new() { new(new(2026, 1, 15), 10), new(new(2026, 1, 31), 10.5), new(new(2026, 2, 28), 11.5), new(new(2026, 3, 31), 11.5) },
            ["dolar"] = new() { new(new(2026, 1, 30), 5), new(new(2026, 2, 27), 5.1) },
        };
        var cfg = new[]
        {
            new ExogenaConfig { Serie = "selic_meta", Indicador = "desemprego", Variacao = "diferenca", Elasticidade = 0.1, LimiarEvento = 0.5 },
            new ExogenaConfig { Serie = "dolar", Indicador = "inflacao", Variacao = "relativa", Elasticidade = 6 },
        };
        var r = Exogenas.Gerar(cfg, series, new DateOnly(2026, 1, 1), new DateOnly(2026, 12, 31));

        var selic = Assert.Single(r, c => c.Id.StartsWith("exogena-selic"));   // março não variou
        Assert.Equal(new DateOnly(2026, 3, 1), selic.Data);
        Assert.Equal(0.1, selic.Efeitos[0].Valor, 6);
        Assert.False(selic.Oculto);                                           // +1 ponto passa do limiar
        var dolar = Assert.Single(r, c => c.Id.StartsWith("exogena-dolar"));
        Assert.Equal(0.12, dolar.Efeitos[0].Valor, 6);                        // +2% x 6
        Assert.True(dolar.Oculto);                                            // sem limiar: não vai para a linha do tempo
    }

    [Fact]
    public void CenarioBaseCarregaComExogenas()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(d!.FullName, "PlenarioParalelo.sln"))) d = d.Parent;
        var c = Plenario.Core.Config.CarregadorCenario.Carregar(Path.Combine(d.FullName, "cenarios/base.yaml"));
        Assert.Contains(c.Exogenas, e => e.Serie == "selic_meta" && e.Variacao == "diferenca");
        Assert.All(c.Exogenas, e => Assert.Contains(c.Indicadores, i => i.Id == e.Indicador));
    }
}

public class ModoManualTests
{
    [Fact]
    public async Task PedidoFicaPendenteEDepoisUsaARespostaGravada()
    {
        var pasta = Path.Combine(Path.GetTempPath(), "ia-" + Guid.NewGuid().ToString("N"));
        var ia = new Plenario.Ingest.Ia.ArquivoIa(pasta, "manual");
        var esquema = new Dictionary<string, System.Text.Json.JsonElement> { ["type"] = System.Text.Json.JsonSerializer.SerializeToElement("object") };
        var pedido = new Plenario.Ingest.Ia.PedidoIa("PL-1-2026", "sistema", "usuario", esquema);

        var r1 = await ia.Gerar(new[] { pedido });
        Assert.Null(r1[0].Json);
        Assert.StartsWith("pendente", r1[0].Erro);
        Assert.True(File.Exists(Path.Combine(pasta, "pedidos", "PL-1-2026.json")));

        File.WriteAllText(Path.Combine(pasta, "respostas", "PL-1-2026.json"), """{"ok":true}""");
        var r2 = await ia.Gerar(new[] { pedido });
        Assert.Equal("""{"ok":true}""", r2[0].Json);
        Assert.False(File.Exists(Path.Combine(pasta, "pedidos", "PL-1-2026.json")));
        Directory.Delete(pasta, true);
    }
}
