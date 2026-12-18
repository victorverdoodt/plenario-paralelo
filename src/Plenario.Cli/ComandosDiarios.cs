using System.Text.Json;
using Plenario.Core.Config;
using Plenario.Core.Modelo;
using Plenario.Core.Simulacao;
using Plenario.Ingest;
using Plenario.Ingest.Ia;

/// <summary>Coleta e catalogação diárias: notícias, pauta da Câmara, proposições novas e o que o cidadão pode votar.</summary>
static class ComandosDiarios
{
    /// <summary>Datas das notícias no fuso de Brasília, para "o dia" ser o dia do leitor brasileiro.</summary>
    private static readonly TimeSpan Brasilia = TimeSpan.FromHours(-3);
    private static DateOnly Dia(DateTimeOffset d) => DateOnly.FromDateTime(d.ToOffset(Brasilia).DateTime);
    private static DateOnly Hoje() => Dia(DateTimeOffset.UtcNow);

    public static async Task<int> Noticias(Argumentos a)
    {
        var lista = ListaFontesNoticias.Carregar(a.Get("fontes", "data/fontes/noticias.yaml"));
        var dir = a.Get("saida", "data/noticias");
        List<Noticia> noticias;

        if (a.Valores.TryGetValue("arquivo", out var arquivo))
        {
            // modo offline: lê um feed salvo em disco (útil para testar o leitor sem rede)
            var fonte = lista.Fontes.FirstOrDefault(f => f.Id == a.Exigir("fonte"))
                        ?? throw new ArgumentException($"fonte {a.Get("fonte", "")} não está em data/fontes/noticias.yaml");
            noticias = LeitorFeed.Ler(File.ReadAllText(arquivo), fonte);
            Console.WriteLine($"{fonte.Id}: {noticias.Count} notícias lidas de {arquivo}");
        }
        else
        {
            int dias = int.Parse(a.Get("dias", "2"));
            var desde = DateTimeOffset.UtcNow.AddDays(-dias);
            (noticias, var relatorio) = await new ColetorNoticias().Coletar(lista.Fontes, desde);
            foreach (var r in relatorio)
                Console.WriteLine($"{(r.Ok ? "ok  " : "FALHA"),-5} {r.Fonte,-16} {r.Itens,4} notícias{(r.Erro is null ? "" : "  (" + r.Erro + ")")}");
            if (relatorio.All(r => !r.Ok)) throw new InvalidOperationException("nenhuma fonte respondeu");
        }

        foreach (var g in noticias.Where(n => n.Publicada != DateTimeOffset.MinValue).GroupBy(n => Dia(n.Publicada)).OrderBy(g => g.Key))
        {
            var arq = Path.Combine(dir, g.Key.ToString("yyyy"), $"{g.Key:yyyy-MM-dd}.json");
            var total = ColetorNoticias.GravarDia(arq, g.ToList());
            Console.WriteLine($"{g.Key:yyyy-MM-dd}: {total.Count} notícias → {arq}");
        }
        return 0;
    }

    public static async Task<int> Pauta(Argumentos a)
    {
        var de = DateOnly.Parse(a.Get("de", Hoje().AddDays(-7).ToString("yyyy-MM-dd")));
        var ate = DateOnly.Parse(a.Get("ate", Hoje().AddDays(14).ToString("yyyy-MM-dd")));
        var itens = await new IngestorPautaCamara(new ClienteHttp()).Pauta(de, ate);
        var dir = a.Get("saida", "data/pauta");
        // a pauta da janela consultada substitui a gravada (a Câmara muda a pauta; e itens antigos podem estar errados)
        var meses = Enumerable.Range(0, (ate.Year - de.Year) * 12 + ate.Month - de.Month + 1)
            .Select(k => new DateOnly(de.Year, de.Month, 1).AddMonths(k).ToString("yyyy-MM"));
        foreach (var mes in meses)
        {
            var arq = Path.Combine(dir, $"camara-{mes}.json");
            var fora = File.Exists(arq)
                ? (JsonSerializer.Deserialize<List<ItemPauta>>(File.ReadAllText(arq), RepositorioDados.Json) ?? new()).Where(i => i.Data < de || i.Data > ate)
                : Enumerable.Empty<ItemPauta>();
            var lista = fora.Concat(itens.Where(i => i.Data.ToString("yyyy-MM") == mes))
                .OrderBy(i => i.Data).ThenBy(i => i.Proposicao, StringComparer.Ordinal).ToList();
            if (lista.Count == 0) continue;
            Directory.CreateDirectory(dir);
            File.WriteAllText(arq, JsonSerializer.Serialize(lista, RepositorioDados.Json));
            Console.WriteLine($"{lista.Count,5} itens → {arq}");
        }
        Console.WriteLine($"{itens.Select(i => i.Proposicao).Distinct().Count()} proposições na pauta entre {de:yyyy-MM-dd} e {ate:yyyy-MM-dd}");
        return 0;
    }

    /// <summary>
    /// Completa as proposições modeladas que ainda não têm a linha <c>temas:</c> com os temas oficiais da Câmara.
    /// Acrescenta no fim do arquivo (preserva comentários e edições à mão); sem tema na Câmara, grava a lista vazia.
    /// </summary>
    public static async Task<int> Temas(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var dir = Path.Combine(raiz, "data/proposicoes");
        var camara = new IngestorPautaCamara(new ClienteHttp());
        int feitas = 0, falhas = 0;
        foreach (var f in Directory.EnumerateFiles(dir, "*.yaml", SearchOption.AllDirectories).OrderBy(x => x, StringComparer.Ordinal))
        {
            var texto = File.ReadAllText(f);
            if (System.Text.RegularExpressions.Regex.IsMatch(texto, @"^temas:", System.Text.RegularExpressions.RegexOptions.Multiline)) continue;
            var id = System.Text.RegularExpressions.Regex.Match(texto, @"^id:\s*(\S+)", System.Text.RegularExpressions.RegexOptions.Multiline).Groups[1].Value;
            try
            {
                if (await camara.IdPorSigla(id) is not { } idc) { Console.WriteLine($"sem id      {id}"); continue; }
                var temas = await camara.Temas(idc);
                var linhas = temas.Count == 0 ? "temas: []\n" : "temas:\n" + string.Concat(temas.Select(t => $"- {t}\n"));
                File.WriteAllText(f, texto.TrimEnd('\n') + "\n" + linhas);
                Console.WriteLine($"temas       {id}: {string.Join("; ", temas)}");
                feitas++;
            }
            catch (Exception ex) when (ex is HttpRequestException or JsonException) { Console.WriteLine($"falhou      {id}: {ex.Message}"); falhas++; }
        }
        Console.WriteLine($"{feitas} proposições com temas, {falhas} falhas");
        return 0;
    }

