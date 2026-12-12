using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.Json;
using System.Text.RegularExpressions;
using Plenario.Core.Config;
using Plenario.Core.Modelo;
using YamlDotNet.Serialization;

namespace Plenario.Ingest.Ia;

/// <summary>config/ia.yaml</summary>
public sealed class ConfigIa
{
    /// <summary>claude ou gemini.</summary>
    public string Provedor { get; set; } = "claude";
    public ConfigGemini Gemini { get; set; } = new();
    public string Modelo { get; set; } = "claude-opus-5-5";
    public string Esforco { get; set; } = "medium";
    /// <summary>direto (uma chamada por vez), batch (Message Batches API, metade do preço) ou manual (arquivos respondidos por uma sessão do Claude Code).</summary>
    public string Modo { get; set; } = "batch";
    public string PastaManual { get; set; } = "data/ia";
    public PrecosIa Precos { get; set; } = new();

    public sealed class PrecosIa
    {
        public double EntradaPorMilhao { get; set; } = 4;
        public double SaidaPorMilhao { get; set; } = 20;
        public double DescontoBatch { get; set; } = 0.5;
    }
    public string CenarioReferencia { get; set; } = "cenarios/base.yaml";
    public LimitesNoticias Noticias { get; set; } = new();
    public LimitesProposicoes Proposicoes { get; set; } = new();
    public int MaxDefasagemDias { get; set; } = 365;
    public int MaxDuracaoDias { get; set; } = 1095;

    public sealed class LimitesNoticias
    {
        public int MaxChoquesPorDia { get; set; } = 5;
        public int MaxNoticiasPorChamada { get; set; } = 400;
        /// <summary>Feeds que não vão para a IA (ex.: política e agências do Congresso, que o prompt já manda ignorar).</summary>
        public List<string> FontesIgnoradas { get; set; } = new();
        public double LimiteAbsolutoFracao { get; set; } = 0.05;
        public double LimiteRelativo { get; set; } = 0.05;
        public List<string> QualidadesSuficientes { get; set; } = new() { "agencia", "imprensa" };
    }

    public sealed class LimitesProposicoes
    {
        public int MaxPorDia { get; set; } = 15;
        public double LimiteAbsolutoFracao { get; set; } = 0.15;
        public double LimiteRelativo { get; set; } = 0.15;
    }

    public sealed class ConfigGemini
    {
        public string Modelo { get; set; } = "gemini-4-hydrogen";
        /// <summary>low | medium | high | xhigh</summary>
        public string Raciocinio { get; set; } = "high";
        public int MaxPorMinuto { get; set; } = 5;
        public int MaxPorDia { get; set; } = 20;
        /// <summary>Zero na camada gratuita. Só para o relatório de custo.</summary>
        public double EntradaPorMilhao { get; set; }
        public double SaidaPorMilhao { get; set; }
    }

    public static ConfigIa Carregar(string arquivo) =>
        CarregadorCenario.Yaml.Deserialize<ConfigIa>(File.ReadAllText(arquivo)) ?? new();
}

public sealed record PromptVersionado(string Caminho, string Texto, string Sha256)
{
    public static PromptVersionado Ler(string caminho)
    {
        var bytes = File.ReadAllBytes(caminho);
        return new(caminho.Replace('\\', '/'), Encoding.UTF8.GetString(bytes), Convert.ToHexString(SHA256.HashData(bytes)).ToLowerInvariant());
    }
}

/// <summary>
/// Transforma notícias em choques e proposições em modelos de efeito, com validação automática.
/// Nada que a validação recusa entra nos dados; o que ela corta fica anotado em auditoria.ajustes.
/// </summary>
public sealed class Catalogador
{
    public static readonly HashSet<string> Ufs = new(StringComparer.Ordinal)
    {
        "AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR",
        "PE","PI","RJ","RN","RS","RO","RR","SC","SP","SE","TO",
    };

    private readonly IModeloIa _ia;
    private readonly ConfigIa _cfg;
    private readonly IReadOnlyList<IndicadorConfig> _indicadores;
    private readonly Func<DateTimeOffset> _agora;
    private readonly IReadOnlyList<string> _jaCobertos;

    /// <summary>Tokens gastos desde que o catalogador foi criado, para o relatório de custo.</summary>
    public int Chamadas { get; private set; }
    public long TokensEntrada { get; private set; }
    public long TokensSaida { get; private set; }
    public string NomeModelo => _ia.Nome;
    public string Modo => _ia.Modo;

