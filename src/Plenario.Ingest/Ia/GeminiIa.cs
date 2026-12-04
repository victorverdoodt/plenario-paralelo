using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using System.Text.Json.Nodes;

namespace Plenario.Ingest.Ia;

/// <summary>
/// Gemini pela API REST do Google (generateContent), com saída JSON pelo esquema do pedido.
/// Respeita os limites da conta (camada gratuita: poucos pedidos por minuto e por dia): espera entre os pedidos
/// e, passado o limite do dia, devolve erro "fica para amanhã" sem chamar a API. A chave vem de GEMINI_API_KEY.
/// </summary>
public sealed class GeminiIa : IModeloIa
{
    private const string Base = "https://generativelanguage.googleapis.com/v1beta/models/";
    private readonly HttpClient _http;
    private readonly string _modelo, _raciocinio, _chave;
    private readonly int _porMinuto, _porDia;
    private readonly Func<TimeSpan, CancellationToken, Task> _esperar;
    private readonly Queue<DateTimeOffset> _recentes = new();
    private int _feitos;
    private readonly string? _arquivoUso;
    private readonly string _dia;

    /// <param name="arquivoUso">Arquivo com os pedidos já feitos hoje (o dia do Google, no horário do Pacífico). Cada comando
    /// da rodada é um processo; sem ele, cada um gastaria a cota do dia inteira. Padrão: variável GEMINI_USO.</param>
    public GeminiIa(string modelo, string raciocinio, int porMinuto, int porDia, string? chave = null, HttpClient? http = null,
        Func<TimeSpan, CancellationToken, Task>? esperar = null, string? arquivoUso = null, DateTimeOffset? agora = null)
    {
        _modelo = modelo;
        _raciocinio = raciocinio;
        _porMinuto = Math.Max(1, porMinuto);
        _porDia = Math.Max(0, porDia);
        _chave = chave ?? Environment.GetEnvironmentVariable("GEMINI_API_KEY") ?? "";
        _http = http ?? new HttpClient { Timeout = TimeSpan.FromMinutes(10) };
        _esperar = esperar ?? ((t, ct) => Task.Delay(t, ct));
        _arquivoUso = arquivoUso ?? Environment.GetEnvironmentVariable("GEMINI_USO");
        _dia = DiaDoGoogle(agora ?? DateTimeOffset.UtcNow);
        _feitos = LerUso(_arquivoUso, _dia, _modelo);
    }

    /// <summary>A cota diária do Gemini zera à meia-noite do Pacífico.</summary>
    public static string DiaDoGoogle(DateTimeOffset agora)
    {
        var pacifico = TimeZoneInfo.FindSystemTimeZoneById("America/Los_Angeles");
        return TimeZoneInfo.ConvertTime(agora, pacifico).ToString("yyyy-MM-dd");
    }

    private static int LerUso(string? arquivo, string dia, string modelo)
    {
        if (string.IsNullOrEmpty(arquivo) || !File.Exists(arquivo)) return 0;
        try
        {
            var n = JsonNode.Parse(File.ReadAllText(arquivo));
            return n?["dia"]?.GetValue<string>() == dia && n?["modelo"]?.GetValue<string>() == modelo ? n?["pedidos"]?.GetValue<int>() ?? 0 : 0;
        }
        catch (JsonException) { return 0; }
    }

    private void GravarUso()
    {
        if (string.IsNullOrEmpty(_arquivoUso)) return;
        var pasta = Path.GetDirectoryName(_arquivoUso);
        if (!string.IsNullOrEmpty(pasta)) Directory.CreateDirectory(pasta);
        File.WriteAllText(_arquivoUso, new JsonObject { ["dia"] = _dia, ["modelo"] = _modelo, ["pedidos"] = _feitos, ["limite"] = _porDia }
            .ToJsonString(new JsonSerializerOptions { WriteIndented = true }) + "\n");
    }

    public string Nome => _modelo;
    public string Modo => "direto";

    public async Task<IReadOnlyList<RespostaIa>> Gerar(IReadOnlyList<PedidoIa> pedidos, CancellationToken ct = default)
    {
        var r = new List<RespostaIa>();
        foreach (var p in pedidos)
        {
            if (_feitos >= _porDia)
            {
                r.Add(new RespostaIa(p.Id, null, $"limite de {_porDia} pedidos por dia do {_modelo}; fica para a próxima rodada", 0, 0));
                continue;
            }
            r.Add(await Um(p, ct));
        }
        return r;
    }

    private async Task Ritmo(CancellationToken ct)
    {
        var agora = DateTimeOffset.UtcNow;
        while (_recentes.Count > 0 && agora - _recentes.Peek() >= TimeSpan.FromMinutes(1)) _recentes.Dequeue();
        if (_recentes.Count >= _porMinuto)
        {
            var espera = TimeSpan.FromMinutes(1) - (agora - _recentes.Peek()) + TimeSpan.FromSeconds(1);
            if (espera > TimeSpan.Zero) await _esperar(espera, ct);
            _recentes.Dequeue();
        }
        _recentes.Enqueue(DateTimeOffset.UtcNow);
    }

