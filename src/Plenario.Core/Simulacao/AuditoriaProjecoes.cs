using Plenario.Core.Modelo;

namespace Plenario.Core.Simulacao;

/// <summary>
/// Foto de uma projeção: o que o modelo dizia, no dia em que rodou, sobre o fim de cada mês daí em diante. Fica em
/// data/projecoes/&lt;cenario&gt;/&lt;dia&gt;.json, no commit da rodada diária, e nunca é refeita: é o registro contra o
/// qual o dado oficial é conferido depois (comando auditar).
/// </summary>
public sealed class FotoProjecao
{
    public string Cenario { get; set; } = "";
    /// <summary>O "hoje" da rodada: dali em diante era projeção.</summary>
    public DateOnly FeitaEm { get; set; }
    public string GeradaEm { get; set; } = "";
    public string VersaoMotor { get; set; } = "";
    /// <summary>Hash das entradas (cenário e dados) do resultado fotografado.</summary>
    public string HashEntrada { get; set; } = "";
    /// <summary>Erro típico da projeção por indicador depois de <see cref="MesesIncerteza"/> meses (faixa de 80%).</summary>
    public Dictionary<string, double> Incerteza { get; set; } = new();
    public int MesesIncerteza { get; set; }
    /// <summary>Último dia de cada mês, do mês da foto até o fim do horizonte.</summary>
    public List<DateOnly> Meses { get; set; } = new();
    /// <summary>Por sociedade e indicador, o valor projetado em cada um dos <see cref="Meses"/>.</summary>
    public Dictionary<string, Dictionary<string, List<double>>> Sociedades { get; set; } = new();
}

/// <summary>Conferência das projeções registradas contra o dado oficial (data/auditoria/&lt;cenario&gt;.json).</summary>
public sealed class RelatorioAuditoria
{
    public string Cenario { get; set; } = "";
    public string Sociedade { get; set; } = "";
    public string GeradoEm { get; set; } = "";
    public int Fotos { get; set; }
    /// <summary>Uma foto por mês (a primeira do mês) entra na conferência: são as safras.</summary>
    public List<DateOnly> Safras { get; set; } = new();
    public Dictionary<string, AuditoriaIndicador> Indicadores { get; set; } = new();
}

public sealed class AuditoriaIndicador
{
    /// <summary>Série oficial (id em data/fontes/series.yaml) que mede o indicador.</summary>
    public string Serie { get; set; } = "";
    public List<Comparacao> Comparacoes { get; set; } = new();
    public List<ResumoHorizonte> Resumo { get; set; } = new();
}

/// <param name="Mes">Último dia do mês medido.</param>
/// <param name="Horizonte">Meses entre a foto e o mês medido (0 = o próprio mês da foto).</param>
/// <param name="P10">Limite de baixo da faixa de 80%, quando a foto tinha faixa.</param>
public sealed record Comparacao(DateOnly FeitaEm, DateOnly Mes, int Horizonte, double Projetado, double Real, double Erro,
    double? P10, double? P90, bool? Dentro);

/// <param name="Viés">Média de projetado − real: positivo, o modelo projetou acima do que aconteceu.</param>
/// <param name="Cobertura">Fração dos casos em que o real caiu dentro da faixa de 80% (o esperado é perto de 0,8).</param>
public sealed record ResumoHorizonte(string Faixa, int De, int Ate, int N, double ErroMedio, double Vies, double? Cobertura);

public static class AuditoriaProjecoes
{
    /// <summary>Mesmo z do site (P10 a P90).</summary>
    public const double Z80 = 1.2816;
    private const double DiasMes = 30.44;
    public static readonly (int De, int Ate, string Nome)[] Faixas =
        { (0, 2, "até 2 meses"), (3, 5, "3 a 5 meses"), (6, 11, "6 a 11 meses"), (12, 24, "12 a 24 meses") };

    /// <summary>Meia largura da faixa de 80% <paramref name="dias"/> depois da foto (igual a meiaFaixa do site).</summary>
    public static double MeiaFaixa(double erro, int mesesRef, double dias) =>
        dias <= 0 || erro <= 0 ? 0 : Z80 * erro * Math.Sqrt(dias / DiasMes / Math.Max(1, mesesRef));

    /// <summary>Tira a foto de um resultado com "hoje": o fim de cada mês, do mês de hoje até o fim, interpolando.</summary>
    public static FotoProjecao Fotografar(ResultadoSimulacao r)
    {
        var hoje = r.Hoje ?? throw new ArgumentException("o resultado não tem 'hoje': não há projeção para fotografar");
        var foto = new FotoProjecao
        {
            Cenario = r.Cenario,
            FeitaEm = hoje,
            GeradaEm = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ"),
            VersaoMotor = r.VersaoMotor,
            HashEntrada = r.HashEntrada,
            Incerteza = new(r.Incerteza),
            MesesIncerteza = r.MesesIncerteza,
        };
        for (var m = FimDoMes(hoje); m <= r.Fim; m = FimDoMes(m.AddDays(1))) foto.Meses.Add(m);
        foreach (var s in r.Sociedades)
        {
            var porInd = new Dictionary<string, List<double>>();
            foreach (var ind in r.Indicadores)
            {
                var pts = s.Serie.Where(p => p.Indicadores.ContainsKey(ind.Id)).Select(p => (p.Data, V: p.Indicadores[ind.Id])).ToList();
                if (pts.Count == 0) continue;
                porInd[ind.Id] = foto.Meses.Select(m => Math.Round(Interpolar(pts, m), 4)).ToList();
            }
            foto.Sociedades[s.Id] = porInd;
        }
        return foto;
    }

