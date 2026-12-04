using Plenario.Ingest;
using Xunit;

namespace Plenario.Core.Tests;

public class SeriesPublicacaoTests
{
    [Fact]
    public async Task Publicacao_devolve_os_valores_do_yaml_dentro_do_periodo_e_em_ordem()
    {
        var s = new SerieConfig
        {
            Id = "x", Fonte = "publicacao", Desde = "2020-01-01", Pagina = "https://exemplo/relatorio.pdf",
            Valores = new() { ["2024-12-31"] = 32.22, ["2019-12-31"] = 30.39, ["2021-12-31"] = 30.88, ["2030-12-31"] = 40 },
        };
        var r = await new ColetorSeries(new HttpClient(new Proibido())).Baixar(s, new DateOnly(2026, 12, 4));
        Assert.Equal(new[] { 30.88, 32.22 }, r.Select(p => p.Valor));
        Assert.Equal("https://exemplo/relatorio.pdf", s.UrlPublica);
    }

    [Fact]
    public void As_tres_series_novas_estao_no_yaml_e_ligadas_aos_indicadores()
    {
        var raiz = AppContext.BaseDirectory;
        while (!File.Exists(Path.Combine(raiz, "data", "fontes", "series.yaml"))) raiz = Path.GetDirectoryName(raiz)!;
        var lista = ListaSeries.Carregar(Path.Combine(raiz, "data", "fontes", "series.yaml"));
        foreach (var ind in new[] { "carga_tributaria", "produtividade", "burocracia" })
        {
            var s = Assert.Single(lista.Series, x => x.Indicador == ind);
            Assert.Equal("publicacao", s.Fonte);
            Assert.NotEmpty(s.Valores!);
            Assert.StartsWith("https://", s.UrlPublica);
        }
    }

    private sealed class Proibido : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            throw new InvalidOperationException("publicacao não chama a rede");
    }
}
