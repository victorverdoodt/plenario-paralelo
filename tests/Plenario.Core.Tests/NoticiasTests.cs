using System.Text.Json;
using Plenario.Core.Config;
using Plenario.Core.Modelo;
using Plenario.Ingest;
using Plenario.Ingest.Ia;
using Xunit;

namespace Plenario.Core.Tests;

public class NoticiasTests
{
    private static readonly FonteNoticias Agencia = new() { Id = "agencia-brasil", Qualidade = "agencia" };
    private static readonly FonteNoticias Senado = new() { Id = "agencia-senado", Qualidade = "agencia" };
    private static readonly FonteNoticias Gov = new() { Id = "gov-br", Qualidade = "governo" };

    // Trecho no formato do feed da Agência Brasil (RFC 822 com fuso numérico, HTML escapado).
    private const string RssAgenciaBrasil = """
        <?xml version="1.0" encoding="utf-8"?>
        <rss version="2.0" xml:base="https://agenciabrasil.ebc.com.br/feed/ultimasnoticias/feed.xml" xmlns:dc="http://purl.org/dc/elements/1.1/">
          <channel><title>Agência Brasil</title><link>https://agenciabrasil.ebc.com.br</link><description>x</description>
            <item>
              <title>Chuvas interditam rodovias no Sul </title>
              <link>https://agenciabrasil.ebc.com.br/geral/noticia/2026-12/chuvas-interditam?utm_source=rss</link>
              <description>&lt;p&gt;Defesa Civil &amp;amp; bombeiros atuam em 30 cidades.&lt;/p&gt;</description>
              <pubDate>Thu, 03 Dec 2026 22:30:00 -0300</pubDate>
              <imagem-destaque>x.jpg</imagem-destaque>
            </item>
          </channel>
        </rss>
        """;

    // No formato do feed da Agência Senado: data ISO e uma tag quebrada que derruba o parser XML estrito.
    private const string RssSenadoQuebrado = """
        <rss version="2.0"><channel><title>Senado</title>
          <item>
            <title>Em sessão especial, biomédicos pedem piso salarial</title>
            <link>https://www12.senado.leg.br/noticias/materias/2026/12/03/biomedicos</link>
            <description><p">Sessão no Plenário.</description>
            <pubDate>2026-12-03T21:10:54Z</pubDate>
          </item>
          <item>
            <title>Chuvas interditam rodovias no Sul</title>
            <link>https://www12.senado.leg.br/noticias/materias/2026/12/03/chuvas</link>
            <pubDate>2026-12-03T23:00:00Z</pubDate>
          </item>
        </channel></rss>
        """;

    [Fact]
    public void LeRssComDataRfc822EHtmlEscapado()
    {
        var n = Assert.Single(LeitorFeed.Ler(RssAgenciaBrasil, Agencia));
        Assert.Equal("Chuvas interditam rodovias no Sul", n.Titulo);
        Assert.Equal("Defesa Civil & bombeiros atuam em 30 cidades.", n.Resumo);
        Assert.Equal("https://agenciabrasil.ebc.com.br/geral/noticia/2026-12/chuvas-interditam", n.Url);
        Assert.Equal(new DateTimeOffset(2026, 12, 4, 1, 30, 0, TimeSpan.Zero), n.Publicada.ToUniversalTime());
        Assert.Equal("agencia", n.Qualidade);
    }

    [Fact]
    public void FeedQuebradoAindaELido()
    {
        var itens = LeitorFeed.Ler(RssSenadoQuebrado, Senado);
        Assert.Equal(2, itens.Count);
        Assert.Equal(new DateTimeOffset(2026, 12, 3, 21, 10, 54, TimeSpan.Zero), itens[0].Publicada);
    }

    [Fact]
    public void LeAtom()
    {
        const string atom = """
            <feed xmlns="http://www.w3.org/2005/Atom"><title>t</title>
              <entry><title>IPCA de novembro</title><link rel="alternate" href="https://exemplo.gov.br/ipca"/>
                <published>2026-12-04T09:00:00-03:00</published><summary>0,3%</summary></entry>
            </feed>
            """;
        var n = Assert.Single(LeitorFeed.Ler(atom, Gov));
        Assert.Equal("https://exemplo.gov.br/ipca", n.Url);
        Assert.Equal("0,3%", n.Resumo);
    }

    [Fact]
    public void MesmaNoticiaEmDuasFontesViraUma()
    {
        var todas = LeitorFeed.Ler(RssAgenciaBrasil, Agencia).Concat(LeitorFeed.Ler(RssSenadoQuebrado, Senado));
        var unicas = ColetorNoticias.Deduplicar(todas);
        Assert.Equal(2, unicas.Count);
        Assert.Single(unicas, n => n.Titulo.StartsWith("Chuvas"));
    }

