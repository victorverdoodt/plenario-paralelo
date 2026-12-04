using Plenario.Core.Config;
using Plenario.Core.Modelo;

namespace Plenario.Core.Simulacao;

/// <summary>Indicadores de uma sociedade e os efeitos agendados que ainda vão acontecer.</summary>
public sealed class EstadoSociedade
{
    private sealed record EfeitoAgendado(int Indice, int DiaInicio, int DiaFim, double PorDia, bool Persistente, string Origem);

    private readonly IReadOnlyList<IndicadorConfig> _cfg;
    private readonly List<EfeitoAgendado> _agenda = new();

    public double[] Valores { get; }
    public double[] Tendencias { get; }

    public EstadoSociedade(IReadOnlyList<IndicadorConfig> indicadores)
    {
        _cfg = indicadores;
        Valores = indicadores.Select(i => i.Inicial).ToArray();
        Tendencias = indicadores.Select(i => i.Tendencia ?? i.Inicial).ToArray();
    }

    public void Agendar(IEnumerable<Efeito> efeitos, int diaDecisao, Func<string, int> indice, string origem)
    {
        foreach (var e in efeitos)
        {
            int i = indice(e.Indicador);
            double total = e.Tipo == "relativo" ? e.Valor * _cfg[i].Inicial : e.Valor;
            int duracao = Math.Max(1, e.DuracaoDias);
            int inicio = diaDecisao + Math.Max(0, e.DefasagemDias);
            _agenda.Add(new EfeitoAgendado(i, inicio, inicio + duracao - 1, total / duracao, e.Persistente, origem));
        }
    }

    /// <summary>Avança um dia: aplica os efeitos ativos, depois a reversão à tendência, depois os limites.</summary>
    public void Avancar(int dia)
    {
        foreach (var e in _agenda)
        {
            if (dia < e.DiaInicio || dia > e.DiaFim) continue;
            Valores[e.Indice] += e.PorDia;
            if (e.Persistente) Tendencias[e.Indice] += e.PorDia;
        }
        _agenda.RemoveAll(e => e.DiaFim < dia);
        for (int i = 0; i < Valores.Length; i++)
        {
            Valores[i] += _cfg[i].Reversao * (Tendencias[i] - Valores[i]);
            Valores[i] = Math.Clamp(Valores[i], _cfg[i].Min, _cfg[i].Max);
        }
    }
}
