namespace Plenario.Core.Modelo;

/// <summary>Uma proposição que apareceu na pauta do Plenário da Câmara num dia.</summary>
public sealed class ItemPauta
{
    /// <summary>Id normalizado da proposição, ex. "PL-2500-2025".</summary>
    public string Proposicao { get; set; } = "";
    public string? IdCamara { get; set; }
    public string Sigla { get; set; } = "";
    public string? Ementa { get; set; }
    public DateOnly Data { get; set; }
    public string? Evento { get; set; }
    public string? Regime { get; set; }
    /// <summary>"pauta": o próprio mérito está na pauta; "urgencia": entrou um requerimento de urgência para ela.</summary>
    public string Motivo { get; set; } = "pauta";
    public string? Situacao { get; set; }
    public string? Url { get; set; }
}

/// <summary>Uma proposição que o cidadão pode votar na plataforma: abre quando entra na pauta e fecha quando a Câmara vota o mérito.</summary>
public sealed class ProposicaoAberta
{
    public string Id { get; set; } = "";
    public string Sigla { get; set; } = "";
    public string? Ementa { get; set; }
    public string? Url { get; set; }
    public DateOnly AbertaDesde { get; set; }
    public DateOnly UltimaPauta { get; set; }
    public string Motivo { get; set; } = "pauta";
    public string Estado { get; set; } = "aberta";
    /// <summary>Data em que a Câmara votou o mérito (fim do prazo de voto na plataforma).</summary>
    public DateOnly? EncerradaEm { get; set; }
    public string? VotacaoCamara { get; set; }
    public bool? AprovadaNaCamara { get; set; }
    /// <summary>Se já existe um modelo de efeitos (catalogado) para a proposição.</summary>
    public bool Catalogada { get; set; }
    public string? Titulo { get; set; }
    public string? Resumo { get; set; }
    public List<string> ArgumentosFavor { get; set; } = new();
    public List<string> ArgumentosContra { get; set; } = new();
    /// <summary>Onde conferir: ficha e texto integral na Câmara, mais as fontes do modelo.</summary>
    public List<Fonte> Fontes { get; set; } = new();
}

public static class Pauta
{
    /// <summary>
    /// Junta a pauta com as votações reais. O prazo é o da Câmara: a proposição fica aberta
    /// do primeiro dia em pauta até o dia em que o Plenário da Câmara vota o mérito.
    /// </summary>
    public static List<ProposicaoAberta> Abertas(IEnumerable<ItemPauta> pauta, IEnumerable<Votacao> votacoes,
        IReadOnlySet<string> catalogadas) =>
        Abertas(pauta, votacoes, catalogadas.ToDictionary(x => x, x => new Proposicao { Id = x }));

    public static List<ProposicaoAberta> Abertas(IEnumerable<ItemPauta> pauta, IEnumerable<Votacao> votacoes,
        IReadOnlyDictionary<string, Proposicao> modelos)
    {
        var merito = votacoes
            .Where(v => v.Casa == "camara" && !v.Procedimental && v.Aprovada is not null)
            .SelectMany(v => v.Proposicoes.Select(p => (p, v)))
            .GroupBy(x => x.p)
            .ToDictionary(g => g.Key, g => g.Select(x => x.v).OrderBy(v => v.Data).ThenBy(v => v.Id, StringComparer.Ordinal).ToList());

        var r = new List<ProposicaoAberta>();
        foreach (var g in pauta.GroupBy(i => i.Proposicao).OrderBy(g => g.Key, StringComparer.Ordinal))
        {
            var itens = g.OrderBy(i => i.Data).ToList();
            var desde = itens[0].Data;
            var a = new ProposicaoAberta
            {
                Id = g.Key,
                Sigla = itens[^1].Sigla,
                Ementa = itens.LastOrDefault(i => i.Ementa != null)?.Ementa,
                Url = itens.LastOrDefault(i => i.Url != null)?.Url,
                AbertaDesde = desde,
                UltimaPauta = itens[^1].Data,
                Motivo = itens.Any(i => i.Motivo == "pauta") ? "pauta" : "urgencia",
                Catalogada = modelos.ContainsKey(g.Key),
            };
            if (modelos.TryGetValue(g.Key, out var m))
            {
                a.Titulo = string.IsNullOrEmpty(m.Titulo) ? null : m.Titulo;
                a.Resumo = m.Resumo;
                a.ArgumentosFavor = m.ArgumentosFavor;
                a.ArgumentosContra = m.ArgumentosContra;
                a.Fontes.AddRange(m.Fontes);
            }
            if (a.Url != null && !a.Fontes.Any(f => f.Url == a.Url))
                a.Fontes.Insert(0, new Fonte { Titulo = $"{a.Sigla} na Câmara dos Deputados", Url = a.Url });
            // só conta votação de mérito a partir da abertura: uma votação antiga (ex. de outro turno) não fecha a de agora
            if (merito.TryGetValue(g.Key, out var vs) && vs.FirstOrDefault(v => v.Data >= desde) is { } v)
            {
                a.Estado = "encerrada";
                a.EncerradaEm = v.Data;
                a.VotacaoCamara = v.Id;
                a.AprovadaNaCamara = v.Aprovada;
            }
            r.Add(a);
        }
        return r;
    }

    /// <summary>
    /// Votações de mérito que decidem uma proposição sem lista manual: a última de mérito em cada Casa.
    /// Assim uma proposição catalogada automaticamente entra na simulação assim que é votada.
    /// </summary>
    public static List<string> VotacoesDecisivas(string proposicao, IEnumerable<Votacao> votacoes) =>
        votacoes
            .Where(v => !v.Procedimental && v.Aprovada is not null && v.Proposicoes.Contains(proposicao))
            .GroupBy(v => v.Casa)
            .Select(g => g.OrderBy(v => v.Data).ThenBy(v => v.Id, StringComparer.Ordinal).Last())
            .OrderBy(v => v.Data).ThenBy(v => v.Id, StringComparer.Ordinal)
            .Select(v => v.Id)
            .ToList();
}