    [Fact]
    public void IdDaNoticiaEEstavel()
    {
        var a = LeitorFeed.Ler(RssAgenciaBrasil, Agencia)[0];
        var b = LeitorFeed.Ler(RssAgenciaBrasil, Agencia)[0];
        Assert.Equal(a.Id, b.Id);
        Assert.Equal(12, a.Id.Length);
    }
}

public class PautaTests
{
    // Formato real de /eventos/{id}/pauta (chaves conferidas na API em 2026-12-04).
    private const string PautaJson = """
        {"dados":[
          {"ordem":1,"topico":"Requerimentos de Urgência","regime":"Urgência (Art. 155, RICD)","titulo":"REQ 4559/2026",
           "proposicao_":{"id":2660334,"siglaTipo":"REQ","numero":4559,"ano":2026,"ementa":"Requer urgência"},
           "proposicaoRelacionada_":{"id":2515664,"siglaTipo":"PL","codTipo":"139","numero":"2500","ano":"2025","ementa":"Altera a Lei de Execução Penal"},
           "uriVotacao":"x","situacaoItem":"Aprovado"},
          {"ordem":2,"topico":"Matéria sobre a mesa","regime":"Urgência","titulo":"PL 1087/2025",
           "proposicao_":{"id":2487436,"siglaTipo":"PL","numero":1087,"ano":2025,"ementa":"Altera o Imposto de Renda"},
           "proposicaoRelacionada_":null,"situacaoItem":"Em discussão"}
        ]}
        """;

    [Fact]
    public void RequerimentoDeUrgenciaApontaParaOProjeto()
    {
        using var doc = JsonDocument.Parse(PautaJson);
        var itens = IngestorPautaCamara.MapearPauta(doc.RootElement, "85631", new DateOnly(2026, 12, 3));
        Assert.Equal(2, itens.Count);
        Assert.Equal("PL-2500-2025", itens[0].Proposicao);
        Assert.Equal("urgencia", itens[0].Motivo);
        Assert.Equal("PL 2500/2025", itens[0].Sigla);
        Assert.Equal("PL-1087-2025", itens[1].Proposicao);
        Assert.Equal("pauta", itens[1].Motivo);
        Assert.Contains("2487436", itens[1].Url);
    }

    private static Votacao Votacao(string id, DateOnly data, bool procedimental, bool aprovada, string prop, string casa = "camara") => new()
    {
        Id = id, Casa = casa, Data = data, Procedimental = procedimental, Aprovada = aprovada, Proposicoes = { prop },
    };

    [Fact]
    public void FicaAbertaAteACamaraVotarOMerito()
    {
        var pauta = new[]
        {
            new ItemPauta { Proposicao = "PL-1-2026", Sigla = "PL 1/2026", Data = new(2026, 12, 1) },
            new ItemPauta { Proposicao = "PL-1-2026", Sigla = "PL 1/2026", Data = new(2026, 12, 3) },
            new ItemPauta { Proposicao = "PL-2-2026", Sigla = "PL 2/2026", Data = new(2026, 12, 2) },
        };
        var votacoes = new[]
        {
            Votacao("camara:a", new(2026, 12, 3), procedimental: true, aprovada: true, "PL-1-2026"), // urgência: não fecha
            Votacao("camara:b", new(2026, 12, 4), procedimental: false, aprovada: false, "PL-1-2026"),
            Votacao("camara:c", new(2025, 5, 1), procedimental: false, aprovada: true, "PL-2-2026"),  // anterior à abertura
        };
        var r = Pauta.Abertas(pauta, votacoes, new HashSet<string> { "PL-2-2026" });
        var p1 = r.Single(x => x.Id == "PL-1-2026");
        Assert.Equal("encerrada", p1.Estado);
        Assert.Equal(new DateOnly(2026, 12, 4), p1.EncerradaEm);
        Assert.False(p1.AprovadaNaCamara);
        Assert.Equal(new DateOnly(2026, 12, 1), p1.AbertaDesde);
        var p2 = r.Single(x => x.Id == "PL-2-2026");
        Assert.Equal("aberta", p2.Estado);
        Assert.True(p2.Catalogada);
    }

    [Fact]
    public void VotacoesDecisivasSaoAUltimaDeMeritoEmCadaCasa()
    {
        var v = new[]
        {
            Votacao("camara:1", new(2026, 1, 1), false, true, "PL-9-2026"),
            Votacao("camara:2", new(2026, 1, 2), false, true, "PL-9-2026"),
            Votacao("camara:3", new(2026, 1, 3), true, true, "PL-9-2026"),
            Votacao("senado:1", new(2026, 2, 1), false, true, "PL-9-2026", "senado"),
        };
        Assert.Equal(new[] { "camara:2", "senado:1" }, Pauta.VotacoesDecisivas("PL-9-2026", v));
    }
}

