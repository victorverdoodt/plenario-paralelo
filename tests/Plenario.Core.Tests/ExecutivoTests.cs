using System.Text.Json;
using Plenario.Ingest;

namespace Plenario.Core.Tests;

public class ExecutivoTests
{
    [Fact]
    public void Le_indice_de_decretos_do_planalto()
    {
        const string html = """
            <p><a href="decreto/d13196.htm">Decreto nº 13.196, de 2.12.2026</a><br>
            Publicado no DOU de 3.12.2026 Regulamenta o Programa Especial de Sustentabilidade.</p>
            <p><a href="decreto/D13195.htm">Decreto nº 13.195, de 1º.12.2026</a> Publicado no DOU de 3.12.2026 Altera o Decreto nº 6.641.</p>
            <p><a href="decreto/d13194.htm">Decreto nº 13.194, de 2.12.2026</a> Publicado no DOU de 2.12.2026 - Edição extra
            Regulamenta a CBS.</p>
            """;
        var atos = IngestorExecutivo.ParseIndiceDecretos(html, "https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/");
        Assert.Equal(new[] { "decreto:13195-2026", "decreto:13194-2026", "decreto:13196-2026" }, atos.Select(a => a.Id));
        Assert.Equal(new DateOnly(2026, 12, 1), atos[0].Data); // "1º.12.2026"
        Assert.Equal("Altera o Decreto nº 6.641", atos[0].Ementa);
        Assert.Equal("Regulamenta a CBS", atos[1].Ementa);
        Assert.Equal("https://www.planalto.gov.br/ccivil_03/_ato2023-2026/2026/decreto/d13196.htm", atos[2].Url);
    }

    [Theory]
    [InlineData(2026, "_ato2023-2026/2026")]
    [InlineData(2027, "_ato2027-2030/2027")]
    [InlineData(2022, "_ato2019-2022/2022")]
    public void Pasta_do_mandato_no_planalto(int ano, string trecho) =>
        Assert.Contains(trecho, IngestorExecutivo.UrlIndiceDecretos(ano));

    [Fact]
    public void Camara_anual_junta_os_quatro_arquivos()
    {
        using var vot = JsonDocument.Parse("""
            { "dados": [
              { "id": "1-1", "data": "2025-03-10", "idOrgao": 180, "siglaOrgao": "PLEN", "aprovacao": 1, "votosSim": 0, "votosNao": 0, "votosOutros": 0, "descricao": "Aprovado o Substitutivo." },
              { "id": "1-2", "data": "2025-03-10", "idOrgao": 180, "siglaOrgao": "PLEN", "aprovacao": 0, "descricao": "Rejeitado o Requerimento de retirada de pauta." },
              { "id": "9-9", "data": "2025-03-10", "idOrgao": 2003, "siglaOrgao": "CCJC", "aprovacao": 1, "descricao": "Aprovado o Parecer." } ] }
            """);
        using var props = JsonDocument.Parse("""
            { "dados": [ { "idVotacao": "1-1", "proposicao_": { "siglaTipo": "PL", "numero": 759, "ano": 2015 } },
                         { "idVotacao": "9-9", "proposicao_": { "siglaTipo": "PL", "numero": 1, "ano": 2020 } } ] }
            """);
        using var ori = JsonDocument.Parse("""
            { "dados": [ { "idVotacao": "1-1", "siglaBancada": "Governo", "orientacao": "Sim" },
                         { "idVotacao": "1-1", "siglaBancada": "Oposição", "orientacao": "Não" } ] }
            """);
        using var votos = JsonDocument.Parse("""
            { "dados": [ { "idVotacao": "1-1", "voto": "Sim", "deputado_": { "id": 1, "nome": "A", "siglaPartido": "X", "siglaUf": "BA" } },
                         { "idVotacao": "1-1", "voto": "Não", "deputado_": { "id": 2, "nome": "B", "siglaPartido": "Y", "siglaUf": "SP" } },
                         { "idVotacao": "1-1", "voto": "Sim", "deputado_": { "id": 3, "nome": "C", "siglaPartido": "Y", "siglaUf": "SP" } } ] }
            """);
        var r = IngestorCamaraAnual.Montar(vot.RootElement, props.RootElement, ori.RootElement, votos.RootElement);
        Assert.Equal(2, r.Count); // a da comissão fica de fora
        var merito = r.Single(v => v.Id == "camara:1-1");
        Assert.False(merito.Procedimental);
        Assert.Equal(new[] { "PL-759-2015" }, merito.Proposicoes);
        Assert.Equal("sim", merito.Orientacoes["Governo"]);
        Assert.Equal((2, 1), (merito.Placar.Sim, merito.Placar.Nao));
        Assert.True(r.Single(v => v.Id == "camara:1-2").Procedimental);
    }

    [Theory]
    [InlineData("Aprovado o Requerimento de Urgência (Art. 155 do RICD).", true)]
    [InlineData("Rejeitado o Requerimento de adiamento da votação por 2 sessões.", true)]
    [InlineData("Aprovada a Redação Final.", false)]
    [InlineData("Aprovado o Substitutivo ao Projeto de Lei.", false)]
    public void Classifica_procedimento(string descricao, bool esperado) =>
        Assert.Equal(esperado, Classificacao.EhProcedimental(descricao));
}

public class DecretosSenadoTests
{
    [Fact]
    public void LeAListaDeLegislacaoDoSenado()
    {
        var xml = """
        <ListaDocumento><Metadados><Versao>04/12/2026</Versao></Metadados><documentos>
          <documento id="40123"><tipo>DEC-n</tipo><descricao>Decreto</descricao><numero>13.196</numero><norma>DEC-13196-2026-12-02</norma>
            <normaNome>Decreto nº 13.196 de 02/12/2026</normaNome><ementa>Regulamenta o programa PRESIQ.</ementa>
            <dataassinatura>2026-12-02</dataassinatura><anoassinatura>2026</anoassinatura></documento>
          <documento id="40124"><numero>13.194</numero><ementa>Altera o Decreto nº 12.955.</ementa><dataassinatura>02/12/2026</dataassinatura></documento>
          <documento id="2"><numero>13.162</numero><ementa>Data errada na base.</ementa><dataassinatura>13/12/2026</dataassinatura></documento>
          <documento id="1"><numero>9.999</numero><ementa>De outro ano.</ementa><dataassinatura>2019-01-01</dataassinatura></documento>
        </documentos></ListaDocumento>
        """;
        var atos = Plenario.Ingest.IngestorExecutivo.ParseListaSenado(xml, 2026, new DateOnly(2026, 12, 4));
        Assert.Equal(2, atos.Count);
        var d = atos.Single(a => a.Numero == "13196");
        Assert.Equal("decreto:13196-2026", d.Id);
        Assert.Equal(new DateOnly(2026, 12, 2), d.Data);
        Assert.Equal("https://legis.senado.leg.br/norma/40123", d.Url);
        Assert.Equal("Regulamenta o programa PRESIQ.", d.Ementa);
    }
}