    /// <summary>
    /// Confere as projeções da <paramref name="sociedade"/> (a indireta é o Brasil real; as outras são contrafactuais e
    /// não têm dado oficial) contra as séries reais. Cada mês com dado oficial é comparado com o que cada safra (a
    /// primeira foto de cada mês) tinha projetado para ele, desde que a foto seja de antes do fim desse mês. A
    /// convenção de datas é a da calibração: a série mensal vale no último dia do mês.
    /// </summary>
    public static RelatorioAuditoria Auditar(IEnumerable<FotoProjecao> fotos,
        IReadOnlyDictionary<string, (string Serie, List<PontoReal> Pontos)> alvos, string sociedade = "indireta")
    {
        var todas = fotos.OrderBy(f => f.FeitaEm).ToList();
        var safras = todas.GroupBy(f => (f.FeitaEm.Year, f.FeitaEm.Month)).Select(g => g.First()).ToList();
        var r = new RelatorioAuditoria
        {
            Cenario = todas.FirstOrDefault()?.Cenario ?? "",
            Sociedade = sociedade,
            GeradoEm = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ"),
            Fotos = todas.Count,
            Safras = safras.Select(f => f.FeitaEm).ToList(),
        };
        foreach (var (ind, (serie, pontos)) in alvos.OrderBy(x => x.Key, StringComparer.Ordinal))
        {
            var reais = pontos.GroupBy(p => (p.Data.Year, p.Data.Month))
                .Select(g => (Mes: FimDoMes(new DateOnly(g.Key.Year, g.Key.Month, 1)), Valor: g.OrderBy(p => p.Data).Last().Valor))
                .OrderBy(x => x.Mes).ToList();
            var a = new AuditoriaIndicador { Serie = serie };
            foreach (var f in safras)
            {
                if (!f.Sociedades.TryGetValue(sociedade, out var porInd) || !porInd.TryGetValue(ind, out var valores)) continue;
                double? erroRef = f.Incerteza.TryGetValue(ind, out var e) && e > 0 ? e : null;
                foreach (var (mes, real) in reais)
                {
                    if (mes < f.FeitaEm) continue;
                    int k = f.Meses.IndexOf(mes);
                    if (k < 0 || k >= valores.Count) continue;
                    double proj = valores[k];
                    int horizonte = (mes.Year - f.FeitaEm.Year) * 12 + mes.Month - f.FeitaEm.Month;
                    double? p10 = null, p90 = null; bool? dentro = null;
                    if (erroRef is double er)
                    {
                        double meia = MeiaFaixa(er, f.MesesIncerteza, mes.DayNumber - f.FeitaEm.DayNumber);
                        p10 = Math.Round(proj - meia, 4); p90 = Math.Round(proj + meia, 4);
                        dentro = real >= p10 && real <= p90;
                    }
                    a.Comparacoes.Add(new Comparacao(f.FeitaEm, mes, horizonte, proj, real, Math.Round(proj - real, 4), p10, p90, dentro));
                }
            }
            a.Comparacoes = a.Comparacoes.OrderBy(c => c.Mes).ThenBy(c => c.FeitaEm).ToList();
            foreach (var (de, ate, nome) in Faixas)
            {
                var cs = a.Comparacoes.Where(c => c.Horizonte >= de && c.Horizonte <= ate).ToList();
                if (cs.Count == 0) continue;
                var comFaixa = cs.Where(c => c.Dentro is not null).ToList();
                a.Resumo.Add(new ResumoHorizonte(nome, de, ate, cs.Count,
                    Math.Round(cs.Average(c => Math.Abs(c.Erro)), 4), Math.Round(cs.Average(c => c.Erro), 4),
                    comFaixa.Count == 0 ? null : Math.Round(comFaixa.Count(c => c.Dentro == true) / (double)comFaixa.Count, 3)));
            }
            r.Indicadores[ind] = a;
        }
        return r;
    }

    public static DateOnly FimDoMes(DateOnly d) => new DateOnly(d.Year, d.Month, 1).AddMonths(1).AddDays(-1);

    private static double Interpolar(List<(DateOnly Data, double V)> pts, DateOnly quando)
    {
        if (quando <= pts[0].Data) return pts[0].V;
        for (int i = 1; i < pts.Count; i++)
        {
            if (pts[i].Data < quando) continue;
            var (d0, v0) = pts[i - 1];
            var (d1, v1) = pts[i];
            int span = d1.DayNumber - d0.DayNumber;
            return span <= 0 ? v1 : v0 + (v1 - v0) * (quando.DayNumber - d0.DayNumber) / span;
        }
        return pts[^1].V;
    }
}