public class CatalogadorTests
{
    private sealed class IaFalsa(string resposta) : IModeloIa
    {
        public string Nome => "ia-falsa";
        public string? UltimaEntrada { get; private set; }
        public Task<IReadOnlyList<RespostaIa>> Gerar(IReadOnlyList<PedidoIa> pedidos, CancellationToken ct = default)
        {
            UltimaEntrada = pedidos[^1].Usuario;
            return Task.FromResult<IReadOnlyList<RespostaIa>>(pedidos.Select(p => new RespostaIa(p.Id, resposta, null, 1000, 200)).ToList());
        }
    }

    private static readonly List<IndicadorConfig> Indicadores = new()
    {
        new() { Id = "desemprego", Nome = "Desocupação", Unidade = "%", Inicial = 6.5 },
        new() { Id = "inflacao", Nome = "IPCA 12 meses", Unidade = "%", Inicial = 4.56 },
    };

    private static readonly PromptVersionado Prompt = new("prompts/teste.md", "instruções", "abc123");
    private static readonly DateTimeOffset Agora = new(2026, 12, 4, 9, 0, 0, TimeSpan.Zero);

    private static Noticia N(string id, string fonte, string qualidade) => new()
    {
        Id = id, Fonte = fonte, Qualidade = qualidade, Titulo = "t " + id, Url = $"https://exemplo/{id}", Publicada = Agora,
    };

    [Fact]
    public async Task ValidacaoCortaRecusaEAnota()
    {
        const string resposta = """
            {"choques":[
              {"titulo":"Enchente fecha fábricas no RS","descricao":"d","noticias":["n1","n2"],"locais":["RS","XX"],
               "efeitos":[
                 {"indicador":"desemprego","tipo":"absoluto","valor":2.0,"defasagem_dias":0,"duracao_dias":5000,"persistente":false},
                 {"indicador":"pib_inventado","tipo":"absoluto","valor":1,"defasagem_dias":0,"duracao_dias":10,"persistente":false}],
               "confianca":"media"},
              {"titulo":"Só comunicado do governo","descricao":"d","noticias":["g1"],"locais":[],
               "efeitos":[{"indicador":"inflacao","tipo":"absoluto","valor":-0.1,"defasagem_dias":0,"duracao_dias":30,"persistente":false}],
               "confianca":"baixa"},
              {"titulo":"Notícia inventada","descricao":"d","noticias":["nao-existe"],"locais":[],
               "efeitos":[{"indicador":"inflacao","tipo":"absoluto","valor":0.1,"defasagem_dias":0,"duracao_dias":30,"persistente":false}],
               "confianca":"alta"}
            ]}
            """;
        var cat = new Catalogador(new IaFalsa(resposta), new ConfigIa(), Indicadores, () => Agora);
        var usadas = new HashSet<string>();
        var r = await cat.ChoquesDoDia(new DateOnly(2026, 12, 3),
            new() { N("n1", "agencia-brasil", "agencia"), N("n2", "g1-economia", "imprensa"), N("g1", "gov-br", "governo") },
            Prompt, usadas);

        var c = Assert.Single(r.Aceitos);
        Assert.Equal("noticia-2026-12-03-enchente-fecha-fabricas-no-rs", c.Id);
        Assert.Equal(new[] { "RS" }, c.Locais);
        var e = Assert.Single(c.Efeitos);
        Assert.Equal(0.325, e.Valor, 6);               // 5% de 6,5
        Assert.Equal(1095, e.DuracaoDias);
        Assert.Equal(2, c.Fontes.Count);
        Assert.Contains(c.Auditoria!.Ajustes, x => x.Contains("pib_inventado"));
        Assert.Contains(c.Auditoria.Ajustes, x => x.Contains("XX"));
        Assert.Equal("ia-falsa", c.Auditoria.Modelo);
        Assert.Equal("abc123", c.Auditoria.PromptSha256);
        Assert.Equal(2, r.Recusados.Count);
        Assert.Contains("n1", usadas);
    }

