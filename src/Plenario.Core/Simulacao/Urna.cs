using Plenario.Core.Config;
using Plenario.Core.Decisao;
using Plenario.Core.Modelo;

namespace Plenario.Core.Simulacao;

/// <summary>
/// Tudo o que o site precisa para recalcular, no navegador, uma sociedade com outras regras ("e se só o grupo X
/// decidisse?"): os agentes sintéticos (atributos e scores, nenhum dado de pessoa real), as cédulas de cada
/// proposição, os efeitos das leis, a trajetória sem nenhuma lei e os pesos de bem-estar por grupo.
/// Como a dinâmica dos indicadores é linear, trajetória = base sem leis + resposta de cada lei aprovada.
/// Votos reais da plataforma entram só como grupos já agregados (ADR-4).
/// </summary>
public sealed class Urna
{
    public string Cenario { get; set; } = "";
    public DateOnly Inicio { get; set; }
    public DateOnly Fim { get; set; }
    public int IntervaloDias { get; set; }
    public List<string> Atributos { get; set; } = new();
    /// <summary>Por atributo: a lista de valores possíveis; Codigos[attr][agente] é a posição nessa lista.</summary>
    public Dictionary<string, List<string>> Valores { get; set; } = new();
    public Dictionary<string, int[]> Codigos { get; set; } = new();
    /// <summary>Ideologias (−1 a 1) e scores (0 a 1) de cada agente, com 3 casas.</summary>
    public Dictionary<string, double[]> Continuos { get; set; } = new();
    /// <summary>Peso populacional relativo de cada agente (1 = média).</summary>
    public double[] Representacao { get; set; } = Array.Empty<double>();
    public List<IndicadorUrna> Indicadores { get; set; } = new();
    /// <summary>Grupo ("brasil", "regiao:NE"...) → peso de cada indicador no bem-estar do grupo.</summary>
    public Dictionary<string, double[]> PesosBemEstar { get; set; } = new();
    /// <summary>Indicadores sem nenhuma lei, nos mesmos dias da série do resultado.</summary>
    public List<PontoBase> Base { get; set; } = new();
    public List<PropUrna> Proposicoes { get; set; } = new();
    /// <summary>As sociedades diretas do cenário, como regras que o site sabe reproduzir (atalhos do painel).</summary>
    public List<RegraUrna> Regras { get; set; } = new();
}

public sealed record RegraUrna(string Id, string Nome, string Metodo, double Quorum, IReadOnlyList<string> PosEstratificacao, PesoConfig? Peso);

public sealed record IndicadorUrna(string Id, double Inicial, double Reversao, double Min, double Max);

public sealed record PontoBase(DateOnly Data, int Dia, double[] Valores);

public sealed class PropUrna
{
    public string Id { get; set; } = "";
    public string Titulo { get; set; } = "";
    public DateOnly Data { get; set; }
    public int Dia { get; set; }
    /// <summary>O que o Congresso real (ou o ato do Executivo) decidiu.</summary>
    public bool Indireta { get; set; }
    public string Origem { get; set; } = "";
    /// <summary>Agentes que votaram sim e não (índices em Codigos/Continuos).</summary>
    public List<int> Sim { get; set; } = new();
    public List<int> Nao { get; set; } = new();
    /// <summary>Votos reais da plataforma, já em grupos.</summary>
    public List<GrupoUrna> Grupos { get; set; } = new();
    public List<EfeitoUrna> Efeitos { get; set; } = new();
    /// <summary>Áreas especialistas nos temas oficiais da proposição (Tecnocracia por área); vazio = nenhuma.</summary>
    public List<string> Areas { get; set; } = new();
}

public sealed record GrupoUrna(string Voto, double Quantidade, IReadOnlyDictionary<string, string> Atributos, IReadOnlyDictionary<string, double> Scores);

/// <summary>Efeito já em unidades do indicador (relativo convertido), com o índice do indicador.</summary>
public sealed record EfeitoUrna(int Indicador, double Total, int DefasagemDias, int DuracaoDias, bool Persistente);