    private async Task<IReadOnlyList<RespostaIa>> Gerar(IReadOnlyList<PedidoIa> pedidos, CancellationToken ct)
    {
        var r = await _ia.Gerar(pedidos, ct);
        Chamadas += r.Count;
        TokensEntrada += r.Sum(x => x.TokensEntrada);
        TokensSaida += r.Sum(x => x.TokensSaida);
        return r;
    }

    /// <param name="jaCobertos">O que já entra na simulação por séries reais (exógenas), uma linha por ligação.
    /// Vai no pedido de choques para a IA não contar o mesmo efeito duas vezes.</param>
    public Catalogador(IModeloIa ia, ConfigIa cfg, IReadOnlyList<IndicadorConfig> indicadores, Func<DateTimeOffset>? agora = null,
        IReadOnlyList<string>? jaCobertos = null)
    {
        _jaCobertos = jaCobertos ?? Array.Empty<string>();
        _ia = ia;
        _cfg = cfg;
        _indicadores = indicadores;
        _agora = agora ?? (() => DateTimeOffset.UtcNow);
    }

    // ---------- notícias → choques ----------

    /// <param name="Resposta">O JSON que a IA devolveu, como veio (nulo se a chamada falhou).</param>
    /// <param name="Enviadas">Quantas notícias foram para a IA, depois do filtro de feeds e do limite por chamada.</param>
    /// <param name="EntradaSha256">Hash do texto enviado, o mesmo que vai na auditoria dos choques.</param>
    public sealed record ResultadoChoques(List<Choque> Aceitos, List<string> Recusados,
        string? Resposta = null, int Enviadas = 0, string? EntradaSha256 = null)
    {
        public bool ChamadaFalhou => Recusados.Any(x => x.StartsWith("chamada falhou", StringComparison.Ordinal));
    }

