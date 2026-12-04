using System.Text.Json;
using Anthropic;
using Anthropic.Models.Beta.Messages;

namespace Plenario.Ingest.Ia;

/// <summary>Quem gera o JSON. Nos testes é um falso; na rotina diária é o Claude.</summary>
public interface IModeloIa
{
    string Nome { get; }
    Task<string> GerarJson(string sistema, string usuario, IReadOnlyDictionary<string, JsonElement> esquema, CancellationToken ct = default);
}

public sealed class ModeloIaRecusou(string motivo) : Exception(motivo);

/// <summary>Claude pela API oficial, com saída estruturada (o JSON sempre bate com o esquema).</summary>
public sealed class ClaudeIa : IModeloIa
{
    private readonly AnthropicClient _cliente;
    private readonly string _modelo;
    private readonly string _esforco;

    /// <summary>A chave vem de ANTHROPIC_API_KEY (segredo do GitHub Actions ou variável na sua máquina).</summary>
    public ClaudeIa(string modelo, string esforco = "medium", AnthropicClient? cliente = null)
    {
        _cliente = cliente ?? new AnthropicClient();
        _modelo = modelo;
        _esforco = esforco;
    }

    public string Nome => _modelo;

    public async Task<string> GerarJson(string sistema, string usuario, IReadOnlyDictionary<string, JsonElement> esquema, CancellationToken ct = default)
    {
        var resposta = await _cliente.Beta.Messages.Create(new MessageCreateParams
        {
            Model = _modelo,
            MaxTokens = 16000,
            // se um classificador de segurança recusar, o servidor tenta outro modelo na mesma chamada
            Betas = ["server-side-fallback-2026-07-01"],
            Fallbacks = new Default(),
            System = sistema,
            OutputConfig = new BetaOutputConfig
            {
                Effort = _esforco,
                Format = new BetaJsonOutputFormat { Schema = esquema.ToDictionary(k => k.Key, k => k.Value) },
            },
            Messages = [new BetaUserMessageParam { Content = usuario }],
        }, cancellationToken: ct);

        if (resposta.StopReason == "refusal")
            throw new ModeloIaRecusou($"o modelo recusou: {resposta.StopDetails?.Category}");
        if (resposta.StopReason == "max_tokens")
            throw new ModeloIaRecusou("resposta cortada por limite de tokens");
        var texto = string.Concat(resposta.Content.Select(b => b.Value).OfType<BetaTextBlock>().Select(t => t.Text));
        return texto;
    }
}
