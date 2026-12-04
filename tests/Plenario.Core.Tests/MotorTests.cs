using System.Text.Json;
using Plenario.Core.Config;
using Plenario.Core.Modelo;
using Plenario.Core.Simulacao;

namespace Plenario.Core.Tests;

public class MotorTests
{
    private static ResultadoSimulacao Rodar(params string[] sets)
    {
        var arq = Ajuda.Em("exemplos/cenario-exemplo.yaml");
        var c = CarregadorCenario.Carregar(arq, sets);
        var dados = RepositorioDados.Carregar(c, Ajuda.Raiz);
        return new Motor(c, dados, CarregadorCenario.Resolver(arq, sets)).Rodar();
    }

    [Fact]
    public void Mesma_entrada_da_o_mesmo_resultado_byte_a_byte()
    {
        var a = JsonSerializer.Serialize(Rodar(), RepositorioDados.Json);
        var b = JsonSerializer.Serialize(Rodar(), RepositorioDados.Json);
        Assert.Equal(a, b);
    }

    [Fact]
    public void Mudar_um_parametro_muda_o_hash()
    {
        Assert.NotEqual(Rodar().HashEntrada, Rodar("eleitorado.ruido=0.3").HashEntrada);
    }

    [Fact]
    public void Indireta_segue_o_resultado_real_das_votacoes()
    {
        var r = Rodar();
        var porProp = r.Decisoes.ToDictionary(d => d.Proposicao, d => d.PorSociedade["indireta"].Aprovada);
        Assert.True(porProp["EXEMPLO-1-2025"]);
        Assert.True(porProp["EXEMPLO-2-2025"]);
        Assert.False(porProp["EXEMPLO-3-2025"]);
        // A data da decisão é a da última casa a votar.
        Assert.Equal(new DateOnly(2025, 8, 5), r.Decisoes.Single(d => d.Proposicao == "EXEMPLO-1-2025").Data);
    }

    [Fact]
    public void Votos_da_plataforma_substituem_o_eleitorado_sintetico()
    {
        var d = Rodar().Decisoes.Single(x => x.Proposicao == "EXEMPLO-3-2025");
        Assert.Equal("plataforma", d.PorSociedade["direta"].Origem);
        Assert.Equal(109, d.PorSociedade["direta"].Participantes);
        Assert.Equal("sintetico", Rodar().Decisoes.Single(x => x.Proposicao == "EXEMPLO-1-2025").PorSociedade["direta"].Origem);
    }

    [Fact]
    public void Sociedades_comecam_iguais_e_so_divergem_por_decisao()
    {
        var r = Rodar();
        var primeiros = r.Sociedades.Select(s => JsonSerializer.Serialize(s.Serie[0].Indicadores)).Distinct();
        Assert.Single(primeiros);
        // Sem nenhuma proposição, todas terminam iguais (só os choques, que são comuns).
        var semLeis = Rodar("dados.proposicoes=nao-existe");
        Assert.Single(semLeis.Sociedades.Select(s => JsonSerializer.Serialize(s.Serie[^1].Indicadores)).Distinct());
    }

    [Fact]
    public void Lei_aprovada_move_o_indicador_na_direcao_do_efeito()
    {
        var r = Rodar();
        // EXEMPLO-2 (licenciamento): a indireta aprovou e piora o meio ambiente; a direta rejeitou.
        double Amb(string soc) => r.Sociedades.Single(s => s.Id == soc).Serie[^1].Indicadores["meio_ambiente"];
        Assert.True(r.Decisoes.Single(d => d.Proposicao == "EXEMPLO-2-2025").PorSociedade["indireta"].Aprovada);
        Assert.False(r.Decisoes.Single(d => d.Proposicao == "EXEMPLO-2-2025").PorSociedade["direta"].Aprovada);
        Assert.True(Amb("indireta") < Amb("direta"));
    }

    [Fact]
    public void Populacao_respeita_o_censo()
    {
        var c = CarregadorCenario.Carregar(Ajuda.Em("cenarios/base.yaml"));
        var dados = RepositorioDados.Carregar(c, Ajuda.Raiz);
        var agentes = GeradorPopulacao.Gerar(c, dados.PopulacaoUf);
        Assert.Equal(20000, agentes.Count);
        Assert.Equal(203_080_756, agentes.Sum(a => a.Peso), 0);
        double sp = agentes.Where(a => a.Uf == "SP").Sum(a => a.Peso) / agentes.Sum(a => a.Peso);
        Assert.Equal(44_411_238.0 / 203_080_756, sp, 6);
    }
}
