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
        "ingerir" when opcoes.Sub == "noticias" => await ComandosDiarios.Noticias(opcoes),
        "ingerir" when opcoes.Sub == "series" => await ComandosDiarios.Series(opcoes),
        "exportar-series" => ComandosDiarios.ExportarSeries(opcoes),
        "ingerir" when opcoes.Sub == "pauta" => await ComandosDiarios.Pauta(opcoes),
        "ingerir" when opcoes.Sub == "proposicoes" => await ComandosDiarios.Proposicoes(opcoes),
        "ingerir" when opcoes.Sub == "temas" => await ComandosDiarios.Temas(opcoes),
        "ingerir" when opcoes.Sub == "parlamentares" => await ComandosDiarios.Parlamentares(opcoes),
        "ingerir" => await Comandos.Ingerir(opcoes),
        "catalogar" when opcoes.Sub == "choques" => await ComandosDiarios.CatalogarChoques(opcoes),
        "catalogar" when opcoes.Sub == "proposicoes" => await ComandosDiarios.CatalogarProposicoes(opcoes),
        "abertas" => ComandosDiarios.Abertas(opcoes),
        "calibrar" => ComandosDiarios.Calibrar(opcoes),
        "fotografar" => ComandosDiarios.Fotografar(opcoes),
        "auditar" => ComandosDiarios.Auditar(opcoes),
        "exportar-votacoes" => ComandosDiarios.ExportarVotacoes(opcoes),
        "exportar-parlamentares" => ComandosDiarios.ExportarParlamentares(opcoes),
        "candidatas" => Comandos.Candidatas(opcoes),
        "alinhamento" => Comandos.Alinhamento(opcoes),
        _ => Comandos.Ajuda(),
    };
}
catch (Exception ex) when (ex is InvalidOperationException or ArgumentException or FileNotFoundException or HttpRequestException or Plenario.Ingest.Ia.ModeloIaRecusou)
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
            else if (args[i].StartsWith("--") && i + 1 < args.Length && !args[i + 1].StartsWith("--")) valores[args[i][2..]] = args[++i];
            else if (args[i].StartsWith("--")) valores[args[i][2..]] = "true"; // flag sem valor, ex. --seco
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
                      Atualização incremental pelas APIs (uma ou duas chamadas por votação).
            ingerir   camara-ano --ano AAAA [--saida data/votacoes]
                      Carga do ano inteiro da Câmara pelos arquivos em lote (4 downloads).
            ingerir   mpv|decretos --ano AAAA [--saida data/atos]
            ingerir   ibge [--saida data/ibge/populacao-uf.yaml]
            ingerir   municipios [--minimo 50000] [--forcar] [--saida data/ibge/municipios.json]
            ingerir   noticias [--dias 2] [--fontes data/fontes/noticias.yaml] [--saida data/noticias]
                      Baixa os feeds das fontes da lista e grava um arquivo por dia.
                      Offline: --arquivo feed.xml --fonte <id> lê um feed salvo.
            ingerir   series [--fontes data/fontes/series.yaml] [--saida data/series]
                      Selic, dólar, Ibovespa, IPCA, desemprego, dívida, endividamento das famílias, violência.
            exportar-series [--saida out/series.json] [--anos 5]
            ingerir   pauta [--de AAAA-MM-DD] [--ate AAAA-MM-DD]
                      Pauta do Plenário da Câmara (padrão: 7 dias atrás até 14 dias à frente).
            ingerir   proposicoes [--de] [--ate] [--tipos PL,PLP,PEC,MPV,PDL]
                      Proposições apresentadas no período.
            catalogar choques [--dia AAAA-MM-DD | --janela 7 --max-dias 2] [--seco]
                      IA transforma as notícias de ontem, e dos dias ainda não lidos, em choques.
            catalogar proposicoes [--max 15] [--seco]
                      IA cataloga às cegas as proposições em pauta que ainda não têm modelo.
            ingerir   temas
                      Temas oficiais da Câmara nas proposições modeladas que ainda não têm (Tecnocracia por área).
            abertas   [--saida out/abertas.json] [--cenario <arquivo> para usar as pastas de dados dele]
                      O que o cidadão pode votar agora: em pauta e ainda não votado na Câmara.
            exportar-votacoes [--saida out/votacoes] [--cenario <arquivo>]
                      Índice das votações e o voto de cada parlamentar, um arquivo por mês, para o site.
            ingerir   parlamentares [--meses 2] [--sem-gastos] [--saida data/parlamentares] [--gastos data/gastos]
                      Deputados e senadores em exercício e os gastos da cota parlamentar (CEAP/CEAPS) dos últimos meses.
            exportar-parlamentares [--saida out/parlamentares] [--dias 90] [--hoje AAAA-MM-DD]
                      Atividade de cada parlamentar (votos, ausências, gastos) para quem segue e para as notificações.
            fotografar [--resultado out/base.json] [--saida data/projecoes]
                      Guarda a projeção do resultado (fim de cada mês, por sociedade) em <saida>/<cenario>/<hoje>.json.
            auditar   [--cenario cenarios/base.yaml] [--fotos data/projecoes] [--saida data/auditoria] [--sociedade indireta]
                      Confere as projeções guardadas contra o dado oficial: erro, viés e acerto da faixa por horizonte.
            candidatas [--raiz .] [--todas]
                      Proposições com votação de mérito no Plenário que ainda não têm arquivo de efeitos.
            alinhamento [--raiz .] [--bancada Governo]
                      Quanto cada partido segue a orientação de uma bancada nas votações de mérito.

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
        var motor = new Motor(cenario, dados, resolvido);
        var resultado = motor.Rodar();
        var saida = Path.Combine(raiz, a.Get("saida", "out"));
        Directory.CreateDirectory(saida);
        var destino = Path.Combine(saida, cenario.Id + ".json");
        File.WriteAllText(destino, JsonSerializer.Serialize(resultado, RepositorioDados.Json));
        // Material para o site montar outras sociedades (sem indentação: é grande e só máquina lê).
        var urnaOpc = new JsonSerializerOptions(RepositorioDados.Json) { WriteIndented = false };
        File.WriteAllText(Path.Combine(saida, cenario.Id + "-sociedades.json"), JsonSerializer.Serialize(motor.Urna, urnaOpc));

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

        if (a.Sub == "municipios")
        {
            // As estimativas saem uma vez por ano: sem --forcar, só baixa de novo se o arquivo tiver mais de 30 dias.
            var destino = a.Get("saida", "data/ibge/municipios.json");
            if (!a.Valores.ContainsKey("forcar") && File.Exists(destino))
            {
                using var velho = JsonDocument.Parse(File.ReadAllText(destino));
                if (velho.RootElement.TryGetProperty("coletado_em", out var c) && DateTime.TryParse(c.GetString(), out var quando)
                    && DateTime.UtcNow - quando < TimeSpan.FromDays(30))
                { Console.WriteLine($"municípios coletados em {quando:yyyy-MM-dd}; nada a fazer"); return 0; }
            }
            var minimo = long.Parse(a.Get("minimo", "50000"));
            var lista = await new IngestorIbge(http).Municipios(minimo);
            var doc = new
            {
                fonte = $"IBGE: Censo 2022 (SIDRA 4709, {IngestorIbge.UrlCensoMunicipios}) e estimativas anuais (SIDRA 6579, {IngestorIbge.UrlEstimativasMunicipios})",
                coletado_em = DateTime.UtcNow.ToString("yyyy-MM-dd"),
                minimo_habitantes = minimo,
                municipios = lista.Select(m => new { codigo = m.Codigo, nome = m.Nome, uf = m.Uf, censo_2022 = m.Censo2022, estimativas = m.Estimativas }),
            };
            Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(destino))!);
            File.WriteAllText(destino, JsonSerializer.Serialize(doc, new JsonSerializerOptions { WriteIndented = false, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping }));
            Console.WriteLine($"{lista.Count} municípios com {minimo:N0}+ habitantes → {destino}");
            return 0;
        }

        if (a.Sub is "mpv" or "decretos")
        {
            int anoAto = int.Parse(a.Exigir("ano"));
            var exec = new IngestorExecutivo(http);
            var atos = a.Sub == "mpv" ? await exec.MedidasProvisorias(anoAto) : await exec.Decretos(anoAto);
            var dirAtos = a.Get("saida", "data/atos");
            Gravar(Path.Combine(dirAtos, $"{a.Sub}-{anoAto}.json"), atos, x => x.Id, x => (x.Data, x.Id));
            return 0;
        }

        List<Votacao> votacoes;
        if (a.Sub == "camara-ano")
        {
            votacoes = await new IngestorCamaraAnual(http).Ano(int.Parse(a.Exigir("ano")));
        }
        else
        {
            var de = DateOnly.Parse(a.Exigir("de"));
            var ate = DateOnly.Parse(a.Exigir("ate"));
            votacoes = a.Sub switch
            {
                // Só detalha as votações novas e as dos últimos 2 dias (que a Câmara ainda pode corrigir);
                // --forcar baixa tudo de novo, para refazer as já gravadas (ex. depois de mudar o formato).
                "camara" => await new IngestorCamara(http).Votacoes(de, ate, default,
                    a.Valores.ContainsKey("forcar") ? null : IdsGravados(a.Get("saida", "data/votacoes"), "camara", de, ate), ate.AddDays(-2)),
                "senado" => await new IngestorSenado(http).Votacoes(de, ate),
                _ => throw new ArgumentException("use: ingerir camara|camara-ano|senado|mpv|decretos|ibge|municipios"),
            };
        }
        var dir = a.Get("saida", "data/votacoes");
        var casa = a.Sub == "camara-ano" ? "camara" : a.Sub;
        // Um arquivo por casa e mês. O que já estava gravado fica; o reingerido é atualizado pelo id.
        foreach (var mes in votacoes.GroupBy(v => v.Data.ToString("yyyy-MM")))
            Gravar(Path.Combine(dir, $"{casa}-{mes.Key}.json"), mes.ToList(), x => x.Id, x => (x.Data, x.Id));
        return 0;
    }

    /// <summary>Ids das votações já gravadas da casa nos meses de <paramref name="de"/> a <paramref name="ate"/>.</summary>
    static HashSet<string> IdsGravados(string dir, string casa, DateOnly de, DateOnly ate)
    {
        var ids = new HashSet<string>(StringComparer.Ordinal);
        for (var m = new DateOnly(de.Year, de.Month, 1); m <= ate; m = m.AddMonths(1))
        {
            var arq = Path.Combine(dir, $"{casa}-{m:yyyy-MM}.json");
            if (!File.Exists(arq)) continue;
            foreach (var v in JsonSerializer.Deserialize<List<Votacao>>(File.ReadAllText(arq), RepositorioDados.Json) ?? new()) ids.Add(v.Id);
        }
        return ids;
    }

    public static void Gravar<T>(string arquivo, List<T> novos, Func<T, string> id, Func<T, (DateOnly, string)> ordem)
    {
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(arquivo))!);
        var porId = File.Exists(arquivo)
            ? (JsonSerializer.Deserialize<List<T>>(File.ReadAllText(arquivo), RepositorioDados.Json) ?? new()).ToDictionary(id)
            : new Dictionary<string, T>();
        int antes = porId.Count;
        foreach (var n in novos) porId[id(n)] = n;
        var lista = porId.Values.OrderBy(x => ordem(x).Item1).ThenBy(x => ordem(x).Item2, StringComparer.Ordinal).ToList();
        File.WriteAllText(arquivo, JsonSerializer.Serialize(lista, RepositorioDados.Json));
        Console.WriteLine($"{porId.Count - antes,5} novos, {porId.Count,5} no total → {arquivo}");
    }

    public static int Candidatas(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var dados = RepositorioDados.Carregar(new Cenario { Id = "candidatas" }, raiz);
        var modeladas = dados.Proposicoes.Keys.ToHashSet();
        bool todas = a.Valores.ContainsKey("todas");
        var contagem = dados.Votacoes.Values
            .Where(v => todas || !v.Procedimental)
            .SelectMany(v => v.Proposicoes.Select(p => (p, v)))
            .Where(x => !modeladas.Contains(x.p))
            .GroupBy(x => x.p)
            .OrderByDescending(g => g.Count()).ThenBy(g => g.Key, StringComparer.Ordinal);
        foreach (var g in contagem)
        {
            var ultima = g.OrderBy(x => x.v.Data).Last().v;
            var gov = ultima.Orientacoes.TryGetValue("Governo", out var o) ? o : "-";
            Console.WriteLine($"{g.Key,-20} {g.Count(),3} votações  última {ultima.Data:yyyy-MM-dd} {(ultima.Aprovada == true ? "aprovada" : ultima.Aprovada == false ? "rejeitada" : "?"),-9} governo={gov,-9} {ultima.Id}");
        }
        return 0;
    }

    public static int Alinhamento(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var bancada = a.Get("bancada", "Governo");
        var dados = RepositorioDados.Carregar(new Cenario { Id = "alinhamento" }, raiz);
        // Método usado em estudos de governismo: só votações nominais de mérito com orientação explícita (sim/não);
        // ausência, abstenção e obstrução contam como não seguir. "Liberado" fica de fora.
        var porPartido = new Dictionary<string, (int segue, int total)>();
        int votacoesUsadas = 0;
        foreach (var v in dados.Votacoes.Values.Where(v => !v.Procedimental && v.Nominais.Count > 0))
        {
            if (!v.Orientacoes.TryGetValue(bancada, out var o) || o is not ("sim" or "nao")) continue;
            votacoesUsadas++;
            foreach (var n in v.Nominais.Where(n => n.Partido != null))
            {
                var (s, t) = porPartido.GetValueOrDefault(n.Partido!);
                porPartido[n.Partido!] = (s + (n.Voto == o ? 1 : 0), t + 1);
            }
        }
        Console.WriteLine($"{votacoesUsadas} votações de mérito com orientação de '{bancada}'");
        foreach (var (p, (s, t)) in porPartido.OrderByDescending(x => (double)x.Value.segue / x.Value.total))
            Console.WriteLine($"  {p,-14} {(double)s / t,6:P1}  ({t} votos)");
        return 0;
    }
}