    public static async Task<int> Proposicoes(Argumentos a)
    {
        var de = DateOnly.Parse(a.Get("de", Hoje().AddDays(-2).ToString("yyyy-MM-dd")));
        var ate = DateOnly.Parse(a.Get("ate", Hoje().ToString("yyyy-MM-dd")));
        var tipos = a.Get("tipos", string.Join(",", IngestorPautaCamara.TiposPadrao)).Split(',', StringSplitOptions.RemoveEmptyEntries);
        var lista = await new IngestorPautaCamara(new ClienteHttp()).Apresentadas(de, ate, tipos);
        var dir = a.Get("saida", "data/proposicoes-camara");
        foreach (var mes in lista.GroupBy(p => p.Apresentada.ToString("yyyy-MM")))
            Comandos.Gravar(Path.Combine(dir, $"{mes.Key}.json"), mes.ToList(), p => p.Id, p => (p.Apresentada, p.Id));
        return 0;
    }

    private static Cenario CenarioDados(Argumentos a, string raiz) =>
        a.Valores.TryGetValue("cenario", out var c) ? CarregadorCenario.Carregar(Path.Combine(raiz, c)) : new Cenario { Id = "dados" };

    private static List<ItemPauta> LerPauta(string raiz, Cenario? cenario = null)
    {
        var dir = Path.Combine(raiz, (cenario ?? new Cenario()).Dados.Pauta);
        if (!Directory.Exists(dir)) return new();
        return Directory.EnumerateFiles(dir, "*.json", SearchOption.AllDirectories).OrderBy(x => x, StringComparer.Ordinal)
            .SelectMany(f => JsonSerializer.Deserialize<List<ItemPauta>>(File.ReadAllText(f), RepositorioDados.Json) ?? new())
            .ToList();
    }