public static class MontadorUrna
{
    public static readonly string[] AtributosPadrao = { "regiao", "renda_quintil", "faixa_etaria", "escolaridade", "area" };

    public static Urna Iniciar(Cenario c, IReadOnlyList<Agente> agentes, ModeloBemEstar bem, IEnumerable<string> gruposBemEstar,
        Func<string, IEnumerable<Agente>> membros)
    {
        var u = new Urna
        {
            Cenario = c.Id, Inicio = c.Inicio, Fim = c.Fim, IntervaloDias = Math.Max(1, c.Saida.IntervaloDias),
            Indicadores = c.Indicadores.Select(i => new IndicadorUrna(i.Id, i.Inicial, i.Reversao,
                double.IsNegativeInfinity(i.Min) ? -1e300 : i.Min, double.IsPositiveInfinity(i.Max) ? 1e300 : i.Max)).ToList(),
        };
        foreach (var attr in AtributosPadrao)
        {
            var valores = agentes.Select(a => a.Atributo(attr) ?? "?").Distinct().OrderBy(x => x, StringComparer.Ordinal).ToList();
            var pos = valores.Select((v, i) => (v, i)).ToDictionary(t => t.v, t => t.i);
            u.Atributos.Add(attr);
            u.Valores[attr] = valores;
            u.Codigos[attr] = agentes.Select(a => pos[a.Atributo(attr) ?? "?"]).ToArray();
        }
        foreach (var k in agentes.SelectMany(a => a.Continuos.Keys).Distinct().OrderBy(x => x, StringComparer.Ordinal))
            u.Continuos[k] = agentes.Select(a => Math.Round(a.Continuos.GetValueOrDefault(k), 3)).ToArray();
        double medio = agentes.Average(a => a.Peso);
        u.Representacao = agentes.Select(a => Math.Round(a.Peso / medio, 6)).ToArray();
        u.Regras = c.Sociedades.Where(s => s.Ativa && s.Metodo != MetodoDecisao.Indireta)
            .Select(s => new RegraUrna(s.Id, s.Nome, s.Metodo.ToString().ToLowerInvariant(), s.Quorum, s.PosEstratificacao,
                s.Peso is null ? null : new PesoConfig { Base = s.Peso.Base, Termos = s.Peso.Termos, Min = Math.Max(s.Peso.Min, -1e300), Max = Math.Min(s.Peso.Max, 1e300) })).ToList();
        foreach (var g in gruposBemEstar)
            u.PesosBemEstar[g] = bem.PesosMedios(membros(g)).Select(x => Math.Round(x, 9)).ToArray();
        return u;
    }

    public static PropUrna Proposicao(Cenario c, Proposicao p, DateOnly data, int dia, bool indireta, string origem, IReadOnlyList<Cedula> cedulas,
        IReadOnlyDictionary<string, List<string>>? areasPorTema = null)
    {
        var r = new PropUrna { Id = p.Id, Titulo = p.Titulo, Data = data, Dia = dia, Indireta = indireta, Origem = origem };
        if (areasPorTema != null)
            r.Areas = p.Temas.SelectMany(t => areasPorTema.TryGetValue(t, out var a) ? a : new List<string>())
                .Distinct().OrderBy(x => x, StringComparer.Ordinal).ToList();
        foreach (var ce in cedulas)
        {
            if (ce.Origem == OrigemCedula.Grupo) { r.Grupos.Add(new GrupoUrna(ce.Voto, ce.Representacao, ce.Atributos, ce.Scores)); continue; }
            if (ce.Voto == "sim") r.Sim.Add(ce.Agente); else if (ce.Voto == "nao") r.Nao.Add(ce.Agente);
        }
        foreach (var e in p.Efeitos)
        {
            int i = c.Indicadores.FindIndex(x => x.Id == e.Indicador);
            if (i < 0) continue;
            double total = e.Tipo == "relativo" ? e.Valor * c.Indicadores[i].Inicial : e.Valor;
            r.Efeitos.Add(new EfeitoUrna(i, total, Math.Max(0, e.DefasagemDias), Math.Max(1, e.DuracaoDias), e.Persistente));
        }
        return r;
    }
}
