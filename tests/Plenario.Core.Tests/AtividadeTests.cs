using System.Text.Json;
using Plenario.Core.Modelo;
using Plenario.Ingest;

namespace Plenario.Core.Tests;

public class AtividadeTests
{
    static Votacao Vot(string id, string casa, DateOnly data, bool procedimental, params (string id, string voto)[] votos) => new()
    {
        Id = $"{casa}:{id}", Casa = casa, Data = data, Procedimental = procedimental, Aprovada = true, Proposicoes = { "PL-1-2026" },
        Nominais = votos.Select(v => new VotoParlamentar { Parlamentar = v.id, Nome = v.id, Voto = v.voto }).ToList(),
    };

    static Parlamentar Dep(string id) => new() { Id = id, Casa = id.Split(':')[0], Nome = id };

    static readonly DateOnly Hoje = new(2026, 12, 12);
    static readonly Dictionary<string, string> Titulos = new() { ["PL-1-2026"] = "PL 1/2026: Teste" };

    [Fact]
    public void Voto_de_merito_vira_evento_e_procedimento_so_conta_presenca()
    {
        var d = new DateOnly(2026, 12, 10);
        var r = Atividade.Gerar(new[]
        {
            Vot("1", "camara", d, false, ("camara:1", "sim"), ("camara:2", "nao")),
            Vot("2", "camara", d, true, ("camara:1", "sim"), ("camara:2", "sim")),
        }, new[] { Dep("camara:1"), Dep("camara:2") }, Array.Empty<GastoMensal>(), Titulos, Hoje);
        var a = r.Single(x => x.Id == "camara:1");
        Assert.Equal(2, a.Resumo.Votacoes);
        Assert.Equal(2, a.Resumo.Votou);
        var e = Assert.Single(a.Eventos);
        Assert.Equal(("voto:camara:1", "voto", "sim"), (e.Id, e.Tipo, e.Voto));
        Assert.Equal("Votou SIM · aprovada", e.Titulo);
        Assert.Equal("PL 1/2026: Teste", e.Texto);
    }

    [Fact]
    public void Na_camara_quem_esta_em_exercicio_e_nao_aparece_na_lista_faltou()
    {
        var d1 = new DateOnly(2026, 12, 1);
        var d2 = new DateOnly(2026, 12, 10);
        var r = Atividade.Gerar(new[]
        {
            Vot("1", "camara", d1, false, ("camara:1", "sim"), ("camara:2", "sim")),
            Vot("2", "camara", d2, false, ("camara:1", "sim")),
            Vot("3", "camara", d2, false, ("camara:1", "nao"), ("camara:2", "ausente")),
        }, new[] { Dep("camara:1"), Dep("camara:2") }, Array.Empty<GastoMensal>(), Titulos, Hoje);
        var a = r.Single(x => x.Id == "camara:2");
        Assert.Equal((3, 1, 2), (a.Resumo.Votacoes, a.Resumo.Votou, a.Resumo.Ausente));
        var aus = Assert.Single(a.Eventos, e => e.Tipo == "ausencia");
        Assert.Equal("ausencia:2026-12-10", aus.Id);
        Assert.Equal("Não votou em 2 de 2 votações", aus.Titulo);
        Assert.False(aus.Justificada);
        Assert.Equal("2/2", aus.Assinatura);
    }

    [Fact]
    public void Suplente_nao_falta_antes_de_estrear_e_quem_saiu_do_mandato_nao_entra()
    {
        var r = Atividade.Gerar(new[]
        {
            Vot("1", "camara", new DateOnly(2026, 11, 1), false, ("camara:1", "sim"), ("camara:9", "sim")),
            Vot("2", "camara", new DateOnly(2026, 12, 1), false, ("camara:1", "sim"), ("camara:3", "sim")),
        }, new[] { Dep("camara:1"), Dep("camara:3") }, Array.Empty<GastoMensal>(), Titulos, Hoje);
        Assert.DoesNotContain(r, x => x.Id == "camara:9");
        var s = r.Single(x => x.Id == "camara:3");
        Assert.Equal(1, s.Resumo.Votacoes);
        Assert.DoesNotContain(s.Eventos, e => e.Tipo == "ausencia");
    }

    [Fact]
    public void Sem_lista_oficial_quem_votou_na_janela_pode_ser_seguido()
    {
        var r = Atividade.Gerar(new[] { Vot("1", "senado", new DateOnly(2026, 12, 2), false, ("senado:5", "sim"), ("senado:6", "licenca")) },
            Array.Empty<Parlamentar>(), Array.Empty<GastoMensal>(), Titulos, Hoje);
        Assert.Equal(new[] { "senado:5", "senado:6" }, r.Select(x => x.Id));
        var aus = Assert.Single(r[1].Eventos);
        Assert.True(aus.Justificada);
        Assert.Equal("Ausência justificada em 1 de 1 votação", aus.Titulo);
        Assert.Equal(1, r[1].Resumo.Justificadas);
    }

