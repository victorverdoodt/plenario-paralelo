using Plenario.Core.Config;
using Plenario.Core.Modelo;
using Plenario.Core.Simulacao;
using Plenario.Core.Util;

namespace Plenario.Core.Decisao;

/// <summary>
/// Enquanto a plataforma não tem votos reais, os agentes votam sozinhos:
/// misturam afinidade ideológica com a proposição e o efeito esperado no próprio bem-estar, mais um ruído.
/// Também serve de linha de base para comparar com os votos reais dos usuários.
/// </summary>
public sealed class EleitoradoSintetico
{
    private readonly Cenario _cenario;
    private readonly IReadOnlyList<Agente> _agentes;
    private readonly ModeloBemEstar _bemEstar;
    private readonly double _pesoMedio;

    public EleitoradoSintetico(Cenario cenario, IReadOnlyList<Agente> agentes, ModeloBemEstar bemEstar)
    {
        _cenario = cenario;
        _agentes = agentes;
        _bemEstar = bemEstar;
        _pesoMedio = agentes.Average(a => a.Peso);
    }

    public List<Cedula> Votar(Proposicao p)
    {
        var cfg = _cenario.Eleitorado;
        var rng = Rng.Fluxo(_cenario.Semente, "voto:" + p.Id);
        var cedulas = new List<Cedula>();
        foreach (var a in _agentes)
        {
            // Sorteios sempre na mesma ordem, votando ou não, para mudar a participação não embaralhar o resto.
            double sorteioParticipa = rng.Proximo();
            double ruido = rng.Normal(0, cfg.Ruido);

            double chance = cfg.Participacao;
            foreach (var (attr, fatores) in cfg.ViesParticipacao)
                if (a.Atributo(attr) is { } v && fatores.TryGetValue(v, out var f)) chance *= f;
            if (sorteioParticipa >= Math.Min(1, chance)) continue;

            double afinidade = 0;
            foreach (var (eixo, pos) in p.Posicao)
                if (a.Continuos.TryGetValue("ideologia_" + eixo, out var ideol)) afinidade += ideol * pos;

            double interesse = Math.Tanh(_bemEstar.ImpactoEsperado(a, p.Efeitos) * 20);
            double inclinacao = (1 - cfg.PesoInteresse) * afinidade + cfg.PesoInteresse * interesse + ruido;

            var atributos = new Dictionary<string, string>(a.Categoricos) { ["uf"] = a.Uf, ["regiao"] = a.Regiao };
            cedulas.Add(new Cedula(inclinacao > 0 ? "sim" : "nao", a.Peso / _pesoMedio, atributos, a.Continuos, Agente: a.Id));
        }
        return cedulas;
    }

    public static List<Cedula> DeVotosReais(IEnumerable<VotoCidadao> votos) =>
        votos.Where(v => v.Quantidade > 0)
             .OrderBy(Chave, StringComparer.Ordinal)
             .Select(v => new Cedula(v.Voto, v.Quantidade, v.Atributos, v.Scores, OrigemCedula.Grupo)).ToList();

    private static string Chave(VotoCidadao v) =>
        v.Voto + "|" + string.Join(",", v.Atributos.OrderBy(x => x.Key, StringComparer.Ordinal).Select(x => x.Key + "=" + x.Value))
               + "|" + string.Join(",", v.Scores.OrderBy(x => x.Key, StringComparer.Ordinal).Select(x => x.Key + "=" + x.Value.ToString("R", System.Globalization.CultureInfo.InvariantCulture)));
}
