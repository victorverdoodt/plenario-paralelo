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

public class SinespTests
{
    private static MemoryStream Planilha()
    {
        var ms = new MemoryStream();
        using (var zip = new System.IO.Compression.ZipArchive(ms, System.IO.Compression.ZipArchiveMode.Create, true))
        {
            void Esc(string nome, string xml)
            {
                using var w = new StreamWriter(zip.CreateEntry(nome).Open());
                w.Write(xml);
            }
            Esc("xl/sharedStrings.xml", """
                <sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">
                <si><t>uf</t></si><si><t>evento</t></si><si><t>data_referencia</t></si><si><t>total_vitima</t></si>
                <si><t>SP</t></si><si><t>Homicídio doloso</t></si><si><t>BA</t></si><si><t>Roubo de veículo</t></si></sst>
                """);
            // 46023 = 2026-01-01 no calendário do Excel
            Esc("xl/worksheets/sheet1.xml", """
                <worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>
                <row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c><c r="D1" t="s"><v>3</v></c></row>
                <row r="2"><c r="A2" t="s"><v>4</v></c><c r="B2" t="s"><v>5</v></c><c r="C2"><v>46023</v></c><c r="D2"><v>10</v></c></row>
                <row r="3"><c r="A3" t="s"><v>6</v></c><c r="B3" t="s"><v>5</v></c><c r="C3"><v>46023</v></c><c r="D3"><v>7</v></c></row>
                <row r="4"><c r="A4" t="s"><v>4</v></c><c r="B4" t="s"><v>7</v></c><c r="C4"><v>46023</v></c><c r="D4"><v>99</v></c></row>
                <row r="5"><c r="A5" t="s"><v>4</v></c><c r="B5" t="s"><v>5</v></c><c r="C5" t="inlineStr"><is><t>2026-02-01</t></is></c><c r="D5"><v>4</v></c></row>
                </sheetData></worksheet>
                """);
        }
        ms.Position = 0;
        return ms;
    }

    [Fact]
    public void SomaVitimasDoEventoPorMesEFiltraUf()
    {
        var br = Plenario.Ingest.ColetorSeries.LerSinesp(Planilha(), "homicidio doloso", null);
        Assert.Equal(new[] { new PontoReal(new(2026, 1, 1), 17), new PontoReal(new(2026, 2, 1), 4) }, br);
        var sp = Plenario.Ingest.ColetorSeries.LerSinesp(Planilha(), "Homicídio doloso", "SP");
        Assert.Equal(10, sp[0].Valor);
    }

    [Fact]
    public void JanelaDe12MesesComparaSomasMoveis()
    {
        var pts = Enumerable.Range(0, 14).Select(m => new PontoReal(new DateOnly(2025, 1, 1).AddMonths(m), m == 13 ? 112 : 100)).ToList();
        var cfg = new[] { new ExogenaConfig { Serie = "h", Indicador = "seguranca", Elasticidade = 1, JanelaMeses = 12 } };
        var r = Exogenas.Gerar(cfg, new Dictionary<string, List<PontoReal>> { ["h"] = pts }, new DateOnly(2025, 1, 1), new DateOnly(2026, 12, 31));
        var c = Assert.Single(r);                       // só o último mês mudou a soma de 12 meses
        Assert.Equal(0.01, c.Efeitos[0].Valor, 6);      // 1212 / 1200 - 1
    }

    [Fact]
    public void AlvoDerivadoMedeOIndicePeloNivelDaSomaDe12Meses()
    {
        // 100 homicídios por mês em 2024; 90 por mês a partir de jan/2025 (−10%).
        var pts = new List<PontoReal>();
        for (var m = new DateOnly(2024, 1, 1); m <= new DateOnly(2025, 12, 1); m = m.AddMonths(1))
            pts.Add(new PontoReal(m, m.Year == 2024 ? 100 : 90));
        var e = new ExogenaConfig { Serie = "h", Indicador = "seguranca", Variacao = "relativa", JanelaMeses = 12, Elasticidade = -30 };
        var alvo = Calibrador.AlvoDerivado(e, pts, inicial: 50, inicio: new DateOnly(2025, 1, 1));

        // jan/2025: a janela conhecida é a de 2024 inteira (referência) → índice no inicial
        Assert.Equal(new DateOnly(2025, 1, 1), alvo[0].Data);
        Assert.Equal(50, alvo[0].Valor, 4);
        // jan/2026: a janela de 2025 inteira tem 10% menos homicídios → +3 pontos de segurança
        var fim = alvo.Single(p => p.Data == new DateOnly(2026, 1, 1));
        Assert.Equal(53, fim.Valor, 4);
        // e sem dado antes do início não há referência
        Assert.Empty(Calibrador.AlvoDerivado(e, pts, 50, new DateOnly(2023, 1, 1)));
    }
}
