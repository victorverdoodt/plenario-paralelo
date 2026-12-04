using Plenario.Core.Config;
using Plenario.Core.Decisao;
using Plenario.Core.Modelo;

namespace Plenario.Core.Tests;

public class DecisaoTests
{
    private static Cedula C(string voto, double rep, string regiao, double score) =>
        new(voto, rep, new Dictionary<string, string> { ["regiao"] = regiao }, new Dictionary<string, double> { ["s"] = score });

    [Fact]
    public void Direta_e_maioria_simples()
    {
        var soc = new SociedadeConfig { Metodo = MetodoDecisao.Direta };
        var r = Decisor.Direta(soc, new[] { C("sim", 1, "NE", 0), C("sim", 1, "NE", 0), C("nao", 1, "S", 1) }, null, "t");
        Assert.True(r.Aprovada);
        Assert.Equal(2.0 / 3, r.ProporcaoSim, 6);
    }

    [Fact]
    public void Empate_nao_aprova()
    {
        var soc = new SociedadeConfig { Metodo = MetodoDecisao.Direta };
        Assert.False(Decisor.Direta(soc, new[] { C("sim", 1, "NE", 0), C("nao", 1, "S", 0) }, null, "t").Aprovada);
    }

    [Fact]
    public void Ponderada_pode_inverter_a_maioria()
    {
        var soc = new SociedadeConfig
        {
            Metodo = MetodoDecisao.Ponderada,
            Peso = new PesoConfig { Base = 0, Termos = { ["s"] = 3 }, Min = 0.1, Max = 10 },
        };
        var cedulas = new[] { C("sim", 1, "NE", 0.1), C("sim", 1, "NE", 0.1), C("nao", 1, "S", 0.9) };
        var r = Decisor.Direta(soc, cedulas, null, "t");
        Assert.False(r.Aprovada); // 0.3 + 0.3 contra 2.7
    }

    [Fact]
    public void Peso_respeita_limites()
    {
        var cfg = new PesoConfig { Base = 1, Termos = { ["s"] = 10 }, Min = 0.5, Max = 3 };
        Assert.Equal(3, Decisor.PesoDoVoto(cfg, new Dictionary<string, double> { ["s"] = 1 }));
        Assert.Equal(1, Decisor.PesoDoVoto(cfg, new Dictionary<string, double>()));
    }

    [Fact]
    public void Pos_estratificacao_corrige_amostra_enviesada()
    {
        // População: metade NE, metade S. Amostra: 3 do S votam não, 1 do NE vota sim.
        var soc = new SociedadeConfig { Metodo = MetodoDecisao.Direta, PosEstratificacao = { "regiao" } };
        var composicao = new Dictionary<string, double> { ["NE"] = 0.5, ["S"] = 0.5 };
        var cedulas = new[] { C("sim", 1, "NE", 0), C("nao", 1, "S", 0), C("nao", 1, "S", 0), C("nao", 1, "S", 0) };
        var semCorrecao = Decisor.Direta(new SociedadeConfig { Metodo = MetodoDecisao.Direta }, cedulas, null, "t");
        var comCorrecao = Decisor.Direta(soc, cedulas, composicao, "t");
        Assert.Equal(0.25, semCorrecao.ProporcaoSim, 6);
        Assert.Equal(0.5, comCorrecao.ProporcaoSim, 6);
    }

    [Fact]
    public void Indireta_exige_todas_as_casas()
    {
        var aprovada = new Votacao { Id = "a", Aprovada = true, Placar = { Sim = 300, Nao = 100 } };
        var rejeitada = new Votacao { Id = "b", Aprovada = false, Placar = { Sim = 30, Nao = 40 } };
        Assert.True(Decisor.Indireta(new[] { aprovada }).Aprovada);
        Assert.False(Decisor.Indireta(new[] { aprovada, rejeitada }).Aprovada);
    }
}
