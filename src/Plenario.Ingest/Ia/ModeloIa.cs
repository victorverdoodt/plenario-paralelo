using System.Text.Json;
using Anthropic;
using Beta = Anthropic.Models.Beta.Messages;
using Anthropic.Models.Messages;
using Anthropic.Models.Messages.Batches;

namespace Plenario.Ingest.Ia;

/// <summary>Um pedido de JSON estruturado para o modelo.</summary>
public sealed record PedidoIa(string Id, string Sistema, string Usuario, IReadOnlyDictionary<string, JsonElement> Esquema);

/// <summary>Resposta de um pedido: o JSON, ou o motivo da falha, e os tokens gastos.</summary>
public sealed record RespostaIa(string Id, string? Json, string? Erro, long TokensEntrada, long TokensSaida);

/// <summary>Quem gera o JSON. Nos testes é um falso; na rotina diária é o Claude.</summary>
public interface IModeloIa
{
    string Nome { get; }
    /// <summary>"direto" ou "batch". Entra no relatório de custo.</summary>
    string Modo => "direto";
    Task<IReadOnlyList<RespostaIa>> Gerar(IReadOnlyList<PedidoIa> pedidos, CancellationToken ct = default);
}

public sealed class ModeloIaRecusou(string motivo) : Exception(motivo);

/// <summary>
/// Claude pela API oficial, com saída estruturada (o JSON sempre bate com o esquema).
/// Em modo batch usa a Message Batches API: metade do preço, resposta em minutos ou horas, ótimo para a rotina diária.
/// No modo direto, um classificador de segurança que recuse é contornado pelo fallback do servidor; no batch, o pedido
/// recusado volta como erro e fica para o dia seguinte.
/// </summary>
public sealed class ClaudeIa : IModeloIa
{
    private readonly AnthropicClient _cliente;
    private readonly string _modelo;
    private readonly string _esforco;
    private readonly bool _batch;
    private readonly TimeSpan _esperaMaxima;

    /// <summary>A chave vem de ANTHROPIC_API_KEY (segredo do GitHub Actions ou variável na sua máquina).</summary>
    public ClaudeIa(string modelo, string esforco = "medium", bool batch = false, TimeSpan? esperaMaxima = null, AnthropicClient? cliente = null)
    {
        _cliente = cliente ?? new AnthropicClient();
        _modelo = modelo;
        _esforco = esforco;
        _batch = batch;
        _esperaMaxima = esperaMaxima ?? TimeSpan.FromHours(4);
    }

    public string Nome => _modelo;
    public string Modo => _batch ? "batch" : "direto";

    public async Task<IReadOnlyList<RespostaIa>> Gerar(IReadOnlyList<PedidoIa> pedidos, CancellationToken ct = default)
    {
        if (pedidos.Count == 0) return Array.Empty<RespostaIa>();
        if (!_batch)
        {
            var r = new List<RespostaIa>();
            foreach (var p in pedidos) r.Add(await Direto(p, ct));
            return r;
        }
        return await EmLote(pedidos, ct);
    }

    private async Task<RespostaIa> Direto(PedidoIa p, CancellationToken ct)
    {
        var resposta = await _cliente.Beta.Messages.Create(new Beta.MessageCreateParams
        {
            Model = _modelo,
            MaxTokens = 16000,
            // se um classificador de segurança recusar, o servidor tenta outro modelo na mesma chamada
            Betas = ["server-side-fallback-2026-07-01"],
            Fallbacks = new Beta.Default(),
            System = p.Sistema,
            OutputConfig = new Beta.BetaOutputConfig
            {
                Effort = _esforco,
                Format = new Beta.BetaJsonOutputFormat { Schema = p.Esquema.ToDictionary(k => k.Key, k => k.Value) },
            },
            Messages = [new Beta.BetaUserMessageParam { Content = p.Usuario }],
        }, cancellationToken: ct);

        long entrada = resposta.Usage.InputTokens + (resposta.Usage.CacheReadInputTokens ?? 0) + (resposta.Usage.CacheCreationInputTokens ?? 0);
        long saida = resposta.Usage.OutputTokens;
        if (resposta.StopReason == "refusal")
            return new(p.Id, null, $"o modelo recusou: {resposta.StopDetails?.Category}", entrada, saida);
        if (resposta.StopReason == "max_tokens")
            return new(p.Id, null, "resposta cortada por limite de tokens", entrada, saida);
        var texto = string.Concat(resposta.Content.Select(b => b.Value).OfType<Beta.BetaTextBlock>().Select(t => t.Text));
        return new(p.Id, texto, null, entrada, saida);
    }