    public async Task<ResultadoChoques> ChoquesDoDia(DateOnly dia, List<Noticia> noticias, PromptVersionado prompt,
        ISet<string> noticiasJaUsadas, CancellationToken ct = default)
    {
        var candidatas = noticias
            .Where(n => !noticiasJaUsadas.Contains(n.Id))
            .Where(n => !_cfg.Noticias.FontesIgnoradas.Contains(n.Fonte))
            .OrderByDescending(n => n.Publicada).ThenBy(n => n.Id, StringComparer.Ordinal)
            .Take(_cfg.Noticias.MaxNoticiasPorChamada)
            .OrderBy(n => n.Id, StringComparer.Ordinal)
            .ToList();
        if (candidatas.Count == 0) return new(new(), new());

        var entrada = new StringBuilder();
        entrada.AppendLine($"Dia: {dia:yyyy-MM-dd}");
        entrada.AppendLine();
        entrada.AppendLine(DescreverIndicadores());
        if (_jaCobertos.Count > 0)
        {
            entrada.AppendLine("Já entram na simulação por séries reais, todo mês (não crie choque para mudanças nelas nem para o efeito delas nesses indicadores):");
            foreach (var x in _jaCobertos) entrada.AppendLine("- " + x);
            entrada.AppendLine();
        }
        entrada.AppendLine("Notícias (id | fonte | título | resumo):");
        foreach (var n in candidatas)
            entrada.AppendLine($"- {n.Id} | {n.Fonte} | {n.Titulo} | {n.Resumo}");
        var texto = entrada.ToString();

        var sha = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(texto))).ToLowerInvariant();
        var resp = (await Gerar(new[] { new PedidoIa("noticias-" + dia.ToString("yyyy-MM-dd"), prompt.Texto, texto, EsquemaChoques()) }, ct))[0];
        if (resp.Json is null) return new(new(), new() { "chamada falhou: " + resp.Erro }, null, candidatas.Count, sha);
        using var doc = JsonDocument.Parse(resp.Json);

        var porId = candidatas.ToDictionary(n => n.Id);
        var aceitos = new List<Choque>();
        var recusados = new List<string>();
        foreach (var c in doc.RootElement.GetProperty("choques").EnumerateArray())
        {
            var titulo = c.GetProperty("titulo").GetString() ?? "";
            if (aceitos.Count >= _cfg.Noticias.MaxChoquesPorDia) { recusados.Add($"{titulo}: passou do limite diário"); continue; }

            var citadas = c.GetProperty("noticias").EnumerateArray().Select(x => x.GetString() ?? "")
                .Where(porId.ContainsKey).Distinct().Select(id => porId[id]).ToList();
            if (citadas.Count == 0) { recusados.Add($"{titulo}: não cita nenhuma notícia coletada"); continue; }
            bool boaFonte = citadas.Any(n => _cfg.Noticias.QualidadesSuficientes.Contains(n.Qualidade))
                            || citadas.Select(n => n.Fonte).Distinct().Count() >= 2;
            if (!boaFonte) { recusados.Add($"{titulo}: precisa de uma agência ou veículo de imprensa, ou de duas fontes"); continue; }

            var ajustes = new List<string>();
            var efeitos = ValidarEfeitos(c.GetProperty("efeitos"), _cfg.Noticias.LimiteAbsolutoFracao, _cfg.Noticias.LimiteRelativo, ajustes);
            if (efeitos.Count == 0) { recusados.Add($"{titulo}: nenhum efeito válido"); continue; }

            var choque = new Choque
            {
                Id = $"noticia-{dia:yyyy-MM-dd}-{Slug(titulo)}",
                Data = dia,
                Titulo = titulo,
                Descricao = c.GetProperty("descricao").GetString(),
                Fontes = citadas.Select(n => new Fonte { Titulo = $"{n.Titulo} ({n.Fonte})", Url = n.Url }).ToList(),
                Locais = ValidarUfs(c.GetProperty("locais"), ajustes),
                Efeitos = efeitos,
                Auditoria = Auditar(prompt, texto, c.GetProperty("confianca").GetString(), ajustes),
            };
            if (aceitos.Any(a => a.Id == choque.Id)) choque.Id += "-" + (aceitos.Count + 1);
            aceitos.Add(choque);
            foreach (var n in citadas) noticiasJaUsadas.Add(n.Id);
        }
        return new(aceitos, recusados, resp.Json, candidatas.Count, sha);
    }

    // ---------- proposição → modelo de efeitos (às cegas) ----------

    public sealed record ResultadoProposicao(TextoProposicao Texto, Proposicao? Modelo, string? Erro);

    public async Task<Proposicao> CatalogarProposicao(TextoProposicao t, PromptVersionado prompt, string? url, CancellationToken ct = default)
    {
        var r = (await CatalogarProposicoes(new[] { (t, url) }, prompt, ct))[0];
        return r.Modelo ?? throw new ModeloIaRecusou(r.Erro ?? "falha");
    }

    /// <summary>Todas as proposições num pedido só ao modelo (num lote, se o batch estiver ligado).</summary>
    public async Task<List<ResultadoProposicao>> CatalogarProposicoes(IReadOnlyList<(TextoProposicao Texto, string? Url)> itens,
        PromptVersionado prompt, CancellationToken ct = default)
    {
        var textos = itens.Select(i => TextoDaProposicao(i.Texto)).ToList();
        var pedidos = itens.Select((i, k) => new PedidoIa(i.Texto.Id, prompt.Texto, textos[k], EsquemaProposicao())).ToList();
        var respostas = await Gerar(pedidos, ct);
        var saida = new List<ResultadoProposicao>();
        for (int k = 0; k < itens.Count; k++)
        {
            var resp = respostas[k];
            if (resp.Json is null) { saida.Add(new(itens[k].Texto, null, resp.Erro)); continue; }
            try { saida.Add(new(itens[k].Texto, Interpretar(itens[k].Texto, itens[k].Url, textos[k], resp.Json, prompt), null)); }
            catch (Exception ex) when (ex is JsonException or KeyNotFoundException or InvalidOperationException)
            { saida.Add(new(itens[k].Texto, null, "resposta inválida: " + ex.Message)); }
        }
        return saida;
    }

    private string TextoDaProposicao(TextoProposicao t)
    {
        var entrada = new StringBuilder();
        entrada.AppendLine(DescreverIndicadores());
        entrada.AppendLine($"Tipo: {t.Sigla.Split(' ')[0]}");
        entrada.AppendLine($"Ementa: {t.Ementa}");
        if (!string.IsNullOrWhiteSpace(t.EmentaDetalhada)) entrada.AppendLine($"Ementa detalhada: {t.EmentaDetalhada}");
        if (!string.IsNullOrWhiteSpace(t.Keywords)) entrada.AppendLine($"Palavras-chave: {t.Keywords}");
        return Anonimizar(entrada.ToString());
    }

    private Proposicao Interpretar(TextoProposicao t, string? url, string texto, string json, PromptVersionado prompt)
    {
        using var doc = JsonDocument.Parse(json);
        var r = doc.RootElement;
        var ajustes = new List<string>();

        var posicao = new Dictionary<string, double>();
        foreach (var eixo in Eixos.Ids)
        {
            // Respostas antigas só têm economica e social: os outros eixos ficam de fora (= não se aplica).
            if (!r.GetProperty("posicao").TryGetProperty(eixo, out var pv)) continue;
            var v = pv.GetDouble();
            var c = Math.Clamp(v, -1, 1);
            if (c != v) ajustes.Add($"posicao.{eixo} {v} cortada para {c}");
            if (Math.Round(c, 3) != 0) posicao[eixo] = Math.Round(c, 3);
        }

        var fontes = new List<Fonte>();
        if (url != null) fontes.Add(new Fonte { Titulo = $"{t.Sigla} na Câmara dos Deputados", Url = url });
        if (t.UrlInteiroTeor != null) fontes.Add(new Fonte { Titulo = "Inteiro teor", Url = t.UrlInteiroTeor });

        return new Proposicao
        {
            Id = t.Id,
            Titulo = $"{t.Sigla}: {r.GetProperty("titulo").GetString()}",
            Ementa = t.Ementa,
            Resumo = r.GetProperty("resumo").GetString(),
            ArgumentosFavor = r.GetProperty("argumentos_favor").EnumerateArray().Select(x => x.GetString() ?? "").ToList(),
            ArgumentosContra = r.GetProperty("argumentos_contra").EnumerateArray().Select(x => x.GetString() ?? "").ToList(),
            Posicao = posicao,
            Efeitos = ValidarEfeitos(r.GetProperty("efeitos"), _cfg.Proposicoes.LimiteAbsolutoFracao, _cfg.Proposicoes.LimiteRelativo, ajustes),
            Locais = ValidarUfs(r.GetProperty("locais"), ajustes),
            Fonte = "catalogação automática às cegas (sem autor nem partido)",
            Fontes = fontes,
            Status = "automatico",
            Auditoria = Auditar(prompt, texto, r.GetProperty("confianca").GetString(), ajustes),
        };
    }

    // ---------- validação ----------

    private List<Efeito> ValidarEfeitos(JsonElement lista, double fracaoAbs, double limRel, List<string> ajustes)
    {
        var r = new List<Efeito>();
        foreach (var e in lista.EnumerateArray())
        {
            var id = e.GetProperty("indicador").GetString() ?? "";
            var ind = _indicadores.FirstOrDefault(i => i.Id == id);
            if (ind is null) { ajustes.Add($"indicador desconhecido descartado: {id}"); continue; }
            var tipo = e.GetProperty("tipo").GetString() == "relativo" ? "relativo" : "absoluto";
            var valor = e.GetProperty("valor").GetDouble();
            var limite = tipo == "relativo" ? limRel : fracaoAbs * Math.Max(Math.Abs(ind.Inicial), 1e-9);
            var cortado = Math.Clamp(valor, -limite, limite);
            if (cortado != valor) ajustes.Add($"{id}: {valor.ToString(CultureInfo.InvariantCulture)} cortado para {cortado.ToString("0.######", CultureInfo.InvariantCulture)}");
            if (cortado == 0) { ajustes.Add($"{id}: efeito zero descartado"); continue; }
            var def = Math.Clamp(e.GetProperty("defasagem_dias").GetInt32(), 0, _cfg.MaxDefasagemDias);
            var dur = Math.Clamp(e.GetProperty("duracao_dias").GetInt32(), 0, _cfg.MaxDuracaoDias);
            r.Add(new Efeito
            {
                Indicador = id, Tipo = tipo, Valor = Math.Round(cortado, 6),
                DefasagemDias = def, DuracaoDias = dur, Persistente = e.GetProperty("persistente").GetBoolean(),
            });
        }
        return r;
    }

    private static List<string> ValidarUfs(JsonElement lista, List<string> ajustes)
    {
        var r = new List<string>();
        foreach (var u in lista.EnumerateArray().Select(x => (x.GetString() ?? "").Trim().ToUpperInvariant()))
        {
            if (Ufs.Contains(u)) { if (!r.Contains(u)) r.Add(u); }
            else ajustes.Add($"UF inválida descartada: {u}");
        }
        return r;
    }

    private Auditoria Auditar(PromptVersionado prompt, string entrada, string? confianca, List<string> ajustes) => new()
    {
        Gerador = "plenario-paralelo " + typeof(Catalogador).Assembly.GetName().Version?.ToString(3),
        Modelo = _ia.Nome,
        Prompt = prompt.Caminho,
        PromptSha256 = prompt.Sha256,
        GeradoEm = _agora().UtcDateTime.ToString("yyyy-MM-ddTHH:mm:ssZ", CultureInfo.InvariantCulture),
        EntradaSha256 = Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(entrada))).ToLowerInvariant(),
        Confianca = confianca,
        Ajustes = ajustes,
    };

    private string DescreverIndicadores()
    {
        var sb = new StringBuilder("Indicadores da simulação (id: nome, unidade, valor inicial):\n");
        foreach (var i in _indicadores)
            sb.AppendLine($"- {i.Id}: {i.Nome}, {i.Unidade ?? "índice"}, {i.Inicial.ToString(CultureInfo.InvariantCulture)}");
        return sb.ToString();
    }

    /// <summary>Tira menções a partidos e a "Deputado(a) Fulano" que às vezes aparecem na ementa.</summary>
    public static string Anonimizar(string texto)
    {
        var t = Regex.Replace(texto, @"\b(Deputad[oa]s?|Senador(a|es)?|Dep\.|Sen\.)\s+[A-ZÁ-Ú][\wÀ-ú]+(\s+[A-ZÁ-Ú][\wÀ-ú]+)*", "[autor omitido]");
        t = Regex.Replace(t, @"\(\s*[A-Z]{2,}[A-Za-z]*\s*[-/]\s*[A-Z]{2}\s*\)", "[partido omitido]");
        return t;
    }

    public static string Slug(string s)
    {
        var t = Classificacao.SemAcento(s).ToLowerInvariant();
        t = Regex.Replace(t, @"[^a-z0-9]+", "-").Trim('-');
        return t.Length > 50 ? t[..50].TrimEnd('-') : t;
    }

    // ---------- esquemas de saída ----------

    private static JsonElement J(object o) => JsonSerializer.SerializeToElement(o);

    private static object EsquemaEfeito() => new
    {
        type = "object",
        additionalProperties = false,
        required = new[] { "indicador", "tipo", "valor", "defasagem_dias", "duracao_dias", "persistente" },
        properties = new Dictionary<string, object>
        {
            ["indicador"] = new { type = "string" },
            ["tipo"] = new { type = "string", @enum = new[] { "absoluto", "relativo" } },
            ["valor"] = new { type = "number" },
            ["defasagem_dias"] = new { type = "integer" },
            ["duracao_dias"] = new { type = "integer" },
            ["persistente"] = new { type = "boolean" },
        },
    };

    private static object Confianca() => new { type = "string", @enum = new[] { "baixa", "media", "alta" } };

    public static IReadOnlyDictionary<string, JsonElement> EsquemaChoques() => new Dictionary<string, JsonElement>
    {
        ["type"] = J("object"),
        ["additionalProperties"] = J(false),
        ["required"] = J(new[] { "choques", "descartadas" }),
        ["properties"] = J(new
        {
            choques = new
            {
                type = "array",
                items = new
                {
                    type = "object",
                    additionalProperties = false,
                    required = new[] { "titulo", "descricao", "noticias", "locais", "efeitos", "confianca" },
                    properties = new Dictionary<string, object>
                    {
                        ["titulo"] = new { type = "string" },
                        ["descricao"] = new { type = "string" },
                        ["noticias"] = new { type = "array", items = new { type = "string" } },
                        ["locais"] = new { type = "array", items = new { type = "string" } },
                        ["efeitos"] = new { type = "array", items = EsquemaEfeito() },
                        ["confianca"] = Confianca(),
                    },
                },
            },
            // Para auditar o dia: o que parecia relevante e não virou choque, e por quê. Não muda nada nos dados.
            descartadas = new
            {
                type = "array",
                items = new
                {
                    type = "object",
                    additionalProperties = false,
                    required = new[] { "noticia", "motivo" },
                    properties = new Dictionary<string, object>
                    {
                        ["noticia"] = new { type = "string" },
                        ["motivo"] = new { type = "string" },
                    },
                },
            },
        }),
    };

    public static IReadOnlyDictionary<string, JsonElement> EsquemaProposicao() => new Dictionary<string, JsonElement>
    {
        ["type"] = J("object"),
        ["additionalProperties"] = J(false),
        ["required"] = J(new[] { "titulo", "resumo", "argumentos_favor", "argumentos_contra", "posicao", "efeitos", "locais", "confianca" }),
        ["properties"] = J(new Dictionary<string, object>
        {
            ["titulo"] = new { type = "string" },
            ["resumo"] = new { type = "string" },
            ["argumentos_favor"] = new { type = "array", items = new { type = "string" } },
            ["argumentos_contra"] = new { type = "array", items = new { type = "string" } },
            ["posicao"] = new
            {
                type = "object",
                additionalProperties = false,
                required = Eixos.Ids.ToArray(),
                properties = Eixos.Ids.ToDictionary(x => x, _ => (object)new { type = "number" }),
            },
            ["efeitos"] = new { type = "array", items = EsquemaEfeito() },
            ["locais"] = new { type = "array", items = new { type = "string" } },
            ["confianca"] = Confianca(),
        }),
    };
}

