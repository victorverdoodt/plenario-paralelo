using Plenario.Core.Config;
using Plenario.Core.Modelo;
using Plenario.Core.Simulacao;

namespace Plenario.Core.Tests;

public class CalibradorTests
{
    private static string Raiz()
    {
        var d = new DirectoryInfo(AppContext.BaseDirectory);
        while (!File.Exists(Path.Combine(d!.FullName, "PlenarioParalelo.sln"))) d = d.Parent;
        return d.FullName;
    }

    [Fact]
    public void AproximaOIndicadorDaSerieRealEValidaNosUltimosMeses()
    {
        var raiz = Raiz();
        var c = CarregadorCenario.Carregar(Path.Combine(raiz, "cenarios/base.yaml"), calibrado: false);
        c.Dados.Series = Path.Combine(Path.GetTempPath(), "sem-series-" + Guid.NewGuid().ToString("N")); // sem exógenas
        var dados = RepositorioDados.Carregar(c, raiz);

        // Desemprego real caindo de 6,5 para 5,1 ao longo do período.
        var pontos = new List<PontoReal>();
        int meses = (c.Fim.Year - c.Inicio.Year) * 12 + c.Fim.Month - c.Inicio.Month;
        for (int m = 0; m <= meses; m++)
            pontos.Add(new(c.Inicio.AddMonths(m), 6.5 - 1.4 * m / meses));
        var cal = Calibrador.Calibrar(c, dados, new Dictionary<string, (string, List<PontoReal>)> { ["desemprego"] = ("desocupacao", pontos) });

        var d = cal.Indicadores["desemprego"];
        Assert.True(d.ErroDepois < d.ErroAntes / 3, $"erro {d.ErroAntes} → {d.ErroDepois}");
        Assert.True(d.Tendencia < 6.5);
        Assert.InRange(d.FinalSimulado!.Value, 4.7, 5.5);
        Assert.NotNull(d.ErroValidacao);
        Assert.Equal(cal.Indicadores.Keys, new[] { "desemprego" });
    }

    [Fact]
    public void AplicarMudaTendenciaReversaoEEscalaDasExogenas()
    {
        var c = CarregadorCenario.Carregar(Path.Combine(Raiz(), "cenarios/base.yaml"), calibrado: false);
        double antes = c.Exogenas.First(e => e.Indicador == "desemprego").Elasticidade;
        Calibrador.Aplicar(c, new CalibracaoArquivo
        {
            Indicadores = { ["desemprego"] = new CalibracaoIndicador { Tendencia = 5, Reversao = 0.01, EscalaExogenas = 0.5 } },
        });
        var ind = c.Indicadores.First(i => i.Id == "desemprego");
        Assert.Equal(5, ind.Tendencia);
        Assert.Equal(0.01, ind.Reversao);
        Assert.Equal(antes * 0.5, c.Exogenas.First(e => e.Indicador == "desemprego").Elasticidade, 6);
        Assert.Equal(c.Exogenas.First(e => e.Indicador == "inflacao").Elasticidade,
            CarregadorCenario.Carregar(Path.Combine(Raiz(), "cenarios/base.yaml"), calibrado: false).Exogenas.First(e => e.Indicador == "inflacao").Elasticidade);
    }
}

public class AtlasTests
{
    [Fact]
    public void LeAApiNovaDoAtlasPorAnoEFiltraUf()
    {
        var json = """
        [{"id":1,"valor":"20.03","periodo":"2024-01-15T00:00:00.000Z","serie_id":20,"tipo_regiao":3,"regiao_id":35},
         {"id":2,"valor":31.5,"periodo":"2024-01-15T00:00:00.000Z","serie_id":20,"tipo_regiao":3,"regiao_id":29},
         {"id":3,"valor":"21.1","periodo":"2023-01-15T00:00:00.000Z","serie_id":20,"tipo_regiao":3,"regiao_id":35}]
        """;
        var sp = Plenario.Ingest.ColetorSeries.LerIpea(json, "35").OrderBy(p => p.Data).ToList();
        Assert.Equal(2, sp.Count);
        Assert.Equal(new DateOnly(2024, 12, 31), sp[1].Data);
        Assert.Equal(20.03, sp[1].Valor, 6);
        Assert.Equal(3, Plenario.Ingest.ColetorSeries.LerIpea(json, null).Count);
    }
}

public class ExogenaNivelTests
{
    [Fact]
    public void NivelGeraEfeitoTodoMesMesmoSemVariacao()
    {
        var series = new Dictionary<string, List<PontoReal>>
        {
            ["selic_meta"] = new() { new(new(2026, 1, 31), 15), new(new(2026, 2, 28), 15), new(new(2026, 3, 31), 14) },
        };
        var cfg = new[] { new ExogenaConfig { Serie = "selic_meta", Indicador = "divida_publica", Variacao = "nivel", Referencia = 9, Elasticidade = 0.05 } };
        var r = Exogenas.Gerar(cfg, series, new DateOnly(2026, 1, 1), new DateOnly(2026, 12, 31));
        Assert.Equal(2, r.Count);                                   // março e abril
        Assert.Equal(0.30, r[0].Efeitos[0].Valor, 6);               // (15 - 9) x 0,05
        Assert.Equal(0.25, r[1].Efeitos[0].Valor, 6);               // (14 - 9) x 0,05
    }
}
