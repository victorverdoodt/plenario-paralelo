using System.Globalization;
using System.Text.Json;
using Plenario.Core.Modelo;

namespace Plenario.Ingest;

/// <summary>
/// Carga anual da Câmara pelos arquivos em lote (https://dadosabertos.camara.leg.br/swagger/arquivos.html):
/// votacoes, votacoesProposicoes, votacoesOrientacoes e votacoesVotos de um ano, em quatro downloads,
/// em vez de duas chamadas da API por votação. A API fica para a atualização diária.
/// </summary>
public sealed class IngestorCamaraAnual
{
    public const string Base = "https://dadosabertos.camara.leg.br/arquivos";
    private readonly ClienteHttp _http;

    public IngestorCamaraAnual(ClienteHttp http) => _http = http;

    public static string Url(string conjunto, int ano) => $"{Base}/{conjunto}/json/{conjunto}-{ano}.json";

    public async Task<List<Votacao>> Ano(int ano, CancellationToken ct = default)
    {
        using var votacoes = await _http.GetJson(Url("votacoes", ano), ct);
        using var proposicoes = await _http.GetJson(Url("votacoesProposicoes", ano), ct);
        using var orientacoes = await _http.GetJson(Url("votacoesOrientacoes", ano), ct);
        using var votos = await _http.GetJson(Url("votacoesVotos", ano), ct);
        return Montar(votacoes.RootElement, proposicoes.RootElement, orientacoes.RootElement, votos.RootElement);
    }

    /// <summary>Junta os quatro arquivos. Só fica o Plenário (idOrgao 180 / PLEN).</summary>
    public static List<Votacao> Montar(JsonElement votacoes, JsonElement proposicoes, JsonElement orientacoes, JsonElement votos)
    {
        var porId = new Dictionary<string, Votacao>();
        foreach (var v in votacoes.Arr("dados"))
        {
            if (v.Str("siglaOrgao") != "PLEN" && v.Int("idOrgao") != 180) continue;
            var id = v.Str("id");
            if (id is null) continue;
            var descricao = v.Str("descricao");
            porId[id] = new Votacao
            {
                Id = "camara:" + id,
                Casa = "camara",
                Url = v.Str("uri") ?? $"{IngestorCamara.Base}/votacoes/{id}",
                Data = DateOnly.Parse((v.Str("data") ?? v.Str("dataHoraRegistro")!)[..10], CultureInfo.InvariantCulture),
                Descricao = descricao,
                Aprovada = v.Int("aprovacao") switch { 1 => true, 0 => false, _ => null },
                Procedimental = Classificacao.EhProcedimental(descricao),
                Placar = new Placar { Sim = v.Int("votosSim") ?? 0, Nao = v.Int("votosNao") ?? 0, Outros = v.Int("votosOutros") ?? 0 },
            };
        }

        foreach (var p in proposicoes.Arr("dados"))
        {
            if (p.Str("idVotacao") is not { } idv || !porId.TryGetValue(idv, out var vot)) continue;
            var prop = p.TryGetProperty("proposicao_", out var pr) ? pr : p;
            var sigla = prop.Str("siglaTipo") ?? p.Str("proposicao_siglaTipo");
            var numero = prop.Str("numero") ?? p.Str("proposicao_numero");
            var ano = prop.Int("ano") ?? p.Int("proposicao_ano");
            if (sigla != null && numero != null && ano != null)
            {
                var pid = IdProposicao.Normalizar(sigla, numero, ano.Value);
                if (!vot.Proposicoes.Contains(pid)) vot.Proposicoes.Add(pid);
            }
        }

        foreach (var o in orientacoes.Arr("dados"))
            if (o.Str("idVotacao") is { } idv && porId.TryGetValue(idv, out var vot) && o.Str("siglaBancada") is { } bancada)
                vot.Orientacoes[bancada] = NormalizarVoto.De(o.Str("orientacao"));

        var temNominal = new HashSet<string>();
        foreach (var x in votos.Arr("dados"))
        {
            if (x.Str("idVotacao") is not { } idv || !porId.TryGetValue(idv, out var vot)) continue;
            if (temNominal.Add(idv)) vot.Placar = new Placar();
            var dep = x.TryGetProperty("deputado_", out var d) ? d : x;
            string? Campo(string nome) => dep.Str(nome) ?? x.Str("deputado_" + nome);
            var nv = new VotoParlamentar
            {
                Parlamentar = "camara:" + Campo("id"),
                Nome = Campo("nome") ?? "",
                Partido = Campo("siglaPartido"),
                Uf = Campo("siglaUf"),
                Voto = NormalizarVoto.De(x.Str("voto")),
            };
            vot.Nominais.Add(nv);
            switch (nv.Voto)
            {
                case "sim": vot.Placar.Sim++; break;
                case "nao": vot.Placar.Nao++; break;
                case "abstencao": vot.Placar.Abstencao++; break;
                default: vot.Placar.Outros++; break;
            }
        }
        return porId.Values.OrderBy(v => v.Data).ThenBy(v => v.Id, StringComparer.Ordinal).ToList();
    }
}
