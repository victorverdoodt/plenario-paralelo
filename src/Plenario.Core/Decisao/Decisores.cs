using Plenario.Core.Config;
using Plenario.Core.Modelo;

namespace Plenario.Core.Decisao;

/// <summary>Um voto pronto para ser contado, com o peso de representação (1 para voto real).</summary>
public enum OrigemCedula { Agente, Grupo }

/// <summary>
/// Um voto pronto para ser contado. Representacao é quantas pessoas ele vale antes do peso por score:
/// para um agente sintético, o peso populacional relativo; para um grupo da plataforma, o tamanho do grupo.
/// </summary>
public sealed record Cedula(string Voto, double Representacao, IReadOnlyDictionary<string, string> Atributos,
    IReadOnlyDictionary<string, double> Scores, OrigemCedula Origem = OrigemCedula.Agente, int Agente = -1, int Pessoas = 0);

public sealed record ResultadoDecisao(
    bool Aprovada,
    double PesoSim,
    double PesoNao,
    int Participantes,
    string Origem)
{
    public double ProporcaoSim => PesoSim + PesoNao == 0 ? 0 : PesoSim / (PesoSim + PesoNao);
}

public static class Decisor
{
    /// <summary>Democracia indireta: a proposição passa se todas as votações reais que a decidem aprovaram.</summary>
    public static ResultadoDecisao Indireta(IReadOnlyList<Votacao> votacoes)
    {
        bool aprovada = votacoes.Count > 0 && votacoes.All(v => v.Aprovada == true);
        var ultima = votacoes[^1];
        return new ResultadoDecisao(aprovada, ultima.Placar.Sim, ultima.Placar.Nao,
            ultima.Placar.Sim + ultima.Placar.Nao + ultima.Placar.Abstencao, "votacao-real");
    }

    /// <summary>Democracia direta, com ou sem peso: soma os votos de sim e não e compara com o quórum.</summary>
    public static ResultadoDecisao Direta(SociedadeConfig soc, IReadOnlyList<Cedula> cedulas,
        IReadOnlyDictionary<string, double>? composicaoPopulacao, string origem)
    {
        var fatorEstrato = soc.PosEstratificacao.Count > 0 && composicaoPopulacao != null
            ? FatoresPosEstratificacao(soc.PosEstratificacao, cedulas, composicaoPopulacao)
            : null;

        double sim = 0, nao = 0;
        int participantes = 0;
        foreach (var c in cedulas)
        {
            if (c.Voto is not ("sim" or "nao")) continue;
            participantes += c.Origem == OrigemCedula.Grupo ? (c.Pessoas > 0 ? c.Pessoas : (int)c.Representacao) : 1;
            double peso = c.Representacao;
            if (soc.Metodo == MetodoDecisao.Ponderada) peso *= PesoDoVoto(soc.Peso!, c.Scores);
            if (fatorEstrato != null) peso *= fatorEstrato[Estrato(soc.PosEstratificacao, c.Atributos)];
            if (c.Voto == "sim") sim += peso; else nao += peso;
        }
        bool aprovada = sim + nao > 0 && sim / (sim + nao) > soc.Quorum;
        return new ResultadoDecisao(aprovada, sim, nao, participantes, origem);
    }

    /// <summary>peso = clamp(base + soma(coeficiente × score), min, max). Scores ausentes contam como 0.</summary>
    public static double PesoDoVoto(PesoConfig cfg, IReadOnlyDictionary<string, double> scores)
    {
        double p = cfg.Base;
        foreach (var (nome, coef) in cfg.Termos)
            p += coef * (scores.TryGetValue(nome, out var s) ? s : 0);
        return Math.Clamp(p, cfg.Min, cfg.Max);
    }

    public static string Estrato(IReadOnlyList<string> atributos, IReadOnlyDictionary<string, string> valores) =>
        string.Join("|", atributos.Select(a => valores.TryGetValue(a, out var v) ? v : "?"));

    /// <summary>
    /// Fator de cada estrato = participação na população ÷ participação entre quem votou.
    /// Estratos sem nenhum votante ficam sem voz (não há como inventar votos).
    /// </summary>
    public static Dictionary<string, double> FatoresPosEstratificacao(IReadOnlyList<string> atributos,
        IReadOnlyList<Cedula> cedulas, IReadOnlyDictionary<string, double> composicaoPopulacao)
    {
        var amostra = new Dictionary<string, double>();
        double total = 0;
        foreach (var c in cedulas.Where(c => c.Voto is "sim" or "nao"))
        {
            var e = Estrato(atributos, c.Atributos);
            amostra[e] = amostra.GetValueOrDefault(e) + c.Representacao;
            total += c.Representacao;
        }
        var fatores = new Dictionary<string, double>();
        foreach (var (e, peso) in amostra)
        {
            double pop = composicaoPopulacao.GetValueOrDefault(e);
            fatores[e] = pop == 0 ? 0 : pop / (peso / total);
        }
        return fatores;
    }

    /// <summary>Participação de cada estrato na população de agentes (pelo peso populacional).</summary>
    public static Dictionary<string, double> Composicao(IReadOnlyList<string> atributos, IReadOnlyList<Agente> agentes)
    {
        var r = new Dictionary<string, double>();
        double total = 0;
        foreach (var a in agentes)
        {
            var e = string.Join("|", atributos.Select(x => a.Atributo(x) ?? "?"));
            r[e] = r.GetValueOrDefault(e) + a.Peso;
            total += a.Peso;
        }
        foreach (var k in r.Keys.ToList()) r[k] /= total;
        return r;
    }
}
