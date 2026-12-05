using System.Text.Json;
using Plenario.Core.Config;

namespace Plenario.Core.Modelo;

/// <summary>Lê do disco tudo o que a simulação consome. Arquivos são lidos em ordem de nome, para a ordem ser estável.</summary>
public sealed class RepositorioDados
{
    public static readonly JsonSerializerOptions Json = new(JsonSerializerDefaults.Web) { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public IReadOnlyDictionary<string, long> PopulacaoUf { get; private init; } = new Dictionary<string, long>();
    public IReadOnlyDictionary<string, Proposicao> Proposicoes { get; private init; } = new Dictionary<string, Proposicao>();
    public IReadOnlyDictionary<string, Votacao> Votacoes { get; private init; } = new Dictionary<string, Votacao>();
    public IReadOnlyDictionary<string, AtoExecutivo> Atos { get; private init; } = new Dictionary<string, AtoExecutivo>();
    public IReadOnlyList<Choque> Choques { get; private init; } = Array.Empty<Choque>();
    public IReadOnlyDictionary<string, List<VotoCidadao>> VotosCidadaos { get; private init; } = new Dictionary<string, List<VotoCidadao>>();
    /// <summary>Tema oficial da Câmara → áreas especialistas (config/tecnocracia.yaml).</summary>
    public IReadOnlyDictionary<string, List<string>> AreasPorTema { get; private init; } = new Dictionary<string, List<string>>();
    /// <summary>Arquivos lidos, para o hash de reprodutibilidade.</summary>
    public IReadOnlyList<string> ArquivosLidos { get; private init; } = Array.Empty<string>();

    public static RepositorioDados Carregar(Cenario cenario, string raiz)
    {
        var lidos = new List<string>();
        string Abs(string rel) => Path.GetFullPath(Path.Combine(raiz, rel));

        IEnumerable<string> Arquivos(string dir, params string[] padroes)
        {
            var d = Abs(dir);
            if (!Directory.Exists(d)) return Enumerable.Empty<string>();
            var r = padroes.SelectMany(p => Directory.EnumerateFiles(d, p, SearchOption.AllDirectories))
                .OrderBy(x => x, StringComparer.Ordinal).ToList();
            lidos.AddRange(r);
            return r;
        }

        var ufArq = Abs(cenario.Populacao.Ufs);
        lidos.Add(ufArq);
        var ufDoc = CarregadorCenario.Yaml.Deserialize<PopulacaoUfArquivo>(File.ReadAllText(ufArq));

        var proposicoes = new Dictionary<string, Proposicao>();
        foreach (var f in Arquivos(cenario.Dados.Proposicoes, "*.yaml", "*.yml"))
        {
            var p = CarregadorCenario.Yaml.Deserialize<Proposicao>(File.ReadAllText(f));
            if (!proposicoes.TryAdd(p.Id, p)) throw new InvalidOperationException($"Proposição duplicada: {p.Id} ({f})");
        }

        var votacoes = new Dictionary<string, Votacao>();
        foreach (var f in Arquivos(cenario.Dados.Votacoes, "*.json"))
            foreach (var v in JsonSerializer.Deserialize<List<Votacao>>(File.ReadAllText(f), Json) ?? new())
                votacoes[v.Id] = v;

        var atos = new Dictionary<string, AtoExecutivo>();
        foreach (var f in Arquivos(cenario.Dados.Atos, "*.json"))
            foreach (var at in JsonSerializer.Deserialize<List<AtoExecutivo>>(File.ReadAllText(f), Json) ?? new())
                atos[at.Id] = at;

        // Proposição catalogada sem lista de votações: liga sozinha às votações de mérito reais.
        foreach (var p in proposicoes.Values.Where(p => p.Votacoes.Count == 0 && p.Atos.Count == 0))
            p.Votacoes = Pauta.VotacoesDecisivas(p.Id, votacoes.Values);

        var choques = new List<Choque>();
        foreach (var f in Arquivos(cenario.Dados.Choques, "*.yaml", "*.yml"))
            choques.Add(CarregadorCenario.Yaml.Deserialize<Choque>(File.ReadAllText(f)));

        var series = new Dictionary<string, List<PontoReal>>();
        foreach (var id in cenario.Exogenas.Select(e => e.Serie).Distinct().OrderBy(x => x, StringComparer.Ordinal))
        {
            var arq = Abs(Path.Combine(cenario.Dados.Series, id + ".json"));
            if (!File.Exists(arq)) continue;
            lidos.Add(arq);
            series[id] = JsonSerializer.Deserialize<List<PontoReal>>(File.ReadAllText(arq), Json) ?? new();
        }
        choques.AddRange(Exogenas.Gerar(cenario.Exogenas, series, cenario.Inicio, cenario.Fim));

        var votosCid = new Dictionary<string, List<VotoCidadao>>();
        foreach (var f in Arquivos(cenario.Dados.VotosCidadaos, "*.json"))
            votosCid[Path.GetFileNameWithoutExtension(f)] =
                JsonSerializer.Deserialize<List<VotoCidadao>>(File.ReadAllText(f), Json) ?? new();

        var areasPorTema = new Dictionary<string, List<string>>();
        var tecArq = Abs(cenario.Dados.Tecnocracia);
        if (File.Exists(tecArq))
        {
            lidos.Add(tecArq);
            areasPorTema = CarregadorCenario.Yaml.Deserialize<TecnocraciaArquivo>(File.ReadAllText(tecArq)).Temas;
        }

        return new RepositorioDados
        {
            AreasPorTema = areasPorTema,
            PopulacaoUf = ufDoc.Ufs,
            Proposicoes = proposicoes,
            Votacoes = votacoes,
            Atos = atos,
            Choques = choques.OrderBy(c => c.Data).ThenBy(c => c.Id, StringComparer.Ordinal).ToList(),
            VotosCidadaos = votosCid,
            ArquivosLidos = lidos,
        };
    }

    public sealed class TecnocraciaArquivo
    {
        public Dictionary<string, string> Areas { get; set; } = new();
        public Dictionary<string, List<string>> Temas { get; set; } = new();
    }

    public sealed class PopulacaoUfArquivo
    {
        public string? Fonte { get; set; }
        public Dictionary<string, long> Ufs { get; set; } = new();
    }
}
