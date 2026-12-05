using Plenario.Core.Modelo;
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
    public void As_series_de_publicacao_estao_no_yaml_e_ligadas_aos_indicadores()
    {
        var raiz = AppContext.BaseDirectory;
        while (!File.Exists(Path.Combine(raiz, "data", "fontes", "series.yaml"))) raiz = Path.GetDirectoryName(raiz)!;
        var lista = ListaSeries.Carregar(Path.Combine(raiz, "data", "fontes", "series.yaml"));
        foreach (var ind in new[] { "carga_tributaria", "produtividade", "burocracia", "idh", "saneamento", "educacao", "mortalidade_infantil" })
        {
            var s = Assert.Single(lista.Series, x => x.Indicador == ind);
            Assert.Equal("publicacao", s.Fonte);
            Assert.NotEmpty(s.Valores!);
            Assert.StartsWith("https://", s.UrlPublica);
        }
    }

    [Fact]
    public void Homicidios_viram_indice_de_seguranca_pela_soma_de_12_meses()
    {
        var alvo = new AlvoCalibracao { Indicador = "seguranca", JanelaMeses = 12, Populacao = 200_000_000, Por = 100_000, Base = 100, Fator = -2.5 };
        // 2.500 por mês = 30 mil em 12 meses = 15 por 100 mil → 100 − 37,5 = 62,5
        var meses = Enumerable.Range(0, 14).Select(m => new PontoReal(new DateOnly(2024, 1, 1).AddMonths(m), 2500)).ToList();
        var r = alvo.Aplicar(meses);
        Assert.Equal(3, r.Count);                       // só a partir do 12º mês
        Assert.All(r, p => Assert.Equal(62.5, p.Valor));
        // um mês faltando no meio não vira taxa menor: a janela que o contém é pulada
        meses.RemoveAt(12);
        Assert.Equal(new DateOnly(2024, 12, 1), Assert.Single(alvo.Aplicar(meses)).Data);
    }

    private sealed class Proibido : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            throw new InvalidOperationException("publicacao não chama a rede");
    }
}
