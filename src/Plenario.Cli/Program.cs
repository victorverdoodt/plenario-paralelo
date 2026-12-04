using System.Text;
using System.Text.Json;
using Plenario.Core.Config;
using Plenario.Core.Modelo;
using Plenario.Core.Simulacao;
using Plenario.Ingest;

Console.OutputEncoding = Encoding.UTF8;
var opcoes = Argumentos.Ler(args);

try
{
    return opcoes.Comando switch
    {
        "simular" => Comandos.Simular(opcoes),
        "cenario" => Comandos.MostrarCenario(opcoes),
        "ingerir" => await Comandos.Ingerir(opcoes),
        "candidatas" => Comandos.Candidatas(opcoes),
        _ => Comandos.Ajuda(),
    };
}
catch (Exception ex) when (ex is InvalidOperationException or ArgumentException or FileNotFoundException or HttpRequestException)
{
    Console.Error.WriteLine("erro: " + ex.Message);
    return 1;
}

sealed record Argumentos(string Comando, string? Sub, Dictionary<string, string> Valores, List<string> Sets)
{
    public static Argumentos Ler(string[] args)
    {
        var valores = new Dictionary<string, string>();
        var sets = new List<string>();
        var posicionais = new List<string>();
        for (int i = 0; i < args.Length; i++)
        {
            if (args[i] == "--set" && i + 1 < args.Length) sets.Add(args[++i]);
            else if (args[i].StartsWith("--") && i + 1 < args.Length) valores[args[i][2..]] = args[++i];
            else posicionais.Add(args[i]);
        }
        return new Argumentos(posicionais.ElementAtOrDefault(0) ?? "", posicionais.ElementAtOrDefault(1), valores, sets);
    }

    public string Get(string nome, string padrao) => Valores.TryGetValue(nome, out var v) ? v : padrao;
    public string Exigir(string nome) => Valores.TryGetValue(nome, out var v) ? v : throw new ArgumentException($"falta --{nome}");
}

static class Comandos
{
    public static int Ajuda()
    {
        Console.WriteLine("""
            plenario: simulação de democracia indireta, direta e direta ponderada no Brasil

            simular   --cenario <arquivo.yaml> [--set caminho=valor ...] [--saida out] [--raiz .]
                      Roda o cenário e grava <saida>/<id-do-cenario>.json.
            cenario   --cenario <arquivo.yaml> [--set caminho=valor ...]
                      Mostra o cenário com a herança e as sobrescritas aplicadas.
            ingerir   camara|senado --de AAAA-MM-DD --ate AAAA-MM-DD [--saida data/votacoes]
            ingerir   ibge [--saida data/ibge/populacao-uf.yaml]
            candidatas [--raiz .]
                      Lista proposições votadas que ainda não têm arquivo de efeitos em data/proposicoes.

            Exemplo de sobrescrita: --set sociedades.ponderada.peso.termos.score_raciocinio=2
            """);
        return 0;
    }

    public static int Simular(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var arquivo = a.Exigir("cenario");
        var cenario = CarregadorCenario.Carregar(arquivo, a.Sets);
        var resolvido = CarregadorCenario.Resolver(arquivo, a.Sets);
        var dados = RepositorioDados.Carregar(cenario, raiz);
        var relogio = System.Diagnostics.Stopwatch.StartNew();
        var resultado = new Motor(cenario, dados, resolvido).Rodar();
        var saida = Path.Combine(raiz, a.Get("saida", "out"));
        Directory.CreateDirectory(saida);
        var destino = Path.Combine(saida, cenario.Id + ".json");
        File.WriteAllText(destino, JsonSerializer.Serialize(resultado, RepositorioDados.Json));

        Console.WriteLine($"cenário {cenario.Id}: {resultado.Agentes} agentes, {resultado.Decisoes.Count} decisões, {relogio.ElapsedMilliseconds} ms");
        Console.WriteLine($"hash da entrada: {resultado.HashEntrada}");
        foreach (var d in resultado.Decisoes)
            Console.WriteLine($"  {d.Data:yyyy-MM-dd} {d.Proposicao,-18} " +
                string.Join("  ", d.PorSociedade.Select(kv => $"{kv.Key}={(kv.Value.Aprovada ? "aprova" : "rejeita")}({kv.Value.ProporcaoSim:P0})")));
        foreach (var p in resultado.Pendencias) Console.WriteLine($"  pendente {p.Proposicao}: {p.Motivo}");
        foreach (var s in resultado.Sociedades)
            Console.WriteLine($"  bem-estar final {s.Id,-22} {s.Serie[^1].BemEstar["brasil"]:+0.0000;-0.0000}");
        Console.WriteLine($"gravado em {Path.GetRelativePath(raiz, destino)}");
        return 0;
    }

