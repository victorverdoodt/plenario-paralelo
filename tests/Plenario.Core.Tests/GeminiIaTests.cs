using System.Text.Json;
using Plenario.Ingest.Ia;
using Xunit;

namespace Plenario.Core.Tests;

public class GeminiIaTests
{
    private static JsonElement J(string s) => JsonDocument.Parse(s).RootElement;

    [Fact]
    public void Ignora_partes_de_raciocinio_e_soma_tokens_de_raciocinio_na_saida()
    {
        var r = GeminiIa.Ler("x", J("""
            {"candidates":[{"finishReason":"STOP","content":{"parts":[{"text":"pensando...","thought":true},{"text":"{\"a\":1}"}]}}],
             "usageMetadata":{"promptTokenCount":100,"candidatesTokenCount":20,"thoughtsTokenCount":30}}
            """));
        Assert.Null(r.Erro);
        Assert.Equal("{\"a\":1}", r.Json);
        Assert.Equal(100, r.TokensEntrada);
        Assert.Equal(50, r.TokensSaida);
    }

    [Fact]
    public void Erro_da_api_e_resposta_cortada_viram_erro()
    {
        Assert.Contains("credits", GeminiIa.Ler("x", J("""{"error":{"message":"Your prepayment credits are depleted"}}""")).Erro);
        Assert.Contains("MAX_TOKENS", GeminiIa.Ler("x", J("""{"candidates":[{"finishReason":"MAX_TOKENS","content":{"parts":[{"text":"{"}]}}]}""")).Erro);
    }

    [Fact]
    public void Corpo_leva_esquema_sistema_e_raciocinio()
    {
        var esquema = new Dictionary<string, JsonElement> { ["type"] = J("\"object\""), ["required"] = J("[\"a\"]") };
        var c = GeminiIa.Corpo(new PedidoIa("x", "regras", "texto", esquema), "high");
        Assert.Equal("regras", c["systemInstruction"]!["parts"]![0]!["text"]!.GetValue<string>());
        Assert.Equal("object", c["generationConfig"]!["responseJsonSchema"]!["type"]!.GetValue<string>());
        Assert.Equal("high", c["generationConfig"]!["thinkingConfig"]!["thinkingLevel"]!.GetValue<string>());
    }

    [Fact]
    public async Task Passado_o_limite_do_dia_nao_chama_a_api()
    {
        var ia = new GeminiIa("gemini-4-hydrogen", "high", porMinuto: 5, porDia: 0, chave: "nada", http: new HttpClient(new Proibido()));
        var r = await ia.Gerar(new[] { new PedidoIa("p1", "s", "u", new Dictionary<string, JsonElement>()) });
        Assert.Contains("fica para a próxima rodada", r[0].Erro);
    }

    private sealed class Proibido : HttpMessageHandler
    {
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken ct) =>
            throw new InvalidOperationException("não devia chamar a API");
    }
}