    public static int Abertas(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var cenario = CenarioDados(a, raiz);
        var dados = RepositorioDados.Carregar(cenario, raiz);
        var abertas = Plenario.Core.Modelo.Pauta.Abertas(LerPauta(raiz, cenario), dados.Votacoes.Values, dados.Proposicoes);
        var saida = a.Get("saida", "out/abertas.json");
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(saida))!);
        File.WriteAllText(saida, JsonSerializer.Serialize(abertas, RepositorioDados.Json));
        foreach (var p in abertas.Where(p => p.Estado == "aberta"))
            Console.WriteLine($"aberta    {p.Sigla,-16} desde {p.AbertaDesde:yyyy-MM-dd} {(p.Catalogada ? "catalogada" : "sem modelo")}  {Corta(p.Ementa)}");
        Console.WriteLine($"{abertas.Count(p => p.Estado == "aberta")} abertas, {abertas.Count(p => p.Estado == "encerrada")} encerradas → {saida}");
        return 0;
    }

    private static string Corta(string? s) => s is null ? "" : s.Length > 70 ? s[..70] + "…" : s;

    private static (Catalogador cat, ConfigIa cfg) MontarCatalogador(Argumentos a, string raiz)
    {
        var cfg = ConfigIa.Carregar(Path.Combine(raiz, a.Get("config", "config/ia.yaml")));
        var cenario = CarregadorCenario.Carregar(Path.Combine(raiz, cfg.CenarioReferencia));
        var modo = a.Get("ia", cfg.Modo);
        IModeloIa ia;
        if (modo == "manual")
        {
            ia = new ArquivoIa(Path.Combine(raiz, cfg.PastaManual), a.Get("modelo", "manual: Claude Code seguindo o mesmo prompt"));
        }
        else if (a.Get("provedor", cfg.Provedor) == "gemini")
        {
            if (Environment.GetEnvironmentVariable("GEMINI_API_KEY") is null or "")
                throw new InvalidOperationException("defina GEMINI_API_KEY (no GitHub: Settings > Secrets > Actions), ou use --ia manual");
            var g = cfg.Gemini;
            ia = new GeminiIa(a.Get("modelo", g.Modelo), g.Raciocinio, g.MaxPorMinuto, g.MaxPorDia);
        }
        else
        {
            if (Environment.GetEnvironmentVariable("ANTHROPIC_API_KEY") is null or "")
                throw new InvalidOperationException("defina ANTHROPIC_API_KEY (no GitHub: Settings > Secrets > Actions), ou use --ia manual");
            ia = new ClaudeIa(a.Get("modelo", cfg.Modelo), cfg.Esforco, batch: modo == "batch");
        }
        return (new Catalogador(ia, cfg, cenario.Indicadores, jaCobertos: JaCobertos(raiz, cenario)), cfg);
    }

    /// <summary>"Dólar comercial (venda) → inflacao": as ligações exógenas do cenário, com o nome da série em data/fontes/series.yaml.</summary>
    private static List<string> JaCobertos(string raiz, Cenario cenario)
    {
        var arq = Path.Combine(raiz, "data/fontes/series.yaml");
        var nomes = File.Exists(arq) ? ListaSeries.Carregar(arq).Series.ToDictionary(x => x.Id, x => x.Nome) : new();
        return cenario.Exogenas
            .GroupBy(e => e.Serie)
            .Select(g => $"{(nomes.TryGetValue(g.Key, out var n) && !string.IsNullOrEmpty(n) ? n : g.Key)} → {string.Join(", ", g.Select(e => e.Indicador).Distinct())}")
            .ToList();
    }

    /// <summary>Anota em data/ia/custos.csv o que cada execução gastou: público, para qualquer um conferir o custo.</summary>
    private static void RegistrarCusto(string raiz, ConfigIa cfg, Catalogador cat, string tarefa)
    {
        if (cat.Chamadas == 0 || cat.Modo == "manual") return;
        var desconto = cat.Modo == "batch" ? cfg.Precos.DescontoBatch : 1.0;
        var (pe, ps) = cat.NomeModelo.StartsWith("gemini", StringComparison.Ordinal)
            ? (cfg.Gemini.EntradaPorMilhao, cfg.Gemini.SaidaPorMilhao) : (cfg.Precos.EntradaPorMilhao, cfg.Precos.SaidaPorMilhao);
        var custo = (cat.TokensEntrada * pe + cat.TokensSaida * ps) / 1e6 * desconto;
        var arq = Path.Combine(raiz, "data/ia/custos.csv");
        Directory.CreateDirectory(Path.GetDirectoryName(arq)!);
        if (!File.Exists(arq)) File.WriteAllText(arq, "data_utc,tarefa,modelo,modo,chamadas,tokens_entrada,tokens_saida,custo_usd\n");
        var ci = System.Globalization.CultureInfo.InvariantCulture;
        File.AppendAllText(arq, string.Join(",", DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ", ci), tarefa, cat.NomeModelo, cat.Modo,
            cat.Chamadas, cat.TokensEntrada, cat.TokensSaida, custo.ToString("0.0000", ci)) + "\n");
        Console.WriteLine($"custo: {cat.Chamadas} chamadas, {cat.TokensEntrada:N0} tokens de entrada, {cat.TokensSaida:N0} de saída ≈ US$ {custo.ToString("0.000", ci)} ({cat.Modo})");
    }

    private static void AvisarPendentes(Catalogador cat, ConfigIa cfg)
    {
        if (cat.Modo != "manual") return;
        Console.WriteLine($"modo manual: pedidos sem resposta ficam em {cfg.PastaManual}/pedidos; responda em {cfg.PastaManual}/respostas/<id>.json e rode o comando de novo.");
    }

    /// <summary>Registro de que a IA leu as notícias de um dia: data/ia/noticias/AAAA/AAAA-MM-DD.json.</summary>
    private static string RegistroNoticias(string raiz, DateOnly dia) =>
        Path.Combine(raiz, "data/ia/noticias", dia.ToString("yyyy"), $"{dia:yyyy-MM-dd}.json");

    /// <summary>
    /// Notícias → choques. Sem --dia: lê ontem e, se sobrar cota, os dias da janela (--janela 7) que a IA ainda não leu,
    /// do mais novo para o mais velho, até --max-dias (2). Um dia lido ganha um registro em data/ia/noticias com a resposta
    /// da IA; dia sem registro (faltou cota, deu erro) volta na rodada seguinte. Com --dia: só esse dia, mesmo já lido.
    /// </summary>
    public static async Task<int> CatalogarChoques(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        bool seco = a.Valores.ContainsKey("seco");
        List<DateOnly> dias;
        if (a.Valores.ContainsKey("dia")) dias = new() { DateOnly.Parse(a.Get("dia", "")) };
        else
        {
            var ontem = Hoje().AddDays(-1);
            int janela = int.Parse(a.Get("janela", "7")), maxDias = int.Parse(a.Get("max-dias", "2"));
            dias = Enumerable.Range(0, janela + 1).Select(k => ontem.AddDays(-k))
                .Where(d => File.Exists(Path.Combine(raiz, "data/noticias", d.ToString("yyyy"), $"{d:yyyy-MM-dd}.json")))
                .Where(d => !File.Exists(RegistroNoticias(raiz, d)))
                .Take(maxDias).ToList();
            if (dias.Count == 0) { Console.WriteLine($"notícias até {ontem:yyyy-MM-dd} já lidas pela IA; nada a fazer"); return 0; }
            if (dias.Count > 1 || dias[0] != ontem) Console.WriteLine("dias a ler: " + string.Join(", ", dias.Select(d => d.ToString("yyyy-MM-dd"))));
        }

        var (cat, cfgIa) = MontarCatalogador(a, raiz);
        var prompt = PromptVersionado.Ler(Path.Combine(raiz, "prompts/choques-noticias.md"));
        foreach (var dia in dias)
        {
            var arq = Path.Combine(raiz, "data/noticias", dia.ToString("yyyy"), $"{dia:yyyy-MM-dd}.json");
            if (!File.Exists(arq)) { Console.WriteLine($"sem notícias para {dia:yyyy-MM-dd} ({arq})"); continue; }
            var noticias = JsonSerializer.Deserialize<List<Noticia>>(File.ReadAllText(arq), ColetorNoticias.Json) ?? new();

            // notícias já usadas por choques existentes não geram choque de novo
            var dados = RepositorioDados.Carregar(new Cenario { Id = "catalogar" }, raiz);
            var urlsUsadas = dados.Choques.SelectMany(c => c.Fontes).Select(f => f.Url).OfType<string>().ToHashSet();
            var usadas = noticias.Where(n => urlsUsadas.Contains(n.Url)).Select(n => n.Id).ToHashSet();

            var r = await cat.ChoquesDoDia(dia, noticias, prompt, usadas);
            var dir = Path.Combine(raiz, "data/choques/auto", dia.ToString("yyyy"));
            foreach (var c in r.Aceitos)
            {
                var yaml = EscritorYaml.Choque(c);
                if (seco) { Console.WriteLine(yaml); continue; }
                Directory.CreateDirectory(dir);
                File.WriteAllText(Path.Combine(dir, c.Id + ".yaml"), yaml);
                Console.WriteLine($"choque  {c.Id}  ({c.Efeitos.Count} efeitos, confiança {c.Auditoria?.Confianca})");
            }
            // "chamada falhou" é falta de cota ou erro da IA, não um choque recusado pela validação: conta à parte.
            var falhas = r.Recusados.Where(x => x.StartsWith("chamada falhou", StringComparison.Ordinal)).ToList();
            var recusados = r.Recusados.Except(falhas).ToList();
            foreach (var x in recusados) Console.WriteLine("recusado  " + x);
            foreach (var x in falhas) Console.WriteLine("sem IA    " + x["chamada falhou: ".Length..]);
            Console.WriteLine($"{dia:yyyy-MM-dd}: {noticias.Count} notícias ({r.Enviadas} enviadas à IA), {r.Aceitos.Count} choques aceitos, {recusados.Count} recusados pela validação"
                + (falhas.Count > 0 ? ", notícias não lidas pela IA (o dia fica pendente para a próxima rodada)" : ""));

            if (!r.ChamadaFalhou && !seco && r.Resposta != null)
            {
                var reg = RegistroNoticias(raiz, dia);
                Directory.CreateDirectory(Path.GetDirectoryName(reg)!);
                using var resp = JsonDocument.Parse(r.Resposta);
                var registro = new
                {
                    dia = dia.ToString("yyyy-MM-dd"),
                    lido_em = DateTimeOffset.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ", System.Globalization.CultureInfo.InvariantCulture),
                    modelo = cat.NomeModelo,
                    modo = cat.Modo,
                    prompt = prompt.Caminho.Replace(raiz.Replace('\\', '/'), "").TrimStart('/'),
                    prompt_sha256 = prompt.Sha256,
                    entrada_sha256 = r.EntradaSha256,
                    noticias_coletadas = noticias.Count,
                    noticias_enviadas = r.Enviadas,
                    choques_aceitos = r.Aceitos.Select(c => c.Id).ToList(),
                    recusados,
                    resposta = resp.RootElement,
                };
                File.WriteAllText(reg, JsonSerializer.Serialize(registro, new JsonSerializerOptions
                {
                    WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping,
                }) + "\n");
            }
            if (r.ChamadaFalhou) break;   // sem cota, os dias seguintes também falhariam
        }
        if (!seco) RegistrarCusto(raiz, cfgIa, cat, "choques");
        AvisarPendentes(cat, cfgIa);
        return 0;
    }

    /// <summary>"PL-1087-2025" → "PL 1087/2025".</summary>
    private static string SiglaDeId(string id) { var x = id.Split('-'); return x.Length == 3 ? $"{x[0]} {x[1]}/{x[2]}" : id; }

    public static async Task<int> CatalogarProposicoes(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var dados = RepositorioDados.Carregar(new Cenario { Id = "catalogar" }, raiz);
        var abertas = Plenario.Core.Modelo.Pauta.Abertas(LerPauta(raiz), dados.Votacoes.Values, dados.Proposicoes.Keys.ToHashSet());
        var (cat, cfg) = MontarCatalogador(a, raiz);
        int max = int.Parse(a.Get("max", cfg.Proposicoes.MaxPorDia.ToString()));
        var pauta = LerPauta(raiz).Where(i => i.IdCamara != null).GroupBy(i => i.Proposicao).ToDictionary(g => g.Key, g => g.Last().IdCamara!);
        var camara = new IngestorPautaCamara(new ClienteHttp());
        // --decididas: em vez da pauta, as proposições que já tiveram votação de mérito no plenário e ainda não têm
        // modelo, das mais votadas para as menos (é o que faz as sociedades divergirem no passado da linha do tempo).
        List<(string Id, string Sigla, string? Url)> fila;
        if (a.Valores.ContainsKey("decididas"))
        {
            var modeladas = dados.Proposicoes.Keys.ToHashSet();
            fila = dados.Votacoes.Values
                .Where(v => !v.Procedimental && v.Aprovada is not null && v.Casa == "camara")
                .SelectMany(v => v.Proposicoes.Select(p => (p, v)))
                .Where(x => !modeladas.Contains(x.p))
                .GroupBy(x => x.p)
                .OrderByDescending(g => g.Count()).ThenByDescending(g => g.Max(x => x.v.Data)).ThenBy(g => g.Key, StringComparer.Ordinal)
                .Take(max)
                .Select(g => (g.Key, SiglaDeId(g.Key), (string?)null))
                .ToList();
            foreach (var (id, _, _) in fila)
                if (!pauta.ContainsKey(id))
                    try { if (await camara.IdPorSigla(id) is { } idc) pauta[id] = idc; }
                    catch (Exception ex) when (ex is HttpRequestException or JsonException) { Console.WriteLine($"falhou      {id}: {ex.Message}"); }
        }
        else
            fila = abertas.Where(p => !p.Catalogada && p.Estado == "aberta")
                .OrderBy(p => p.Motivo == "pauta" ? 0 : 1).ThenBy(p => p.AbertaDesde).ThenBy(p => p.Id, StringComparer.Ordinal)
                .Take(max).Select(p => (p.Id, p.Sigla, (string?)p.Url)).ToList();
        var prompt = PromptVersionado.Ler(Path.Combine(raiz, "prompts/catalogar-proposicao.md"));
        bool seco = a.Valores.ContainsKey("seco");
        var dir = Path.Combine(raiz, "data/proposicoes/auto");
        // busca o texto de todas e manda num pedido só (num lote, se o batch estiver ligado)
        var itens = new List<(TextoProposicao, string?)>();
        var siglas = new Dictionary<string, string>();
        foreach (var p in fila)
        {
            if (!pauta.TryGetValue(p.Id, out var idCamara)) continue;
            var url = p.Url ?? IngestorPautaCamara.UrlPagina(idCamara);
            try { itens.Add((await camara.Texto(idCamara), url)); siglas[p.Id] = p.Sigla; }
            catch (Exception ex) when (ex is HttpRequestException or JsonException or KeyNotFoundException)
            { Console.WriteLine($"falhou      {p.Sigla}: {ex.Message}"); }
        }
        // Sem cota no dia, uma linha só com as siglas que esperam, em vez de uma falha repetida por proposição.
        var semCota = new List<string>();
        string? motivoCota = null;
        foreach (var r in await cat.CatalogarProposicoes(itens, prompt))
        {
            var sigla = siglas.GetValueOrDefault(r.Texto.Id, r.Texto.Sigla);
            if (r.Modelo is null && EhFaltaDeCota(r.Erro)) { semCota.Add(sigla); motivoCota ??= r.Erro; continue; }
            if (r.Modelo is null) { Console.WriteLine($"{(r.Erro?.StartsWith("pendente") == true ? "pendente " : "falhou   ")}   {sigla}: {r.Erro}"); continue; }
            // tema oficial da Câmara, para a Tecnocracia por área (falhando, o comando ingerir temas tenta de novo amanhã)
            if (pauta.TryGetValue(r.Modelo.Id, out var idTemas))
                try { r.Modelo.Temas = await camara.Temas(idTemas); }
                catch (Exception ex) when (ex is HttpRequestException or JsonException) { Console.WriteLine($"sem temas   {sigla}: {ex.Message}"); }
            var yaml = EscritorYaml.Proposicao(r.Modelo);
            if (seco) { Console.WriteLine(yaml); continue; }
            Directory.CreateDirectory(dir);
            File.WriteAllText(Path.Combine(dir, r.Modelo.Id + ".yaml"), yaml);
            Console.WriteLine($"catalogada  {sigla}  ({r.Modelo.Efeitos.Count} efeitos, confiança {r.Modelo.Auditoria?.Confianca})");
        }
        if (semCota.Count > 0) Console.WriteLine($"sem cota    {semCota.Count} ficam para a próxima rodada ({motivoCota}): {string.Join(", ", semCota)}");
        if (!seco) RegistrarCusto(raiz, cfg, cat, "proposicoes");
        AvisarPendentes(cat, cfg);
        // Na pauta, o resto é o que está aberto e sem modelo além da fila; nas decididas, a fila já é o lote do dia.
        var resto = a.Valores.ContainsKey("decididas") ? 0 : Math.Max(0, abertas.Count(x => x.Estado == "aberta" && !x.Catalogada) - fila.Count);
        Console.WriteLine($"{fila.Count} na fila, {resto + semCota.Count} ficam para amanhã");
        return 0;
    }

    /// <summary>Erro de cota do dia (limite local ou 429 diário do provedor): a proposição só espera a próxima rodada.</summary>
    internal static bool EhFaltaDeCota(string? erro) =>
        erro is not null && (erro.StartsWith("limite de ", StringComparison.Ordinal) || erro.StartsWith("cota do dia", StringComparison.Ordinal));

    /// <summary>
    /// Votações reais para o site: um índice leve e um arquivo por mês com o voto de cada parlamentar
    /// (dado público de agente público), para o cidadão conferir e pesquisar.
    /// </summary>
    public static int ExportarVotacoes(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var dados = RepositorioDados.Carregar(CenarioDados(a, raiz), raiz);
        var saida = a.Get("saida", "out/votacoes");
        Directory.CreateDirectory(saida);
        var titulos = Titulos(a, raiz, dados);
        var ordenadas = dados.Votacoes.Values.OrderByDescending(v => v.Data).ThenBy(v => v.Id, StringComparer.Ordinal).ToList();
        var indice = ordenadas.Select(v => new
        {
            v.Id, v.Casa, Data = v.Data.ToString("yyyy-MM-dd"), Mes = v.Data.ToString("yyyy-MM"), v.Descricao, v.Url,
            v.Proposicoes, Titulos = v.Proposicoes.Select(p => titulos.GetValueOrDefault(p) ?? Legivel(p)).ToList(),
            v.Aprovada, v.Procedimental, v.Placar, v.Orientacoes, TemNominais = v.Nominais.Count > 0,
        }).ToList();
        File.WriteAllText(Path.Combine(saida, "indice.json"), JsonSerializer.Serialize(indice, RepositorioDados.Json));
        foreach (var mes in ordenadas.Where(v => v.Nominais.Count > 0).GroupBy(v => v.Data.ToString("yyyy-MM")))
        {
            // formato compacto: [nome, partido, uf, voto, id] por parlamentar (o id é o de seguir o parlamentar no site)
            var conteudo = mes.ToDictionary(v => v.Id, v => v.Nominais
                .OrderBy(n => n.Nome, StringComparer.Ordinal)
                .Select(n => new[] { n.Nome, n.Partido ?? "", n.Uf ?? "", n.Voto, n.Parlamentar }).ToList());
            File.WriteAllText(Path.Combine(saida, $"{mes.Key}.json"), JsonSerializer.Serialize(conteudo, RepositorioDados.Json));
        }
        Console.WriteLine($"{indice.Count} votações, {ordenadas.Count(v => v.Nominais.Count > 0)} com voto nominal → {saida}");
        return 0;
    }

    /// <summary>Título legível de cada proposição: o do modelo, se houver; senão sigla + ementa da pauta ou do catálogo.</summary>
    private static Dictionary<string, string> Titulos(Argumentos a, string raiz, RepositorioDados dados)
    {
        var titulos = new Dictionary<string, string>();
        foreach (var i in LerPauta(raiz, CenarioDados(a, raiz)).Where(i => i.Ementa != null))
            titulos[i.Proposicao] = $"{i.Sigla}: {i.Ementa}";
        var dirCat = Path.Combine(raiz, "data/proposicoes-camara");
        if (Directory.Exists(dirCat))
            foreach (var f in Directory.EnumerateFiles(dirCat, "*.json").OrderBy(x => x, StringComparer.Ordinal))
                foreach (var p in JsonSerializer.Deserialize<List<ProposicaoCamara>>(File.ReadAllText(f), RepositorioDados.Json) ?? new())
                    if (p.Ementa != null) titulos.TryAdd(p.Id, $"{p.Sigla}: {p.Ementa}");
        foreach (var p in dados.Proposicoes.Values) titulos[p.Id] = p.Titulo;
        return titulos;
    }

    /// <summary>
    /// Quem está em exercício na Câmara e no Senado (data/parlamentares/) e os gastos da cota parlamentar dos últimos
    /// meses (data/gastos/), para quem segue um parlamentar no site. Cada Casa é independente: se uma falhar, a outra segue.
    /// </summary>
    public static async Task<int> Parlamentares(Argumentos a)
    {
        var http = new ClienteHttp();
        var ing = new IngestorParlamentares(http);
        var dirLista = a.Get("saida", "data/parlamentares");
        var dirGastos = a.Get("gastos", "data/gastos");
        Directory.CreateDirectory(dirLista);
        // as Casas publicam a despesa com atraso (até 90 dias): refaz o mês atual e os anteriores
        int nMeses = int.Parse(a.Get("meses", "2"));
        var hoje = Hoje();
        var meses = Enumerable.Range(0, nMeses).Select(i => new DateOnly(hoje.Year, hoje.Month, 1).AddMonths(-i)).ToList();
        int falhas = 0;
        foreach (var casa in new[] { "camara", "senado" })
        {
            List<Parlamentar> lista;
            var arq = Path.Combine(dirLista, $"{casa}.json");
            try
            {
                lista = casa == "camara" ? await ing.Deputados() : await ing.Senadores();
                if (lista.Count == 0) throw new HttpRequestException("lista vazia");
                File.WriteAllText(arq, JsonSerializer.Serialize(lista.OrderBy(p => p.Nome, StringComparer.Ordinal).ThenBy(p => p.Id, StringComparer.Ordinal), RepositorioDados.Json));
                Console.WriteLine($"{lista.Count,5} em exercício → {arq}");
            }
            catch (HttpRequestException ex)
            {
                falhas++;
                Console.Error.WriteLine($"aviso: lista de {casa} não baixou ({ex.Message}); usando a gravada");
                if (!File.Exists(arq)) continue;
                lista = JsonSerializer.Deserialize<List<Parlamentar>>(File.ReadAllText(arq), RepositorioDados.Json) ?? new();
            }
            if (a.Valores.ContainsKey("sem-gastos")) continue;
            try
            {
                var gastos = casa == "camara" ? await ing.GastosCamara(lista, meses) : await ing.GastosSenado(lista, meses);
                foreach (var m in meses)
                {
                    var doMes = gastos.Where(g => g.Mes == m.ToString("yyyy-MM")).ToList();
                    // só grava mês com algum gasto: um mês que a Casa ainda não publicou não apaga o gravado
                    if (doMes.Count == 0) continue;
                    Comandos.Gravar(Path.Combine(dirGastos, $"{casa}-{m:yyyy-MM}.json"), doMes, g => g.Parlamentar, g => (m, g.Parlamentar));
                }
            }
            catch (HttpRequestException ex)
            {
                falhas++;
                Console.Error.WriteLine($"aviso: gastos de {casa} não baixaram ({ex.Message}); ficam para a próxima rodada");
            }
        }
        return falhas >= 4 ? 1 : 0;
    }

    /// <summary>
    /// Atividade de cada parlamentar nos últimos dias (votos nominais, ausências, gastos da cota), um arquivo por
    /// parlamentar e um índice leve, para o site mostrar a quem segue e para o envio das notificações.
    /// </summary>
    public static int ExportarParlamentares(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var dados = RepositorioDados.Carregar(CenarioDados(a, raiz), raiz);
        var saida = a.Get("saida", "out/parlamentares");
        var hoje = a.Valores.TryGetValue("hoje", out var h) ? DateOnly.Parse(h) : Hoje();
        int dias = int.Parse(a.Get("dias", "90"));
        List<T> Ler<T>(string dir, string padrao) => Directory.Exists(Path.Combine(raiz, dir))
            ? Directory.EnumerateFiles(Path.Combine(raiz, dir), padrao).OrderBy(x => x, StringComparer.Ordinal)
                .SelectMany(f => JsonSerializer.Deserialize<List<T>>(File.ReadAllText(f), RepositorioDados.Json) ?? new()).ToList()
            : new();
        var lista = Ler<Parlamentar>(a.Get("parlamentares", "data/parlamentares"), "*.json");
        var gastos = Ler<GastoMensal>(a.Get("gastos", "data/gastos"), "*.json");
        var atividade = Atividade.Gerar(dados.Votacoes.Values, lista, gastos, Titulos(a, raiz, dados), hoje, dias);

        // refeito do zero: quem saiu do mandato some do site no dia seguinte
        if (Directory.Exists(saida)) Directory.Delete(saida, true);
        Directory.CreateDirectory(saida);
        var compacto = new JsonSerializerOptions(RepositorioDados.Json) { WriteIndented = false, DefaultIgnoreCondition = System.Text.Json.Serialization.JsonIgnoreCondition.WhenWritingNull };
        var indice = atividade.Select(p => new
        {
            p.Id, p.Casa, p.Nome, p.Partido, p.Uf, p.Foto, p.Url, p.Resumo,
            Ultimo = p.Eventos.Count > 0 ? p.Eventos[0].Data.ToString("yyyy-MM-dd") : null,
        });
        File.WriteAllText(Path.Combine(saida, "indice.json"), JsonSerializer.Serialize(new { Atualizado = hoje, Dias = dias, Parlamentares = indice }, compacto));
        foreach (var p in atividade)
            File.WriteAllText(Path.Combine(saida, Arquivo(p.Id)), JsonSerializer.Serialize(p, compacto));
        Console.WriteLine($"{atividade.Count} parlamentares, {atividade.Sum(p => p.Eventos.Count)} eventos em {dias} dias → {saida}");
        return 0;
    }

    /// <summary>"camara:204554" → "camara-204554.json" (o mesmo nome que o site e o envio das notificações usam).</summary>
    public static string Arquivo(string id) => id.Replace(':', '-') + ".json";

    public static async Task<int> Series(Argumentos a)
    {
        var lista = ListaSeries.Carregar(a.Get("fontes", "data/fontes/series.yaml"));
        var dir = a.Get("saida", "data/series");
        Directory.CreateDirectory(dir);
        var coletor = new ColetorSeries();
        int falhas = 0;
        foreach (var s in lista.Series.Where(s => s.Ativa))
        {
            var arq = Path.Combine(dir, s.Id + ".json");
            try
            {
                var antigos = File.Exists(arq)
                    ? JsonSerializer.Deserialize<List<PontoReal>>(File.ReadAllText(arq), RepositorioDados.Json) ?? new()
                    : new();
                var novos = await coletor.Baixar(s, Hoje(), default, antigos.Count > 0 ? antigos.Max(p => p.Data) : null);
                var tudo = ColetorSeries.Mesclar(antigos, novos);
                File.WriteAllText(arq, JsonSerializer.Serialize(tudo, RepositorioDados.Json));
                var ult = tudo.LastOrDefault();
                Console.WriteLine($"ok    {s.Id,-24} {tudo.Count,6} pontos  último {ult?.Data:yyyy-MM-dd} = {ult?.Valor}");
            }
            catch (Exception ex) when (ex is HttpRequestException or TaskCanceledException or JsonException or KeyNotFoundException or InvalidOperationException or IndexOutOfRangeException or FormatException)
            {
                falhas++;
                Console.WriteLine($"FALHA {s.Id,-24} {ex.GetType().Name}: {ex.Message}");
            }
        }
        if (falhas == lista.Series.Count(s => s.Ativa)) throw new InvalidOperationException("nenhuma série respondeu");
        return 0;
    }

    /// <summary>Séries reais para o site, com link para a fonte e o indicador da simulação correspondente.</summary>
    public static int ExportarSeries(Argumentos a)
    {
        var lista = ListaSeries.Carregar(a.Get("fontes", "data/fontes/series.yaml"));
        var dir = a.Get("dados", "data/series");
        var anos = int.Parse(a.Get("anos", "5"));
        var corte = Hoje().AddYears(-anos);
        var saida = new List<object>();
        foreach (var s in lista.Series.Where(s => s.Ativa))
        {
            var arq = Path.Combine(dir, s.Id + ".json");
            if (!File.Exists(arq)) continue;
            var pontos = JsonSerializer.Deserialize<List<PontoReal>>(File.ReadAllText(arq), RepositorioDados.Json) ?? new();
            var leves = ColetorSeries.Semanal(pontos.Where(p => p.Data >= corte));
            saida.Add(new
            {
                s.Id, s.Nome, s.Unidade, s.Grupo, s.Fonte, s.Indicador, s.Nota, Url = s.UrlPublica,
                Valores = leves.Select(p => new object[] { p.Data.ToString("yyyy-MM-dd"), p.Valor }).ToList(),
            });
        }
        var destino = a.Get("saida", "out/series.json");
        Directory.CreateDirectory(Path.GetDirectoryName(Path.GetFullPath(destino))!);
        File.WriteAllText(destino, JsonSerializer.Serialize(saida, RepositorioDados.Json));
        Console.WriteLine($"{saida.Count} séries → {destino}");
        return 0;
    }

    /// <summary>
    /// Calibra o cenário contra as séries reais que medem os indicadores (campo indicador em data/fontes/series.yaml)
    /// e grava o resultado no arquivo de calibração do cenário, que o carregador aplica em toda rodada.
    /// </summary>
    public static int Calibrar(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var arquivo = a.Get("cenario", "cenarios/base.yaml");
        var cenario = CarregadorCenario.Carregar(arquivo, a.Sets, calibrado: false);
        var dados = RepositorioDados.Carregar(cenario, raiz);
        var alvos = AlvosReais(raiz, cenario, a.Get("fontes", "data/fontes/series.yaml"));
        if (alvos.Count == 0) { Console.Error.WriteLine("erro: nenhuma série real para calibrar"); return 1; }

        var cal = Calibrador.Calibrar(cenario, dados, alvos);
        Console.WriteLine($"calibração de {cenario.Id} ({cal.Inicio} a {cal.Fim}), validação a partir de {cal.CorteValidacao ?? "-"}:");
        foreach (var (id, c) in cal.Indicadores)
            Console.WriteLine($"  {id,-16} erro {c.ErroAntes,8:0.###} → {c.ErroDepois,8:0.###}  validação {c.ErroValidacao?.ToString("0.###") ?? "-",8}" +
                              $"  tendência {c.Tendencia:0.###}  reversão {c.Reversao}  escala {c.EscalaExogenas:0.##}" +
                              $"  final {c.FinalSimulado:0.##} (real {c.FinalReal:0.##} em {c.DataFinal})");
        if (a.Valores.ContainsKey("seco")) return 0;

        var destinoRel = cenario.Calibracao ?? throw new ArgumentException("o cenário não define 'calibracao' (caminho do arquivo)");
        var destino = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(arquivo))!, destinoRel));
        Directory.CreateDirectory(Path.GetDirectoryName(destino)!);
        var yaml = new YamlDotNet.Serialization.SerializerBuilder()
            .WithNamingConvention(YamlDotNet.Serialization.NamingConventions.UnderscoredNamingConvention.Instance)
            .ConfigureDefaultValuesHandling(YamlDotNet.Serialization.DefaultValuesHandling.OmitNull)
            .Build().Serialize(cal);
        File.WriteAllText(destino,
            "# Gerado por `calibrar`. Não edite à mão: rode o comando de novo.\n" +
            "# tendencia: para onde o indicador anda sem empurrão (o que o modelo ainda não explica).\n" +
            "# escala_exogenas: multiplica as elasticidades das exógenas desse indicador no cenário.\n" +
            "# erro_*: raiz do erro quadrático médio, na unidade do indicador. erro_validacao: últimos meses, calibrando sem eles.\n" +
            yaml);
        Console.WriteLine($"gravado em {Path.GetRelativePath(raiz, destino)}");
        return 0;
    }

    /// <summary>
    /// Série real de cada indicador que tem como ser medido: a série ligada a ele no series.yaml, a conversão de outra
    /// série (campo calibra) ou, para um índice sem estatística própria, a única exógena relativa e absoluta dele.
    /// O cenário tem de vir sem calibração (as elasticidades da derivação são as do cenário). Calibrar e auditar usam esta lista.
    /// </summary>
    static Dictionary<string, (string Serie, List<PontoReal> Pontos)> AlvosReais(string raiz, Cenario cenario, string fontes)
    {
        var lista = ListaSeries.Carregar(Path.Combine(raiz, fontes));
        var alvos = new Dictionary<string, (string Serie, List<PontoReal> Pontos)>();
        foreach (var s in lista.Series.Where(s => s.Ativa && !string.IsNullOrEmpty(s.Indicador)))
        {
            var arq = Path.Combine(raiz, cenario.Dados.Series, s.Id + ".json");
            if (!File.Exists(arq)) { Console.WriteLine($"  sem dados de {s.Id} (rode ingerir series)"); continue; }
            alvos[s.Indicador!] = (s.Id, JsonSerializer.Deserialize<List<PontoReal>>(File.ReadAllText(arq), RepositorioDados.Json) ?? new());
        }
        // séries que calibram um indicador de outra unidade, pela conversão do series.yaml (ex. homicídios → segurança)
        foreach (var s in lista.Series.Where(s => s.Ativa && s.Calibra is not null && !alvos.ContainsKey(s.Calibra.Indicador)))
        {
            var arq = Path.Combine(raiz, cenario.Dados.Series, s.Id + ".json");
            if (!File.Exists(arq)) { Console.WriteLine($"  sem dados de {s.Id} (rode ingerir series)"); continue; }
            var pontos = JsonSerializer.Deserialize<List<PontoReal>>(File.ReadAllText(arq), RepositorioDados.Json) ?? new();
            alvos[s.Calibra!.Indicador] = (s.Id, s.Calibra.Aplicar(pontos));
        }
        // Índices sem série oficial própria (ex.: segurança) usam a série que o cenário já liga a eles como exógena
        // relativa e absoluta (ex.: homicídios do Sinesp, soma de 12 meses). Só quando há exatamente uma ligação assim.
        foreach (var ind in cenario.Indicadores.Where(i => !alvos.ContainsKey(i.Id)))
        {
            var ligacoes = cenario.Exogenas.Where(e => e.Indicador == ind.Id && e.Variacao == "relativa" && e.Tipo == "absoluto").ToList();
            if (ligacoes.Count != 1) continue;
            var e = ligacoes[0];
            var arq = Path.Combine(raiz, cenario.Dados.Series, e.Serie + ".json");
            if (!File.Exists(arq)) { Console.WriteLine($"  sem dados de {e.Serie} para derivar {ind.Id} (rode ingerir series)"); continue; }
            var pontos = JsonSerializer.Deserialize<List<PontoReal>>(File.ReadAllText(arq), RepositorioDados.Json) ?? new();
            var alvo = Calibrador.AlvoDerivado(e, pontos, ind.Inicial, cenario.Inicio);
            if (alvo.Count < 3) { Console.WriteLine($"  {e.Serie}: poucos meses para derivar {ind.Id}"); continue; }
            alvos[ind.Id] = (e.Serie, alvo);
            Console.WriteLine($"  {ind.Id}: alvo derivado de {e.Serie} (janela {Math.Max(1, e.JanelaMeses)} meses, elasticidade {e.Elasticidade}), {alvo.Count} pontos");
        }
        return alvos;
    }

    /// <summary>Grava a foto da projeção de um resultado com "hoje" em &lt;saida&gt;/&lt;cenario&gt;/&lt;hoje&gt;.json.</summary>
    public static int Fotografar(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var arq = Path.Combine(raiz, a.Get("resultado", "out/base.json"));
        var r = JsonSerializer.Deserialize<ResultadoSimulacao>(File.ReadAllText(arq), RepositorioDados.Json)
                ?? throw new InvalidOperationException($"{arq} vazio");
        var foto = AuditoriaProjecoes.Fotografar(r);
        var destino = Path.Combine(raiz, a.Get("saida", "data/projecoes"), foto.Cenario, $"{foto.FeitaEm:yyyy-MM-dd}.json");
        Directory.CreateDirectory(Path.GetDirectoryName(destino)!);
        // Sem indentação: um arquivo por dia, só máquina lê. Uma rodada repetida no mesmo dia substitui a foto do dia.
        File.WriteAllText(destino, JsonSerializer.Serialize(foto, new JsonSerializerOptions(RepositorioDados.Json) { WriteIndented = false }));
        Console.WriteLine($"foto de {foto.Cenario} em {foto.FeitaEm:yyyy-MM-dd}: {foto.Meses.Count} meses, {foto.Sociedades.Count} sociedades → {Path.GetRelativePath(raiz, destino)}");
        return 0;
    }

    /// <summary>Confere as fotos guardadas contra as séries reais e grava &lt;saida&gt;/&lt;cenario&gt;.json.</summary>
    public static int Auditar(Argumentos a)
    {
        var raiz = Path.GetFullPath(a.Get("raiz", "."));
        var cenario = CarregadorCenario.Carregar(a.Get("cenario", "cenarios/base.yaml"), a.Sets, calibrado: false);
        var pasta = Path.Combine(raiz, a.Get("fotos", "data/projecoes"), cenario.Id);
        var fotos = Directory.Exists(pasta)
            ? Directory.GetFiles(pasta, "*.json").Order(StringComparer.Ordinal)
                .Select(f => JsonSerializer.Deserialize<FotoProjecao>(File.ReadAllText(f), RepositorioDados.Json)!).ToList()
            : new List<FotoProjecao>();
        var alvos = AlvosReais(raiz, cenario, a.Get("fontes", "data/fontes/series.yaml"));
        var rel = AuditoriaProjecoes.Auditar(fotos, alvos, a.Get("sociedade", "indireta"));
        rel.Cenario = cenario.Id;
        Console.WriteLine($"auditoria de {cenario.Id}/{rel.Sociedade}: {rel.Fotos} fotos, {rel.Safras.Count} safras" +
                          (rel.Safras.Count > 0 ? $" ({rel.Safras[0]:yyyy-MM-dd} a {rel.Safras[^1]:yyyy-MM-dd})" : ""));
        foreach (var (id, ind) in rel.Indicadores)
        {
            if (ind.Comparacoes.Count == 0) { Console.WriteLine($"  {id,-16} ainda sem dado oficial depois das fotos"); continue; }
            foreach (var h in ind.Resumo)
                Console.WriteLine($"  {id,-16} {h.Faixa,-14} n={h.N,3}  erro médio {h.ErroMedio:0.###}  viés {h.Vies:+0.###;-0.###}" +
                                  $"  na faixa de 80%: {(h.Cobertura is double c ? c.ToString("P0") : "-")}");
        }
        var destino = Path.Combine(raiz, a.Get("saida", "data/auditoria"), cenario.Id + ".json");
        Directory.CreateDirectory(Path.GetDirectoryName(destino)!);
        File.WriteAllText(destino, JsonSerializer.Serialize(rel, RepositorioDados.Json));
        Console.WriteLine($"gravado em {Path.GetRelativePath(raiz, destino)}");
        return 0;
    }

    /// <summary>"PL-4675-2025" vira "PL 4675/2025" quando não há ementa conhecida.</summary>
    private static string Legivel(string id)
    {
        var partes = id.Split('-');
        return partes.Length == 3 ? $"{partes[0]} {partes[1]}/{partes[2]}" : id;
    }
}
