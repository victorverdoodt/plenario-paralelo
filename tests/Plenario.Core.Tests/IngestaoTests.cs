using System.Text.Json;
using Plenario.Ingest;

namespace Plenario.Core.Tests;

public class IngestaoTests
{
    [Fact]
    public void Camara_mapeia_votacao_e_votos()
    {
        using var det = JsonDocument.Parse("""
            { "id": "2532113-40", "data": "2026-11-26", "descricao": "Aprovada a Redação Final", "aprovacao": 1,
              "proposicoesAfetadas": [ { "id": 2532113, "siglaTipo": "PDL", "numero": 366, "ano": 2025 } ] }
            """);
        using var votos = JsonDocument.Parse("""
            { "dados": [
              { "tipoVoto": "Sim", "deputado_": { "id": 1, "nome": "A", "siglaPartido": "X", "siglaUf": "BA" } },
              { "tipoVoto": "Não", "deputado_": { "id": 2, "nome": "B", "siglaPartido": "Y", "siglaUf": "SP" } },
              { "tipoVoto": "Obstrução", "deputado_": { "id": 3, "nome": "C", "siglaPartido": "Y", "siglaUf": "SP" } } ] }
            """);
        var v = IngestorCamara.Mapear(det.RootElement, votos.RootElement);
        Assert.Equal("camara:2532113-40", v.Id);
        Assert.Equal(new DateOnly(2026, 11, 26), v.Data);
        Assert.Equal(new[] { "PDL-366-2025" }, v.Proposicoes);
        Assert.True(v.Aprovada);
        Assert.Equal((1, 1, 1), (v.Placar.Sim, v.Placar.Nao, v.Placar.Outros));
        // sem evento, o link vai para a ficha da proposição, não para a API
        Assert.Equal("https://www.camara.leg.br/proposicoesWeb/fichadetramitacao?idProposicao=2532113", v.Url);
    }

    [Fact]
    public void Camara_link_da_votacao_abre_a_sessao_do_plenario()
    {
        using var d = JsonDocument.Parse("""{ "id": "1-2", "idEvento": 81726, "uriProposicaoObjeto": "https://x/proposicoes/9" }""");
        Assert.Equal("https://www.camara.leg.br/evento-legislativo/81726", IngestorCamara.UrlVotacao(d.RootElement));
        using var s = JsonDocument.Parse("""{ "id": "1-2" }""");
        Assert.EndsWith("/votacoes/1-2", IngestorCamara.UrlVotacao(s.RootElement));
    }

    [Fact]
    public void Senado_mapeia_votacao_e_votos()
    {
        using var doc = JsonDocument.Parse("""
            { "codigoSessaoVotacao": 7109, "dataSessao": "2025-11-04T00:00:00", "identificacao": "PEC 18/2025",
              "resultadoVotacao": "A", "descricaoVotacao": "Votação em primeiro turno",
              "votos": [ { "codigoParlamentar": 1, "nomeParlamentar": "S", "siglaPartidoParlamentar": "X", "siglaUFParlamentar": "RS", "siglaVotoParlamentar": "Sim" },
                         { "codigoParlamentar": 2, "nomeParlamentar": "T", "siglaPartidoParlamentar": "Z", "siglaUFParlamentar": "AM", "siglaVotoParlamentar": "Não" } ] }
            """);
        var v = IngestorSenado.Mapear(doc.RootElement);
        Assert.Equal("senado:7109", v.Id);
        Assert.Equal(new[] { "PEC-18-2025" }, v.Proposicoes);
        Assert.True(v.Aprovada);
        Assert.Equal((1, 1), (v.Placar.Sim, v.Placar.Nao));
    }
}
