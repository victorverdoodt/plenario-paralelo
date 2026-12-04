using Plenario.Core.Config;
using Plenario.Core.Util;

namespace Plenario.Core.Modelo;

/// <summary>
/// Gera a população sintética: os agentes são distribuídos pelas UFs na proporção do Censo,
/// e os atributos são sorteados das distribuições do cenário. Mesma semente, mesma população.
/// </summary>
public static class GeradorPopulacao
{
    public static List<Agente> Gerar(Cenario cenario, IReadOnlyDictionary<string, long> populacaoUf)
    {
        var cfg = cenario.Populacao;
        var rng = Rng.Fluxo(cenario.Semente, "populacao");
        long total = populacaoUf.Values.Sum();
        var ufs = populacaoUf.OrderBy(kv => kv.Key, StringComparer.Ordinal).ToList();

        // Cotas por UF pelo método do maior resto, para a soma dar exatamente o número de agentes.
        var cotas = ufs.Select(kv => (double)kv.Value / total * cfg.Agentes).ToList();
        var inteiros = cotas.Select(c => (int)Math.Floor(c)).ToArray();
        int faltam = cfg.Agentes - inteiros.Sum();
        foreach (var i in cotas.Select((c, i) => (resto: c - Math.Floor(c), i))
                     .OrderByDescending(x => x.resto).ThenBy(x => x.i).Take(faltam).Select(x => x.i))
            inteiros[i]++;

        var agentes = new List<Agente>(cfg.Agentes);
        int id = 0;
        for (int u = 0; u < ufs.Count; u++)
        {
            var (uf, pop) = ufs[u];
            if (inteiros[u] == 0) continue;
            var regiao = Regioes.PorUf.TryGetValue(uf, out var r) ? r : "?";
            double peso = (double)pop / inteiros[u];
            for (int k = 0; k < inteiros[u]; k++)
            {
                var cat = new Dictionary<string, string>();
                foreach (var (nome, attr) in cfg.Categoricos.OrderBy(x => x.Key, StringComparer.Ordinal))
                {
                    var dist = attr.PorRegiao.TryGetValue(regiao, out var dr) ? dr : attr.Distribuicao;
                    var chaves = dist.Keys.OrderBy(x => x, StringComparer.Ordinal).ToList();
                    cat[nome] = chaves[rng.Escolher(chaves.Select(c => dist[c]).ToList())];
                }
                var cont = new Dictionary<string, double>();
                foreach (var (nome, attr) in cfg.Continuos.OrderBy(x => x.Key, StringComparer.Ordinal))
                {
                    double media = attr.Media;
                    foreach (var (attrNome, porCat) in attr.Ajustes)
                    {
                        var valorAttr = attrNome == "regiao" ? regiao : attrNome == "uf" ? uf
                                      : cat.TryGetValue(attrNome, out var vc) ? vc : null;
                        if (valorAttr != null && porCat.TryGetValue(valorAttr, out var delta)) media += delta;
                    }
                    cont[nome] = Math.Clamp(rng.Normal(media, attr.Desvio), attr.Min, attr.Max);
                }
                agentes.Add(new Agente { Id = id++, Uf = uf, Regiao = regiao, Peso = peso, Categoricos = cat, Continuos = cont });
            }
        }
        return agentes;
    }
}