    [Fact]
    public async Task ChoqueGravadoVoltaComoChoque()
    {
        const string resposta = """
            {"choques":[{"titulo":"Geada atinge café","descricao":"d","noticias":["n1"],"locais":["MG"],
              "efeitos":[{"indicador":"inflacao","tipo":"absoluto","valor":0.1,"defasagem_dias":15,"duracao_dias":90,"persistente":false}],
              "confianca":"media"}]}
            """;
        var cat = new Catalogador(new IaFalsa(resposta), new ConfigIa(), Indicadores, () => Agora);
        var r = await cat.ChoquesDoDia(new DateOnly(2026, 7, 1), new() { N("n1", "agencia-brasil", "agencia") }, Prompt, new HashSet<string>());
        var yaml = EscritorYaml.Choque(r.Aceitos[0]);
        var lido = CarregadorCenario.Yaml.Deserialize<Choque>(yaml);
        Assert.Equal(new DateOnly(2026, 7, 1), lido.Data);
        Assert.Equal(15, lido.Efeitos[0].DefasagemDias);
        Assert.Equal("https://exemplo/n1", lido.Fontes[0].Url);
        Assert.Equal("2026-12-04T09:00:00Z", lido.Auditoria!.GeradoEm);
    }

    [Fact]
    public async Task PedidoDeChoquesFiltraFeedsAvisaOQueJaECobertoEDevolveAResposta()
    {
        const string resposta = """
            {"choques":[],"descartadas":[{"noticia":"n1","motivo":"já coberto pela série do dólar"}]}
            """;
        var ia = new IaFalsa(resposta);
        var cfg = new ConfigIa();
        cfg.Noticias.FontesIgnoradas = new() { "folha-poder" };
        var cat = new Catalogador(ia, cfg, Indicadores, () => Agora, new[] { "Dólar comercial (venda) → inflacao" });
        var r = await cat.ChoquesDoDia(new DateOnly(2026, 12, 4),
            new() { N("n1", "g1-economia", "imprensa"), N("p1", "folha-poder", "imprensa") }, Prompt, new HashSet<string>());

        Assert.Empty(r.Aceitos);
        Assert.False(r.ChamadaFalhou);
        Assert.Equal(1, r.Enviadas);
        Assert.Contains("descartadas", r.Resposta);
        Assert.Contains("Dólar comercial (venda) → inflacao", ia.UltimaEntrada);
        Assert.Contains("n1", ia.UltimaEntrada);
        Assert.DoesNotContain("p1", ia.UltimaEntrada);
        Assert.Equal(64, r.EntradaSha256!.Length);
    }

    private sealed class IaSemCota : IModeloIa
    {
        public string Nome => "ia-sem-cota";
        public Task<IReadOnlyList<RespostaIa>> Gerar(IReadOnlyList<PedidoIa> pedidos, CancellationToken ct = default) =>
            Task.FromResult<IReadOnlyList<RespostaIa>>(pedidos.Select(p => new RespostaIa(p.Id, null, "limite de 20 pedidos por dia", 0, 0)).ToList());
    }

    [Fact]
    public async Task SemCotaODiaFicaPendente()
    {
        var cat = new Catalogador(new IaSemCota(), new ConfigIa(), Indicadores, () => Agora);
        var r = await cat.ChoquesDoDia(new DateOnly(2026, 12, 4), new() { N("n1", "g1-economia", "imprensa") }, Prompt, new HashSet<string>());
        Assert.True(r.ChamadaFalhou);
        Assert.Null(r.Resposta);
    }

    [Fact]
    public async Task ProposicaoECatalogadaAsCegas()
    {
        const string resposta = """
            {"titulo":"Muda a correção do FGTS","resumo":"r","argumentos_favor":["a","b"],"argumentos_contra":["c","d"],
             "posicao":{"economica":1.7,"social":0},"locais":[],"confianca":"baixa",
             "efeitos":[{"indicador":"inflacao","tipo":"relativo","valor":0.5,"defasagem_dias":30,"duracao_dias":365,"persistente":true}]}
            """;
        var ia = new IaFalsa(resposta);
        var cat = new Catalogador(ia, new ConfigIa(), Indicadores, () => Agora);
        var texto = new TextoProposicao("PL-10-2026", "PL 10/2026",
            "Altera a Lei 8.036. Autor: Deputado Fulano de Tal (PXYZ-SP)", null, "FGTS", "https://camara/inteiro.pdf");
        var p = await cat.CatalogarProposicao(texto, Prompt, "https://camara/ficha");

        Assert.DoesNotContain("Fulano", ia.UltimaEntrada);
        Assert.DoesNotContain("PXYZ", ia.UltimaEntrada);
        Assert.Equal(1, p.Posicao["economica"]);
        Assert.Equal(0.15, p.Efeitos[0].Valor, 6);
        Assert.Equal("automatico", p.Status);
        Assert.Empty(p.Votacoes);   // liga sozinha às votações quando a Câmara votar

        var lido = CarregadorCenario.Yaml.Deserialize<Proposicao>(EscritorYaml.Proposicao(p));
        Assert.Equal("PL-10-2026", lido.Id);
        Assert.Equal(2, lido.ArgumentosContra.Count);
        Assert.Equal(2, lido.Fontes.Count);
    }
}