    private async Task<IReadOnlyList<RespostaIa>> EmLote(IReadOnlyList<PedidoIa> pedidos, CancellationToken ct)
    {
        var lote = await _cliente.Messages.Batches.Create(new BatchCreateParams
        {
            Requests = pedidos.Select(p => new Request
            {
                CustomID = p.Id,
                Params = new Params
                {
                    Model = _modelo,
                    MaxTokens = 16000,
                    System = p.Sistema,
                    OutputConfig = new OutputConfig
                    {
                        Effort = _esforco,
                        Format = new JsonOutputFormat { Schema = p.Esquema.ToDictionary(k => k.Key, k => k.Value) },
                    },
                    Messages = [new UserMessageParam { Content = p.Usuario }],
                },
            }).ToList(),
        }, cancellationToken: ct);
        Console.WriteLine($"lote {lote.ID} enviado com {pedidos.Count} pedidos; aguardando…");

        var limite = DateTime.UtcNow + _esperaMaxima;
        while (true)
        {
            var estado = await _cliente.Messages.Batches.Retrieve(lote.ID, cancellationToken: ct);
            if (estado.ProcessingStatus == "ended") break;
            if (DateTime.UtcNow > limite)
            {
                await _cliente.Messages.Batches.Cancel(lote.ID, cancellationToken: ct);
                throw new TimeoutException($"lote {lote.ID} não terminou em {_esperaMaxima.TotalHours:0.#} h; cancelado");
            }
            await Task.Delay(TimeSpan.FromSeconds(30), ct);
        }

        // resultados chegam em qualquer ordem: casar pelo id
        var porId = new Dictionary<string, RespostaIa>();
        await foreach (var item in _cliente.Messages.Batches.ResultsStreaming(lote.ID, cancellationToken: ct))
        {
            if (item.Result.TryPickSucceeded(out var ok))
            {
                var m = ok.Message;
                long entrada = m.Usage.InputTokens + (m.Usage.CacheReadInputTokens ?? 0) + (m.Usage.CacheCreationInputTokens ?? 0);
                string? erro = m.StopReason == "refusal" ? $"o modelo recusou: {m.StopDetails?.Category}"
                    : m.StopReason == "max_tokens" ? "resposta cortada por limite de tokens" : null;
                var texto = erro is null ? string.Concat(m.Content.Select(b => b.Value).OfType<TextBlock>().Select(t => t.Text)) : null;
                porId[item.CustomID] = new(item.CustomID, texto, erro, entrada, m.Usage.OutputTokens);
            }
            else
            {
                porId[item.CustomID] = new(item.CustomID, null, "pedido do lote falhou: " + item.Result.Value?.GetType().Name, 0, 0);
            }
        }
        return pedidos.Select(p => porId.GetValueOrDefault(p.Id) ?? new RespostaIa(p.Id, null, "sem resultado no lote", 0, 0)).ToList();
    }
}

/// <summary>
/// Modo manual: em vez de chamar a API, grava cada pedido em &lt;pasta&gt;/pedidos/&lt;id&gt;.json e lê a resposta de
/// &lt;pasta&gt;/respostas/&lt;id&gt;.json. Quem responde pode ser uma sessão do Claude Code na máquina de quem roda,
/// seguindo o mesmo prompt e o mesmo esquema. A validação automática é a mesma do modo pela API.
/// </summary>
public sealed class ArquivoIa(string pasta, string nome) : IModeloIa
{
    private static readonly JsonSerializerOptions Json = new() { WriteIndented = true, Encoder = System.Text.Encodings.Web.JavaScriptEncoder.UnsafeRelaxedJsonEscaping };

    public string Nome => nome;
    public string Modo => "manual";
    public List<string> Pendentes { get; } = new();

    public Task<IReadOnlyList<RespostaIa>> Gerar(IReadOnlyList<PedidoIa> pedidos, CancellationToken ct = default)
    {
        var dirPedidos = Path.Combine(pasta, "pedidos");
        var dirRespostas = Path.Combine(pasta, "respostas");
        Directory.CreateDirectory(dirPedidos);
        Directory.CreateDirectory(dirRespostas);
        var r = new List<RespostaIa>();
        foreach (var p in pedidos)
        {
            var arqResp = Path.Combine(dirRespostas, p.Id + ".json");
            var arqPed = Path.Combine(dirPedidos, p.Id + ".json");
            if (File.Exists(arqResp))
            {
                var texto = File.ReadAllText(arqResp);
                try { JsonDocument.Parse(texto).Dispose(); }
                catch (JsonException ex) { r.Add(new(p.Id, null, $"resposta em {arqResp} não é JSON válido: {ex.Message}", 0, 0)); continue; }
                r.Add(new(p.Id, texto, null, 0, 0));
                // pedido respondido sai da fila; a resposta fica como registro
                if (File.Exists(arqPed)) File.Delete(arqPed);
                continue;
            }
            File.WriteAllText(arqPed, JsonSerializer.Serialize(new
            {
                instrucoes = "Responda gravando em respostas/" + p.Id + ".json um JSON que siga exatamente 'esquema', seguindo 'sistema' sobre o conteúdo de 'usuario'.",
                sistema = p.Sistema,
                usuario = p.Usuario,
                esquema = p.Esquema,
            }, Json));
            Pendentes.Add(arqPed);
            r.Add(new(p.Id, null, "pendente: aguardando resposta em " + arqResp, 0, 0));
        }
        return Task.FromResult<IReadOnlyList<RespostaIa>>(r);
    }
}