/// <summary>Grava choques e proposições em YAML legível, no mesmo formato dos arquivos curados à mão.</summary>
public static class EscritorYaml
{
    private static readonly ISerializer Ser = new SerializerBuilder()
        .ConfigureDefaultValuesHandling(DefaultValuesHandling.OmitNull | DefaultValuesHandling.OmitEmptyCollections)
        .Build();

    private static List<object> Efeitos(List<Efeito> es) => es.Select(e => (object)new Dictionary<string, object>
    {
        ["indicador"] = e.Indicador, ["tipo"] = e.Tipo, ["valor"] = e.Valor,
        ["defasagem_dias"] = e.DefasagemDias, ["duracao_dias"] = e.DuracaoDias, ["persistente"] = e.Persistente,
    }).ToList();

    private static List<object> Fontes(List<Fonte> fs) => fs.Select(f => (object)new Dictionary<string, object?>
    {
        ["titulo"] = f.Titulo, ["url"] = f.Url,
    }).ToList();

    private static Dictionary<string, object?>? Aud(Auditoria? a) => a is null ? null : new()
    {
        ["gerador"] = a.Gerador, ["modelo"] = a.Modelo, ["prompt"] = a.Prompt, ["prompt_sha256"] = a.PromptSha256,
        ["entrada_sha256"] = a.EntradaSha256, ["gerado_em"] = a.GeradoEm,
        ["confianca"] = a.Confianca, ["ajustes"] = a.Ajustes,
    };