    [Fact]
    public void Gasto_do_mes_vira_evento_com_assinatura_do_total()
    {
        var g = IngestorParlamentares.Resumir(Dep("camara:1"), new DateOnly(2026, 12, 1), new[]
        {
            new Despesa { Data = new DateOnly(2026, 12, 3), Tipo = "COMBUSTÍVEIS", Fornecedor = "Posto", Valor = 300.5m },
            new Despesa { Data = new DateOnly(2026, 12, 5), Tipo = "DIVULGAÇÃO", Fornecedor = "Gráfica", Valor = 12000m, Url = "https://x/doc" },
        });
        var velho = IngestorParlamentares.Resumir(Dep("camara:1"), new DateOnly(2026, 6, 1), new[] { new Despesa { Valor = 1m, Tipo = "X" } });
        var r = Atividade.Gerar(Array.Empty<Votacao>(), new[] { Dep("camara:1") }, new[] { g, velho }, Titulos, Hoje);
        var e = Assert.Single(r[0].Eventos);
        Assert.Equal(("gasto:2026-12", "12300.50"), (e.Id, e.Assinatura));
        Assert.Equal(new DateOnly(2026, 12, 5), e.Data);
        Assert.Equal("Cota parlamentar de dezembro de 2026: R$ 12.300,50", e.Titulo);
        Assert.Contains("Maior despesa: R$ 12.000,00 com Gráfica", e.Texto);
        Assert.Equal("https://x/doc", e.Url);
        Assert.Equal(12300.50m, r[0].Resumo.Gastos);
    }

    [Fact]
    public void Senado_codigos_de_ausencia_e_licenca()
    {
        Assert.Equal("ausente", NormalizarVoto.De("NCom"));
        Assert.Equal("licenca", NormalizarVoto.De("MIS"));
        Assert.Equal("licenca", NormalizarVoto.De("LS"));
        Assert.Equal("licenca", NormalizarVoto.De("AP"));
        Assert.Equal("presidente", NormalizarVoto.De("Presidente (art. 51 RISF)"));
        Assert.Equal("outro", NormalizarVoto.De("P-NRV"));
        Assert.Equal("sim", NormalizarVoto.De("Sim"));
    }

    [Fact]
    public void Mapeia_listas_e_despesas_das_duas_casas()
    {
        using var dep = JsonDocument.Parse("""{ "id": 204554, "nome": "Fulana", "siglaPartido": "X", "siglaUf": "BA", "urlFoto": "https://f/1.jpg" }""");
        var p = IngestorParlamentares.MapearDeputado(dep.RootElement)!;
        Assert.Equal(("camara:204554", "https://www.camara.leg.br/deputados/204554"), (p.Id, p.Url));

        // com um senador só, a API (vinda de XML) manda objeto em vez de lista
        using var sen = JsonDocument.Parse("""
            { "ListaParlamentarEmExercicio": { "Parlamentares": { "Parlamentar":
              { "IdentificacaoParlamentar": { "CodigoParlamentar": "5672", "NomeParlamentar": "Alan Rick", "SiglaPartidoParlamentar": "REPUBLICANOS", "UfParlamentar": "AC" } } } } }
            """);
        var s = Assert.Single(IngestorParlamentares.MapearSenadores(sen.RootElement));
        Assert.Equal(("senado:5672", "AC"), (s.Id, s.Uf));

        using var desp = JsonDocument.Parse("""{ "tipoDespesa": "COMBUSTÍVEIS  E LUBRIFICANTES.", "dataDocumento": "2026-12-03T00:00:00", "valorDocumento": 100, "valorLiquido": 90.5, "nomeFornecedor": "Posto", "urlDocumento": "" }""");
        var d = IngestorParlamentares.DespesaCamara(desp.RootElement);
        Assert.Equal((90.5m, "COMBUSTÍVEIS E LUBRIFICANTES.", (string?)null), (d.Valor, d.Tipo, d.Url));

        using var ceaps = JsonDocument.Parse("""
            [ { "ano": 2026, "mes": 12, "codSenador": 5672, "nomeSenador": "ALAN RICK", "tipoDespesa": "Passagens", "fornecedor": "Cia", "valorReembolsado": "1.234,56", "data": "2026-12-02" },
              { "ano": 2026, "mes": 11, "codSenador": 5672, "tipoDespesa": "Passagens", "valorReembolsado": 10 },
              { "ano": 2026, "mes": 12, "nomeSenador": "Alan Rick", "tipoDespesa": "Aluguel", "valorReembolsado": 100 } ]
            """);
        var g = Assert.Single(IngestorParlamentares.ResumirSenado(ceaps.RootElement, new[] { s }, new[] { new DateOnly(2026, 12, 1) }));
        Assert.Equal((1334.56m, 2, "2026-12"), (g.Total, g.Documentos, g.Mes));
    }

    [Fact]
    public void Camara_valor_liquido_com_sinal_trocado_nao_vira_devolucao()
    {
        decimal V(string json) { using var d = JsonDocument.Parse(json); return IngestorParlamentares.ValorCamara(d.RootElement); }
        // como veio na rodada de 2026-12-14: nota de combustível com o líquido negativo
        Assert.Equal(200m, V("""{ "valorDocumento": 200, "valorLiquido": -200, "valorGlosa": 0 }"""));
        Assert.Equal(180m, V("""{ "valorDocumento": 200, "valorLiquido": -180, "valorGlosa": 20 }"""));
        Assert.Equal(90.5m, V("""{ "valorDocumento": 100, "valorLiquido": 90.5, "valorGlosa": 9.5 }"""));
        // compensação de bilhete: o documento é negativo e o desconto vale
        Assert.Equal(-500m, V("""{ "valorDocumento": -500, "valorLiquido": -500, "tipoDespesa": "PASSAGEM AÉREA - SIGEPA" }"""));
        // fora de passagem, negativo com o documento também negativo é o mesmo sinal trocado
        Assert.Equal(5000m, V("""{ "valorDocumento": -5000, "valorLiquido": -5000, "tipoDespesa": "DIVULGAÇÃO DA ATIVIDADE PARLAMENTAR." }"""));
        Assert.Equal(70m, V("""{ "valorDocumento": 80, "valorGlosa": 10 }"""));
    }
}
