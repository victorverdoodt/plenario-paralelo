using Plenario.Core.Config;

namespace Plenario.Core.Tests;

public class CenarioTests
{
    [Fact]
    public void Base_carrega_e_valida()
    {
        var c = CarregadorCenario.Carregar(Ajuda.Em("cenarios/base.yaml"));
        Assert.Equal("base", c.Id);
        Assert.Equal(4, c.Sociedades.Count);
        Assert.Contains(c.Sociedades, s => s.Metodo == MetodoDecisao.Ponderada && s.Peso!.Termos.ContainsKey("score_raciocinio"));
    }

    [Fact]
    public void Heranca_mescla_listas_pelo_id_e_remove_itens()
    {
        var c = CarregadorCenario.Carregar(Ajuda.Em("cenarios/epistocracia-forte.yaml"));
        var pond = c.Sociedades.Single(s => s.Id == "ponderada");
        Assert.Equal(4.0, pond.Peso!.Termos["score_raciocinio"]);
        Assert.Equal("Democracia direta ponderada por score", pond.Nome); // herdado da base
        Assert.DoesNotContain(c.Sociedades, s => s.Id == "direta_reponderada");
        Assert.Equal(9, c.Indicadores.Count); // lista herdada intacta
    }

    [Fact]
    public void Sobrescrita_pela_linha_de_comando_alcanca_item_de_lista_pelo_id()
    {
        var c = CarregadorCenario.Carregar(Ajuda.Em("cenarios/base.yaml"), new[]
        {
            "sociedades.ponderada.peso.termos.score_raciocinio=2.5",
            "indicadores.desemprego.inicial=8",
            "eleitorado.participacao=0.5",
            "sociedades.direta.pos_estratificacao=[regiao]",
        });
        Assert.Equal(2.5, c.Sociedades.Single(s => s.Id == "ponderada").Peso!.Termos["score_raciocinio"]);
        Assert.Equal(8, c.Indicadores.Single(i => i.Id == "desemprego").Inicial);
        Assert.Equal(0.5, c.Eleitorado.Participacao);
        Assert.Equal(new[] { "regiao" }, c.Sociedades.Single(s => s.Id == "direta").PosEstratificacao);
    }

    [Fact]
    public void Cenario_invalido_explica_o_erro()
    {
        var ex = Assert.Throws<InvalidOperationException>(() =>
            CarregadorCenario.Carregar(Ajuda.Em("cenarios/base.yaml"), new[] { "bem_estar.pesos.inexistente=1" }));
        Assert.Contains("inexistente", ex.Message);
    }
}