    public static string Choque(Choque c) =>
        "# Gerado automaticamente a partir de notícias. Para corrigir, edite ou apague este arquivo.\n" +
        Ser.Serialize(new Dictionary<string, object?>
        {
            ["id"] = c.Id,
            ["data"] = c.Data.ToString("yyyy-MM-dd", CultureInfo.InvariantCulture),
            ["titulo"] = c.Titulo,
            ["descricao"] = c.Descricao,
            ["fontes"] = Fontes(c.Fontes),
            ["locais"] = c.Locais,
            ["efeitos"] = Efeitos(c.Efeitos),
            ["auditoria"] = Aud(c.Auditoria),
        });

    public static string Proposicao(Proposicao p) =>
        "# Catalogada automaticamente, às cegas (sem autor nem partido). Para corrigir, edite este arquivo e mude status para revisado.\n" +
        Ser.Serialize(new Dictionary<string, object?>
        {
            ["id"] = p.Id,
            ["titulo"] = p.Titulo,
            ["ementa"] = p.Ementa,
            ["resumo"] = p.Resumo,
            ["argumentos_favor"] = p.ArgumentosFavor,
            ["argumentos_contra"] = p.ArgumentosContra,
            ["posicao"] = p.Posicao,
            ["efeitos"] = Efeitos(p.Efeitos),
            ["locais"] = p.Locais,
            ["temas"] = p.Temas,
            ["fonte"] = p.Fonte,
            ["fontes"] = Fontes(p.Fontes),
            ["status"] = p.Status,
            ["auditoria"] = Aud(p.Auditoria),
        });
}
