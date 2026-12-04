using System.Globalization;

namespace Plenario.Core.Modelo;

/// <summary>Um ponto de uma série real (Banco Central, IBGE, bolsa).</summary>
public sealed record PontoReal(DateOnly Data, double Valor);

/// <summary>
/// Liga uma série real a um indicador da simulação: a variação mensal da série vira um choque igual nas três sociedades.
/// Assim Selic, dólar, commodities e produção entram como parâmetros, com efeito proporcional e auditável.
/// </summary>
public sealed class ExogenaConfig
{
    /// <summary>Id da série em data/fontes/series.yaml (arquivo data/series/&lt;id&gt;.json).</summary>
    public string Serie { get; set; } = "";
    public string Indicador { get; set; } = "";
    /// <summary>
    /// relativa: variação percentual da série (0.10 = +10%); diferenca: variação em pontos (ex. Selic +1 ponto);
    /// nivel: distância do valor do mês até a referência (ex. juros acima do neutro fazem a dívida crescer todo mês).
    /// </summary>
    public string Variacao { get; set; } = "relativa";
    /// <summary>Quanto o indicador muda por unidade de variação da série.</summary>
    public double Elasticidade { get; set; }
    /// <summary>Compara a soma dos últimos N meses com a dos N anteriores deslocados de um mês (12 tira a sazonalidade de contagens).</summary>
    public int JanelaMeses { get; set; } = 1;
    /// <summary>Só para variacao nivel: o valor da série em que o efeito é zero.</summary>
    public double Referencia { get; set; }
    /// <summary>absoluto ou relativo, como num efeito comum.</summary>
    public string Tipo { get; set; } = "absoluto";
    public int DefasagemDias { get; set; }
    public int DuracaoDias { get; set; } = 30;
    public bool Persistente { get; set; }
    /// <summary>Variação mínima (no mesmo critério de Variacao) para o mês aparecer na linha do tempo do site.</summary>
    public double LimiarEvento { get; set; } = double.PositiveInfinity;
    public string? Nota { get; set; }
}

public static class Exogenas
{
    /// <summary>
    /// Um choque por série e mês: compara o último valor do mês com o do mês anterior.
    /// O choque é aplicado no primeiro dia do mês seguinte, quando o dado do mês já existe.
    /// </summary>
    public static List<Choque> Gerar(IEnumerable<ExogenaConfig> exogenas, IReadOnlyDictionary<string, List<PontoReal>> series,
        DateOnly inicio, DateOnly fim)
    {
        var r = new List<Choque>();
        foreach (var grupo in exogenas.GroupBy(e => e.Serie))
        {
            if (!series.TryGetValue(grupo.Key, out var pontos) || pontos.Count < 2) continue;
            var mensal = pontos.OrderBy(p => p.Data)
                .GroupBy(p => (p.Data.Year, p.Data.Month))
                .Select(g => (Mes: new DateOnly(g.Key.Year, g.Key.Month, 1), Valor: g.Last().Valor))
                .ToList();
            for (int i = 1; i < mensal.Count; i++)
            {
                var data = mensal[i].Mes.AddMonths(1);
                if (data < inicio || data > fim) continue;
                var efeitos = new List<Efeito>();
                bool visivel = false;
                var partes = new List<string>();
                foreach (var e in grupo)
                {
                    int n = Math.Max(1, e.JanelaMeses);
                    if (i < n) continue;
                    double atu = 0, ant = 0;
                    for (int k = 0; k < n; k++) { atu += mensal[i - k].Valor; ant += mensal[i - 1 - k].Valor; }
                    if (n == 1 || e.Variacao == "nivel") (ant, atu) = (mensal[i - 1].Valor, mensal[i].Valor);
                    double v = e.Variacao switch
                    {
                        "diferenca" => atu - ant,
                        "nivel" => atu - e.Referencia,
                        _ => ant == 0 ? 0 : atu / ant - 1,
                    };
                    if (v == 0) continue;
                    efeitos.Add(new Efeito
                    {
                        Indicador = e.Indicador, Tipo = e.Tipo, Valor = Math.Round(e.Elasticidade * v, 6),
                        DefasagemDias = e.DefasagemDias, DuracaoDias = e.DuracaoDias, Persistente = e.Persistente,
                    });
                    if (Math.Abs(v) >= e.LimiarEvento) visivel = true;
                    partes.Add(e.Variacao is "diferenca" or "nivel"
                        ? $"{(v >= 0 ? "+" : "")}{v.ToString("0.##", CultureInfo.GetCultureInfo("pt-BR"))} ponto(s)"
                        : $"{(v >= 0 ? "+" : "")}{(v * 100).ToString("0.#", CultureInfo.GetCultureInfo("pt-BR"))}%");
                }
                if (efeitos.Count == 0) continue;
                r.Add(new Choque
                {
                    Id = $"exogena-{grupo.Key}-{mensal[i].Mes:yyyy-MM}",
                    Data = data,
                    Titulo = $"{grupo.Key}: {partes[0]} em {mensal[i].Mes.ToString("MMMM 'de' yyyy", CultureInfo.GetCultureInfo("pt-BR"))}",
                    Descricao = $"Variação real da série {grupo.Key} aplicada pelos vínculos do cenário (exogenas).",
                    Fonte = $"data/series/{grupo.Key}.json",
                    Efeitos = efeitos,
                    Oculto = !visivel,
                });
            }
        }
        return r;
    }
}
