using System.IO.Compression;
using System.Text;
using Plenario.Ingest;
using Xunit;

namespace Plenario.Core.Tests;

public class SeriesNovasFontesTests
{
    private const string Cabecalho = "id,lat,lon,data_hora_gmt,satelite,municipio,estado,pais,municipio_id,estado_id,pais_id,numero_dias_sem_chuva,precipitacao,risco_fogo,bioma,frp";

    private static MemoryStream Csv(params string[] linhas) => new(Encoding.UTF8.GetBytes(string.Join('\n', linhas.Prepend(Cabecalho)) + "\n"));

    [Fact]
    public void Focos_contam_por_mes_so_do_satelite_de_referencia()
    {
        using var csv = Csv(
            "a,-1.3,-54.5,2026-11-04 00:00:00,AQUA_M-T,Monte Alegre,PARÁ,Brasil,1,15,33,4,4.7,0.37,Amazônia,96.0",
            "b,-1.1,-53.2,2026-11-30 17:10:00,AQUA_M-T,Almeirim,PARÁ,Brasil,1,15,33,2,2.3,0.54,Amazônia,60.3",
            "c,1.6,-60.5,2026-11-04 00:00:00,GOES-19,Caracaraí,RORAIMA,Brasil,1,14,33,5,0.0,0.77,Amazônia,42.7",
            "d,-10.0,-50.0,2026-12-01 03:00:00,AQUA_M-T,\"Lugar, com vírgula\",TOCANTINS,Brasil,1,17,33,1,0,0.1,Cerrado,10",
            "");
        var r = ColetorSeries.LerFocosCsv(csv, ColetorSeries.SateliteReferencia);
        Assert.Equal(new[] { (new DateOnly(2026, 11, 1), 2.0), (new DateOnly(2026, 12, 1), 1.0) }, r.Select(p => (p.Data, p.Valor)));
    }

    [Fact]
    public void Arquivo_anual_de_referencia_conta_todas_as_linhas_e_aceita_data_com_barra()
    {
        using var mem = new MemoryStream();
        using (var zip = new ZipArchive(mem, ZipArchiveMode.Create, leaveOpen: true))
        {
            using var w = new StreamWriter(zip.CreateEntry("focos_br_ref_2024.csv").Open());
            w.Write("id,lat,lon,data_pas,satelite\nx,1,1,2024/08/15 17:00:00,AQUA_M-T\ny,1,1,2024/08/16 17:00:00,AQUA_M-T\nz,1,1,2024/09/01 17:00:00,AQUA_M-T\n");
        }
        mem.Position = 0;
        var r = ColetorSeries.LerFocosZip(mem, satelite: null);
        Assert.Equal(new[] { 2.0, 1.0 }, r.Select(p => p.Valor));
        Assert.Equal(new DateOnly(2024, 8, 1), r[0].Data);
    }

    [Fact]
    public void Siconfi_pega_a_despesa_liquidada_da_funcao_e_a_populacao()
    {
        const string json = """
        {"items":[
          {"exercicio":2024,"cod_ibge":35,"uf":"SP","anexo":"DCA-Anexo I-E","rotulo":"Despesas Exceto Intraorçamentárias","coluna":"Despesas Empenhadas","cod_conta":"TotalDespesas","conta":"10 - Saúde","valor":40427023538.54,"populacao":46081801},
          {"exercicio":2024,"cod_ibge":35,"uf":"SP","anexo":"DCA-Anexo I-E","rotulo":"Despesas Intraorçamentárias","coluna":"Despesas Liquidadas","cod_conta":"TotalDespesas","conta":"10 - Saúde","valor":1000,"populacao":46081801},
          {"exercicio":2024,"cod_ibge":35,"uf":"SP","anexo":"DCA-Anexo I-E","rotulo":"Despesas Exceto Intraorçamentárias","coluna":"Despesas Liquidadas","cod_conta":"TotalDespesas","conta":"10 - Saúde","valor":38210930708.85,"populacao":46081801},
          {"exercicio":2024,"cod_ibge":35,"uf":"SP","anexo":"DCA-Anexo I-E","rotulo":"Despesas Exceto Intraorçamentárias","coluna":"Despesas Liquidadas","cod_conta":"TotalDespesas","conta":"12 - Educação","valor":64967534322.14,"populacao":46081801}
        ],"hasMore":false,"limit":5000,"offset":0,"count":4}
        """;
        var saude = ColetorSeries.LerSiconfiDca(json, "10 - Saúde");
        Assert.Equal(38210930708.85, saude.Valor);
        Assert.Equal(46081801, saude.Populacao);
        Assert.False(saude.Mais);
        Assert.Equal(64967534322.14, ColetorSeries.LerSiconfiDca(json, "12 - EDUCACAO").Valor);
        Assert.Null(ColetorSeries.LerSiconfiDca(json, "17 - Saneamento").Valor);
    }

    [Fact]
    public void As_novas_series_estao_no_yaml_com_fonte_e_pagina()
    {
        var raiz = AppContext.BaseDirectory;
        while (!File.Exists(Path.Combine(raiz, "data", "fontes", "series.yaml"))) raiz = Path.GetDirectoryName(raiz)!;
        var lista = ListaSeries.Carregar(Path.Combine(raiz, "data", "fontes", "series.yaml"));
        foreach (var id in new[] { "focos_queimadas", "deter_amazonia", "emissoes_gee", "ideb_anos_finais", "mortalidade_infantil", "gini_brasil",
                                   "despesa_saude_estados", "caged_estoque", "vdem_liberdades_civis", "ipc_corrupcao", "energia_dec", "banda_larga" })
        {
            var s = Assert.Single(lista.Series, x => x.Id == id);
            Assert.StartsWith("https://", s.UrlPublica);
        }
        var vdem = lista.Series.Single(x => x.Id == "vdem_liberdades_civis");
        Assert.Equal(87.1, vdem.Calibra!.Aplicar(new[] { new Plenario.Core.Modelo.PontoReal(new DateOnly(2025, 12, 31), 0.871) })[0].Valor, 6);
    }
}
