using System.Collections.Concurrent;
using System.Net;
using System.Text;
using Plenario.Ingest;

namespace Plenario.Core.Tests;

public class ColetaCamaraTests
{
    sealed class ApiFalsa : HttpMessageHandler
    {
        public ConcurrentBag<string> Pedidos { get; } = new();
        int _aoMesmoTempo, _pico;
        public int Pico => _pico;

        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
        {
            var url = req.RequestUri!.ToString();
            Pedidos.Add(url);
            var agora = Interlocked.Increment(ref _aoMesmoTempo);
            int p; while ((p = _pico) < agora && Interlocked.CompareExchange(ref _pico, agora, p) != p) { }
            await Task.Delay(20, ct);
            Interlocked.Decrement(ref _aoMesmoTempo);
            string corpo;
            if (url.Contains("/votacoes?"))
                corpo = """{ "dados": [ { "id": "1-1", "data": "2026-11-20" }, { "id": "1-2", "data": "2026-11-29" }, { "id": "1-3", "data": "2026-11-21" }, { "id": "1-4", "data": "2026-11-22" } ], "links": [] }""";
            else if (url.EndsWith("/votos") || url.EndsWith("/orientacoes"))
                corpo = """{ "dados": [] }""";
            else
            {
                var id = url[(url.LastIndexOf('/') + 1)..];
                corpo = $$"""{ "dados": { "id": "{{id}}", "data": "2026-11-20", "aprovacao": 1 } }""";
            }
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent(corpo, Encoding.UTF8, "application/json") };
        }
    }

    [Fact]
    public async Task Pula_as_ja_gravadas_antigas_refaz_as_recentes_e_detalha_em_paralelo()
    {
        var api = new ApiFalsa();
        var ing = new IngestorCamara(new ClienteHttp(new HttpClient(api), TimeSpan.Zero)) { Paralelo = 4 };
        var conhecidas = new HashSet<string> { "camara:1-1", "camara:1-2" };
        var r = await ing.Votacoes(new DateOnly(2026, 11, 15), new DateOnly(2026, 11, 30), default, conhecidas, new DateOnly(2026, 11, 28));

        // 1-1 já gravada e antiga: não é baixada; 1-2 é recente: baixada de novo; 1-3 e 1-4 são novas
        Assert.DoesNotContain(api.Pedidos, u => u.Contains("/votacoes/1-1"));
        Assert.Contains(api.Pedidos, u => u.EndsWith("/votacoes/1-2"));
        Assert.Equal(3, r.Count);
        // a ordem da lista é mantida mesmo detalhando ao mesmo tempo
        Assert.Equal(new[] { "1-2", "1-3", "1-4" }, r.Select(v => v.Id.Split(':').Last()).ToArray());
        Assert.True(api.Pico > 1, $"esperava pedidos simultâneos, pico foi {api.Pico}");
    }

    sealed class ApiLenta : HttpMessageHandler
    {
        public int Pedidos;
        protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage req, CancellationToken ct)
        {
            Interlocked.Increment(ref Pedidos);
            await Task.Delay(TimeSpan.FromSeconds(5), ct);
            return new HttpResponseMessage(HttpStatusCode.OK) { Content = new StringContent("{}") };
        }
    }

    [Fact]
    public async Task Api_que_nao_responde_vira_falha_da_fonte_depois_de_uma_nova_tentativa()
    {
        // tempo esgotado não pode derrubar o processo (TaskCanceledException): vira HttpRequestException, que as coletas tratam
        var api = new ApiLenta();
        var http = new ClienteHttp(new HttpClient(api) { Timeout = TimeSpan.FromMilliseconds(100) }, TimeSpan.Zero);
        var ex = await Assert.ThrowsAsync<HttpRequestException>(() => http.GetJson("https://exemplo.test/x"));
        Assert.Contains("sem resposta", ex.Message);
        Assert.Equal(2, api.Pedidos);
    }
}
