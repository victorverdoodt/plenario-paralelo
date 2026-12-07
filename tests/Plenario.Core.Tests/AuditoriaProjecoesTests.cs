using Plenario.Core.Modelo;
using Plenario.Core.Simulacao;

namespace Plenario.Core.Tests;

public class AuditoriaProjecoesTests
{
    private static ResultadoSimulacao Resultado(DateOnly hoje, Func<DateOnly, double> valor)
    {
        var r = new ResultadoSimulacao
        {
            Cenario = "base", Inicio = hoje.AddMonths(-2), Fim = hoje.AddMonths(3), Hoje = hoje, HashEntrada = "abc",
            Incerteza = new() { ["desemprego"] = 0.3 }, MesesIncerteza = 6,
            Indicadores = { new IndicadorInfo("desemprego", "Desemprego", "%", 6.5, -1) },
        };
        var s = new SerieSociedade { Id = "indireta" };
        for (var d = r.Inicio; d <= r.Fim; d = d.AddDays(7))
            s.Serie.Add(new PontoSerie { Data = d, Indicadores = { ["desemprego"] = valor(d) } });
        r.Sociedades.Add(s);
        return r;
    }

    [Fact]
    public void FotoGuardaOFimDeCadaMesDesdeHojeInterpolando()
    {
        var hoje = new DateOnly(2026, 3, 10);
        // reta: 0,01 ponto por dia a partir do início
        var r = Resultado(hoje, d => 6 + 0.01 * (d.DayNumber - hoje.AddMonths(-2).DayNumber));
        var foto = AuditoriaProjecoes.Fotografar(r);

        Assert.Equal(hoje, foto.FeitaEm);
        Assert.Equal(new DateOnly(2026, 3, 31), foto.Meses[0]);
        Assert.All(foto.Meses, m => Assert.Equal(m, AuditoriaProjecoes.FimDoMes(m)));
        Assert.True(foto.Meses[^1] <= r.Fim);
        var esperado = 6 + 0.01 * (new DateOnly(2026, 3, 31).DayNumber - hoje.AddMonths(-2).DayNumber);
        Assert.Equal(esperado, foto.Sociedades["indireta"]["desemprego"][0], 3);
        Assert.Equal(0.3, foto.Incerteza["desemprego"]);
    }

    [Fact]
    public void FotoExigeHoje()
    {
        var r = Resultado(new DateOnly(2026, 3, 10), _ => 6);
        r.Hoje = null;
        Assert.Throws<ArgumentException>(() => AuditoriaProjecoes.Fotografar(r));
    }

    [Fact]
    public void AuditaComAPrimeiraFotoDeCadaMesEMedeErroEFaixa()
    {
        var marco = AuditoriaProjecoes.Fotografar(Resultado(new DateOnly(2026, 3, 2), _ => 6.0));
        var marcoDepois = AuditoriaProjecoes.Fotografar(Resultado(new DateOnly(2026, 3, 20), _ => 9.0)); // mesma safra: fica de fora
        var abril = AuditoriaProjecoes.Fotografar(Resultado(new DateOnly(2026, 4, 1), _ => 5.5));
        var reais = new List<PontoReal>
        {
            new(new DateOnly(2026, 2, 1), 7.0), // antes de todas as fotos: não entra
            new(new DateOnly(2026, 3, 1), 6.1),
            new(new DateOnly(2026, 4, 1), 5.0),
        };
        var rel = AuditoriaProjecoes.Auditar(new[] { abril, marcoDepois, marco },
            new Dictionary<string, (string, List<PontoReal>)> { ["desemprego"] = ("desocupacao", reais) });

        Assert.Equal(3, rel.Fotos);
        Assert.Equal(new[] { new DateOnly(2026, 3, 2), new DateOnly(2026, 4, 1) }, rel.Safras);
        var cs = rel.Indicadores["desemprego"].Comparacoes;
        Assert.Equal(3, cs.Count); // março pela safra de março; abril pelas duas
        Assert.DoesNotContain(cs, c => c.Projetado == 9.0);

        var mar = cs.Single(c => c.Mes == new DateOnly(2026, 3, 31));
        Assert.Equal(0, mar.Horizonte);
        Assert.Equal(-0.1, mar.Erro, 4);
        Assert.True(mar.Dentro);

        var abrDeMarco = cs.Single(c => c.Mes == new DateOnly(2026, 4, 30) && c.FeitaEm.Month == 3);
        Assert.Equal(1, abrDeMarco.Horizonte);
        Assert.Equal(1.0, abrDeMarco.Erro, 4);
        Assert.False(abrDeMarco.Dentro); // a faixa de ~2 meses é ±0,22: 1 ponto fica de fora
        var meia = AuditoriaProjecoes.MeiaFaixa(0.3, 6, new DateOnly(2026, 4, 30).DayNumber - new DateOnly(2026, 3, 2).DayNumber);
        Assert.Equal(6.0 + meia, abrDeMarco.P90!.Value, 0.0001);

        var resumo = Assert.Single(rel.Indicadores["desemprego"].Resumo);
        Assert.Equal(3, resumo.N);
        Assert.Equal(1.0 / 3, resumo.Cobertura!.Value, 2); // só março caiu na faixa
    }

    [Fact]
    public void SemFotosOuSemSociedadeNaoCompara()
    {
        var reais = new List<PontoReal> { new(new DateOnly(2026, 3, 1), 6.1) };
        var alvos = new Dictionary<string, (string, List<PontoReal>)> { ["desemprego"] = ("desocupacao", reais) };
        Assert.Empty(AuditoriaProjecoes.Auditar(Array.Empty<FotoProjecao>(), alvos).Indicadores["desemprego"].Comparacoes);
        var foto = AuditoriaProjecoes.Fotografar(Resultado(new DateOnly(2026, 3, 2), _ => 6.0));
        Assert.Empty(AuditoriaProjecoes.Auditar(new[] { foto }, alvos, "direta").Indicadores["desemprego"].Comparacoes);
    }
}