    public static JsonObject Corpo(PedidoIa p, string raciocinio)
    {
        var esquema = new JsonObject();
        foreach (var (k, v) in p.Esquema) esquema[k] = JsonNode.Parse(v.GetRawText());
        return new JsonObject
        {
            ["systemInstruction"] = new JsonObject { ["parts"] = new JsonArray(new JsonObject { ["text"] = p.Sistema }) },
            ["contents"] = new JsonArray(new JsonObject
            {
                ["role"] = "user",
                ["parts"] = new JsonArray(new JsonObject { ["text"] = p.Usuario }),
            }),
            ["generationConfig"] = new JsonObject
            {
                ["responseMimeType"] = "application/json",
                ["responseJsonSchema"] = esquema,
                ["thinkingConfig"] = new JsonObject { ["thinkingLevel"] = raciocinio },
            },
        };
    }

    /// <summary>Junta o texto das partes que não são raciocínio e lê o uso de tokens (raciocínio conta como saída).</summary>
    public static RespostaIa Ler(string id, JsonElement r)
    {
        if (r.TryGetProperty("error", out var erro))
            return new RespostaIa(id, null, erro.TryGetProperty("message", out var m) ? m.GetString() : erro.ToString(), 0, 0);
        long entrada = 0, saida = 0;
        if (r.TryGetProperty("usageMetadata", out var u))
        {
            entrada = u.TryGetProperty("promptTokenCount", out var e) ? e.GetInt64() : 0;
            saida = (u.TryGetProperty("candidatesTokenCount", out var c) ? c.GetInt64() : 0)
                  + (u.TryGetProperty("thoughtsTokenCount", out var t) ? t.GetInt64() : 0);
        }
        if (!r.TryGetProperty("candidates", out var cands) || cands.GetArrayLength() == 0)
        {
            var motivo = r.TryGetProperty("promptFeedback", out var pf) ? pf.ToString() : "sem resposta";
            return new RespostaIa(id, null, "o modelo não respondeu: " + motivo, entrada, saida);
        }
        var cand = cands[0];
        var fim = cand.TryGetProperty("finishReason", out var f) ? f.GetString() : null;
        var texto = string.Concat(cand.GetProperty("content").GetProperty("parts").EnumerateArray()
            .Where(x => !(x.TryGetProperty("thought", out var th) && th.GetBoolean()))
            .Select(x => x.TryGetProperty("text", out var tx) ? tx.GetString() : ""));
        if (fim is not null and not "STOP") return new RespostaIa(id, null, $"resposta interrompida ({fim})", entrada, saida);
        try { using var _ = JsonDocument.Parse(texto); }
        catch (JsonException) { return new RespostaIa(id, null, "resposta não é JSON válido", entrada, saida); }
        return new RespostaIa(id, texto, null, entrada, saida);
    }

    private async Task<RespostaIa> Um(PedidoIa p, CancellationToken ct)
    {
        var corpo = Corpo(p, _raciocinio).ToJsonString();
        for (int tentativa = 1; ; tentativa++)
        {
            await Ritmo(ct);
            _feitos++;
            GravarUso();
            using var req = new HttpRequestMessage(HttpMethod.Post, $"{Base}{_modelo}:generateContent")
            {
                Content = new StringContent(corpo, System.Text.Encoding.UTF8, "application/json"),
            };
            req.Headers.Add("x-goog-api-key", _chave);
            using var resp = await _http.SendAsync(req, ct);
            var texto = await resp.Content.ReadAsStringAsync(ct);
            // 429 por minuto: espera e tenta de novo (no máximo 3 vezes). 429 por dia vira erro e fica para amanhã.
            // A cota do dia acabou (talvez gasta fora daqui): não adianta pedir mais nada hoje.
            if (resp.StatusCode == HttpStatusCode.TooManyRequests && texto.Contains("PerDay", StringComparison.Ordinal))
            {
                _feitos = Math.Max(_feitos, _porDia);
                GravarUso();
                return new RespostaIa(p.Id, null, $"cota do dia do {_modelo} esgotada; fica para a próxima rodada", 0, 0);
            }
            if (resp.StatusCode == HttpStatusCode.TooManyRequests && tentativa < 3)
            {
                await _esperar(TimeSpan.FromSeconds(30 * tentativa), ct);
                continue;
            }
            // 5xx, inclusive "high demand" (503): espera crescente, até 5 tentativas.
            if ((int)resp.StatusCode >= 500 && tentativa < 5) { await _esperar(TimeSpan.FromSeconds(20 * tentativa), ct); continue; }
            using var doc = JsonDocument.Parse(string.IsNullOrWhiteSpace(texto) ? "{}" : texto);
            if (!resp.IsSuccessStatusCode && !doc.RootElement.TryGetProperty("error", out _))
                return new RespostaIa(p.Id, null, $"HTTP {(int)resp.StatusCode}", 0, 0);
            return Ler(p.Id, doc.RootElement);
        }
    }
}