    public static int MostrarCenario(Argumentos a)
    {
        CarregadorCenario.Carregar(a.Exigir("cenario"), a.Sets); // valida
        Console.Write(CarregadorCenario.Resolver(a.Exigir("cenario"), a.Sets));
        return 0;
    }

    public static async Task<int> Ingerir(Argumentos a)
    {
        var http = new ClienteHttp();
        if (a.Sub == "ibge")
        {
            var pop = await new IngestorIbge(http).PopulacaoPorUf();
            var destino = a.Get("saida", "data/ibge/populacao-uf.yaml");
            var sb = new StringBuilder();
            sb.AppendLine($"fonte: IBGE, Censo 2022, SIDRA tabela 4709 variável 93 ({IngestorIbge.UrlPopulacaoUf})");
            sb.AppendLine("ufs:");
            foreach (var (uf, n) in pop) sb.AppendLine($"  {uf}: {n}");
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(destino))!);
            File.WriteAllText(destino, sb.ToString());
            Console.WriteLine($"{pop.Count} UFs, {pop.Values.Sum():N0} pessoas → {destino}");
            return 0;
        }

        var de = DateOnly.Parse(a.Exigir("de"));
        var ate = DateOnly.Parse(a.Exigir("ate"));
        List<Votacao> votacoes = a.Sub switch
        {
            "camara" => await new IngestorCamara(http).Votacoes(de, ate),
            "senado" => await new IngestorSenado(http).Votacoes(de, ate),
            _ => throw new ArgumentException("use: ingerir camara|senado|ibge"),
        };
        var dir = a.Get("saida", "data/votacoes");
        Directory.CreateDirectory(dir);
        // Um arquivo por casa e mês. Votações já gravadas são mantidas; as reingeridas são atualizadas pelo id.
        foreach (var mes in votacoes.GroupBy(v => v.Data.ToString("yyyy-MM")))
        {
            var arq = Path.Combine(dir, $"{a.Sub}-{mes.Key}.json");
            var porId = File.Exists(arq)
                ? (JsonSerializer.Deserialize<List<Votacao>>(File.ReadAllText(arq), RepositorioDados.Json) ?? new()).ToDictionary(v => v.Id)
                : new Dictionary<string, Votacao>();
            int antes = porId.Count;
            foreach (var v in mes) porId[v.Id] = v;
            File.WriteAllText(arq, JsonSerializer.Serialize(porId.Values.OrderBy(v => v.Data).ThenBy(v => v.Id, StringComparer.Ordinal).ToList(), RepositorioDados.Json));
            Console.WriteLine($"{porId.Count - antes,4} novas, {porId.Count,4} no total → {arq}");
        }
        return 0;
    }

    public static int Candidatas(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var cenario = new Cenario { Id = "candidatas" };
        var dados = RepositorioDados.Carregar(cenario, raiz);
        var modeladas = dados.Proposicoes.Keys.ToHashSet();
        var contagem = dados.Votacoes.Values
            .SelectMany(v => v.Proposicoes.Select(p => (p, v)))
            .Where(x => !modeladas.Contains(x.p))
            .GroupBy(x => x.p)
            .OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal);
        foreach (var g in contagem)
            Console.WriteLine($"{g.Key,-20} {g.Count(),3} votações  última {g.Max(x => x.v.Data):yyyy-MM-dd}  {string.Join(", ", g.Select(x => x.v.Id).Distinct().Take(4))}");
        return 0;
    }
}
