using System.Net;
using System.Text.Json;

namespace Plenario.Ingest;

/// <summary>HttpClient com retentativa simples e pausa entre chamadas, para não sobrecarregar as APIs públicas.</summary>
public sealed class ClienteHttp
{
    private readonly HttpClient _http;
    private readonly TimeSpan _pausa;

    public ClienteHttp(HttpClient? http = null, TimeSpan? pausa = null)
    {
        _http = http ?? new HttpClient(new HttpClientHandler { AutomaticDecompression = DecompressionMethods.All }) { Timeout = TimeSpan.FromSeconds(60) };
        if (!_http.DefaultRequestHeaders.Contains("User-Agent"))
            _http.DefaultRequestHeaders.Add("User-Agent", "plenario-paralelo/0.1 (pesquisa)");
        _pausa = pausa ?? TimeSpan.FromMilliseconds(200);
    }

    public async Task<JsonDocument> GetJson(string url, CancellationToken ct = default)
    {
        for (int tentativa = 1; ; tentativa++)
        {
            if (_pausa > TimeSpan.Zero) await Task.Delay(_pausa, ct);
            using var req = new HttpRequestMessage(HttpMethod.Get, url);
            req.Headers.Add("Accept", "application/json");
            HttpResponseMessage resp;
            try
            {
                resp = await _http.SendAsync(req, ct);
                if (resp.IsSuccessStatusCode)
                    using (resp) return await JsonDocument.ParseAsync(await resp.Content.ReadAsStreamAsync(ct), cancellationToken: ct);
            }
            catch (TaskCanceledException ex) when (!ct.IsCancellationRequested)
            {
                // Estouro do tempo limite (a API lenta, não um cancelamento nosso): tenta de novo uma vez e, se insistir,
                // vira HttpRequestException, que cada coleta já trata como falha da fonte sem derrubar o processo.
                if (tentativa >= 2) throw new HttpRequestException($"GET {url} falhou: sem resposta em {_http.Timeout.TotalSeconds:0} s", ex);
                continue;
            }
            using var _ = resp;
            bool excesso = resp.StatusCode == HttpStatusCode.TooManyRequests;
            bool temporario = excesso || resp.StatusCode >= HttpStatusCode.InternalServerError;
            // "Pedidos demais" (429) é a API pedindo calma: espera mais e tenta mais vezes, respeitando o Retry-After.
            if (!temporario || tentativa >= (excesso ? 8 : 4))
                throw new HttpRequestException($"GET {url} falhou: {(int)resp.StatusCode} {resp.ReasonPhrase}");
            var espera = resp.Headers.RetryAfter?.Delta
                ?? TimeSpan.FromSeconds(Math.Min(60, Math.Pow(2, tentativa)) + Random.Shared.NextDouble() * (excesso ? 3 : 0.5));
            await Task.Delay(espera, ct);
        }
    }
}

internal static class JsonExt
{
    public static string? Str(this JsonElement e, string nome) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(nome, out var v)
            ? v.ValueKind switch { JsonValueKind.String => v.GetString(), JsonValueKind.Number => v.GetRawText(), _ => null }
            : null;

    public static int? Int(this JsonElement e, string nome) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(nome, out var v)
            ? v.ValueKind switch
            {
                JsonValueKind.Number => v.GetInt32(),
                JsonValueKind.String when int.TryParse(v.GetString(), out var i) => i,
                _ => null
            }
            : null;

    public static IEnumerable<JsonElement> Arr(this JsonElement e, string nome) =>
        e.ValueKind == JsonValueKind.Object && e.TryGetProperty(nome, out var v) && v.ValueKind == JsonValueKind.Array
            ? v.EnumerateArray()
            : Enumerable.Empty<JsonElement>();
}

public static class NormalizarVoto
{
    public static string De(string? texto)
    {
        var t = (texto ?? "").Trim().ToLowerInvariant();
        return t switch
        {
            "sim" => "sim",
            "não" or "nao" => "nao",
            "abstenção" or "abstencao" or "abst." => "abstencao",
            "liberado" => "liberado",
            "obstrução" or "obstrucao" => "obstrucao",
            // Senado: "NCom" é não compareceu; licença (saúde, particular, gestante...), missão, representação e
            // atividade parlamentar fora do plenário são ausências justificadas.
            "" or "ncom" => "ausente",
            "ap" or "ls" or "lp" or "lg" or "la" or "lap" or "las" or "lc" or "mis" or "rep" or "lsp" or "lpa" => "licenca",
            _ when t.StartsWith("art. 17") || t.StartsWith("artigo 17") || t.StartsWith("presidente") => "presidente",
            _ => "outro",
        };
    }
}
