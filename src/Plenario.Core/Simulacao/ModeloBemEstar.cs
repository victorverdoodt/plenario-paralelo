using Plenario.Core.Config;
using Plenario.Core.Modelo;

namespace Plenario.Core.Simulacao;

/// <summary>
/// Bem-estar de um agente = soma, em cada indicador, de peso × sentido × variação relativa ao valor inicial.
/// Os pesos vêm do cenário e podem mudar por grupo (ex.: inflação pesa mais para o quintil de renda mais baixo).
/// Zero significa "igual ao começo da simulação".
/// </summary>
public sealed class ModeloBemEstar
{
    private readonly IReadOnlyList<IndicadorConfig> _indicadores;
    private readonly Dictionary<string, int> _indice;
    private readonly double[] _escala;
    private readonly double[][] _pesosPorAgente;

    public ModeloBemEstar(Cenario cenario, IReadOnlyList<Agente> agentes)
    {
        _indicadores = cenario.Indicadores;
        _indice = _indicadores.Select((x, i) => (x.Id, i)).ToDictionary(t => t.Id, t => t.i);
        _escala = _indicadores.Select(x => Math.Abs(x.Inicial) < 1e-9 ? 1 : Math.Abs(x.Inicial)).ToArray();
        _pesosPorAgente = new double[agentes.Count][];
        for (int a = 0; a < agentes.Count; a++)
        {
            var pesos = new double[_indicadores.Count];
            foreach (var (ind, w) in cenario.BemEstar.Pesos)
                if (_indice.TryGetValue(ind, out var i)) pesos[i] += w;
            foreach (var (attr, porCat) in cenario.BemEstar.PorGrupo)
                if (agentes[a].Atributo(attr) is { } v && porCat.TryGetValue(v, out var extra))
                    foreach (var (ind, w) in extra)
                        if (_indice.TryGetValue(ind, out var i)) pesos[i] += w;
            for (int i = 0; i < pesos.Length; i++) pesos[i] *= _indicadores[i].Sentido;
            _pesosPorAgente[agentes[a].Id] = pesos;
        }
    }

    public int Indice(string indicador) =>
        _indice.TryGetValue(indicador, out var i) ? i : throw new KeyNotFoundException($"Indicador desconhecido: {indicador}");

    public double BemEstar(Agente a, double[] valores)
    {
        var p = _pesosPorAgente[a.Id];
        double s = 0;
        for (int i = 0; i < p.Length; i++)
            s += p[i] * (valores[i] - _indicadores[i].Inicial) / _escala[i];
        return s;
    }

    /// <summary>
    /// Pesos médios de um grupo (pelo peso populacional), já com sentido e escala: o bem-estar do grupo é
    /// a soma de peso[i] × (valor[i] − inicial[i]). Serve para o site recalcular sem os agentes.
    /// </summary>
    public double[] PesosMedios(IEnumerable<Agente> grupo)
    {
        var r = new double[_indicadores.Count];
        double total = 0;
        foreach (var a in grupo)
        {
            var p = _pesosPorAgente[a.Id];
            for (int i = 0; i < r.Length; i++) r[i] += a.Peso * p[i] / _escala[i];
            total += a.Peso;
        }
        for (int i = 0; i < r.Length; i++) r[i] = total == 0 ? 0 : r[i] / total;
        return r;
    }

    /// <summary>Quanto o bem-estar do agente mudaria se todos os efeitos acontecessem por inteiro.</summary>
    public double ImpactoEsperado(Agente a, IEnumerable<Efeito> efeitos)
    {
        var p = _pesosPorAgente[a.Id];
        double s = 0;
        foreach (var e in efeitos)
        {
            if (!_indice.TryGetValue(e.Indicador, out var i)) continue;
            double delta = e.Tipo == "relativo" ? e.Valor * _indicadores[i].Inicial : e.Valor;
            s += p[i] * delta / _escala[i];
        }
        return s;
    }
}
