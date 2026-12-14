using System.Globalization;

namespace Plenario.Core.Modelo;

/// <summary>
/// Um acontecimento de um parlamentar que vira notificação para quem o segue: um voto nominal, as ausências de um
/// dia de votações ou os gastos da cota num mês. Só dado público, publicado pela própria Casa.
/// </summary>
public sealed class EventoParlamentar
{
    /// <summary>Estável entre rodadas: "voto:camara:2233203-16", "ausencia:2026-11-03", "gasto:2026-11".</summary>
    public string Id { get; set; } = "";
    /// <summary>voto | ausencia | gasto.</summary>
    public string Tipo { get; set; } = "";
    public DateOnly Data { get; set; }
    public string Titulo { get; set; } = "";
    public string? Texto { get; set; }
    public string? Url { get; set; }
    /// <summary>
    /// Muda quando o evento muda (ex. o total do mês sobe com despesas novas): o site volta a mostrar como novo.
    /// Nulo para eventos que não mudam.
    /// </summary>
    public string? Assinatura { get; set; }
    /// <summary>Voto (sim, nao, abstencao, obstrucao) quando o tipo é voto.</summary>
    public string? Voto { get; set; }
    /// <summary>Ausência com justificativa oficial (licença ou missão), quando o tipo é ausencia.</summary>
    public bool? Justificada { get; set; }
}

public sealed class ResumoParlamentar
{
    /// <summary>Votações nominais do Plenário na janela em que o parlamentar estava em exercício.</summary>
    public int Votacoes { get; set; }
    public int Votou { get; set; }
    public int Ausente { get; set; }
    public int Justificadas { get; set; }
    /// <summary>Gasto da cota na janela, somando os meses.</summary>
    public decimal Gastos { get; set; }
}

public sealed class AtividadeParlamentar
{
    public string Id { get; set; } = "";
    public string Casa { get; set; } = "";
    public string Nome { get; set; } = "";
    public string? Partido { get; set; }
    public string? Uf { get; set; }
    public string? Foto { get; set; }
    public string? Url { get; set; }
    public DateOnly Desde { get; set; }
    public DateOnly Ate { get; set; }
    public ResumoParlamentar Resumo { get; set; } = new();
    /// <summary>Do mais recente para o mais antigo.</summary>
    public List<EventoParlamentar> Eventos { get; set; } = new();
}

/// <summary>Monta a atividade de cada parlamentar a partir das votações, da lista de quem está em exercício e dos gastos.</summary>
public static class Atividade
{
    static readonly CultureInfo PtBr = CultureInfo.GetCultureInfo("pt-BR");
    static readonly HashSet<string> VotoValido = new(StringComparer.Ordinal) { "sim", "nao", "abstencao", "obstrucao" };

    /// <param name="titulos">Título legível de cada proposição (SIGLA-N-ANO → "PL 1/2026: ..."), quando houver.</param>
    /// <param name="dias">Tamanho da janela, contada para trás a partir de <paramref name="hoje"/>.</param>
    public static List<AtividadeParlamentar> Gerar(IEnumerable<Votacao> votacoes, IEnumerable<Parlamentar> emExercicio,
        IEnumerable<GastoMensal> gastos, IReadOnlyDictionary<string, string> titulos, DateOnly hoje, int dias = 90)
    {
        var desde = hoje.AddDays(-dias);
        var janela = votacoes.Where(v => v.Data >= desde && v.Data <= hoje && v.Nominais.Count > 0)
            .OrderBy(v => v.Data).ThenBy(v => v.Id, StringComparer.Ordinal).ToList();

        // Quem pode ser seguido: a lista oficial de quem está em exercício e, se ela faltar, quem votou na janela.
        var pessoas = new Dictionary<string, AtividadeParlamentar>(StringComparer.Ordinal);
        foreach (var p in emExercicio)
            pessoas[p.Id] = new AtividadeParlamentar { Id = p.Id, Casa = p.Casa, Nome = p.Nome, Partido = p.Partido, Uf = p.Uf, Foto = p.Foto, Url = p.Url };
        var listadas = pessoas.Keys.Select(k => k.Split(':')[0]).ToHashSet();
        foreach (var v in janela)
            foreach (var n in v.Nominais.Where(n => n.Parlamentar.Contains(':') && !n.Parlamentar.EndsWith(':')))
            {
                if (pessoas.TryGetValue(n.Parlamentar, out var a)) { a.Partido ??= n.Partido; a.Uf ??= n.Uf; continue; }
                // com a lista oficial da Casa, quem não está nela saiu do mandato: não entra
                if (listadas.Contains(v.Casa)) continue;
                pessoas[n.Parlamentar] = new AtividadeParlamentar { Id = n.Parlamentar, Casa = v.Casa, Nome = n.Nome, Partido = n.Partido, Uf = n.Uf };
            }

        // A partir de quando cada um aparece votando: um suplente que assumiu no meio da janela não "faltou" antes.
        var estreia = new Dictionary<string, DateOnly>(StringComparer.Ordinal);
        foreach (var v in janela)
            foreach (var n in v.Nominais)
                estreia.TryAdd(n.Parlamentar, v.Data);

        var ausenciasDia = new Dictionary<(string, DateOnly), DiaDeVotacao>();
        foreach (var v in janela)
        {
            var votos = v.Nominais.GroupBy(n => n.Parlamentar).ToDictionary(g => g.Key, g => g.First().Voto, StringComparer.Ordinal);
            var assunto = Assunto(v, titulos);
            foreach (var a in pessoas.Values.Where(a => a.Casa == v.Casa))
            {
                if (!estreia.TryGetValue(a.Id, out var d0) || v.Data < d0) continue;
                var k = (a.Id, v.Data);
                if (!ausenciasDia.TryGetValue(k, out var dia)) ausenciasDia[k] = dia = new DiaDeVotacao { Url = v.Url };
                dia.Total++;
                a.Resumo.Votacoes++;
                var voto = votos.GetValueOrDefault(a.Id);
                if (voto is not null && VotoValido.Contains(voto))
                {
                    a.Resumo.Votou++;
                    // votação de procedimento (adiamento, urgência...) conta para a presença, mas não vira notificação
                    if (!v.Procedimental)
                        a.Eventos.Add(new EventoParlamentar
                        {
                            Id = "voto:" + v.Id, Tipo = "voto", Data = v.Data, Voto = voto, Url = v.Url,
                            Titulo = $"Votou {Rotulo(voto)}{(v.Aprovada is { } ap ? $" · {(ap ? "aprovada" : "rejeitada")}" : "")}",
                            Texto = assunto,
                        });
                }
                else if (voto is "licenca") { a.Resumo.Justificadas++; dia.Justificadas++; dia.Itens.Add(assunto); }
                else if (voto is null or "ausente") { a.Resumo.Ausente++; dia.Faltou++; dia.Itens.Add(assunto); }
                // presidente da sessão e "outro" (presente sem votar, voto secreto) não contam como falta
            }
        }
        foreach (var ((id, data), d) in ausenciasDia)
        {
            if (d.Faltou + d.Justificadas == 0) continue;
            var nao = d.Faltou + d.Justificadas;
            var justificada = d.Faltou == 0;
            var exemplos = d.Itens.Distinct().Take(3).ToList();
            pessoas[id].Eventos.Add(new EventoParlamentar
            {
                Id = "ausencia:" + data.ToString("yyyy-MM-dd"), Tipo = "ausencia", Data = data, Url = d.Url, Justificada = justificada,
                Titulo = justificada
                    ? $"Ausência justificada em {nao} de {d.Total} {(d.Total == 1 ? "votação" : "votações")}"
                    : $"Não votou em {nao} de {d.Total} {(d.Total == 1 ? "votação" : "votações")}",
                Texto = string.Join(" · ", exemplos) + (d.Itens.Distinct().Count() > exemplos.Count ? " · …" : ""),
                Assinatura = $"{nao}/{d.Total}",
            });
        }

        var mesDesde = new DateOnly(desde.Year, desde.Month, 1);
        foreach (var g in gastos)
        {
            if (!pessoas.TryGetValue(g.Parlamentar, out var a)) continue;
            if (!DateOnly.TryParseExact(g.Mes + "-01", "yyyy-MM-dd", CultureInfo.InvariantCulture, DateTimeStyles.None, out var mes) || mes < mesDesde || mes > hoje) continue;
            a.Resumo.Gastos += g.Total;
            if (g.Documentos == 0) continue;
            var fim = mes.AddMonths(1).AddDays(-1);
            var maior = g.Maiores.FirstOrDefault();
            var tipos = g.PorTipo.Take(2).Select(t => $"{t.Key}: {Reais(t.Value)}");
            a.Eventos.Add(new EventoParlamentar
            {
                Id = "gasto:" + g.Mes, Tipo = "gasto",
                // o mês corrente aparece na data da despesa mais recente; os fechados, no último dia do mês
                Data = fim > hoje ? (g.Ultima is { } u && u <= hoje ? u : hoje) : fim,
                Titulo = $"Cota parlamentar de {Mes(mes)}: {Reais(g.Total)}",
                Texto = string.Join(" · ", tipos)
                    + (maior is null ? "" : $". Maior despesa: {Reais(maior.Valor)}{(maior.Fornecedor is null ? "" : $" com {maior.Fornecedor}")}"),
                Url = maior?.Url,
                Assinatura = g.Total.ToString("0.00", CultureInfo.InvariantCulture),
            });
        }

        foreach (var a in pessoas.Values)
        {
            a.Desde = desde; a.Ate = hoje;
            a.Eventos = a.Eventos.OrderByDescending(e => e.Data).ThenBy(e => Ordem(e.Tipo)).ThenBy(e => e.Id, StringComparer.Ordinal).ToList();
        }
        return pessoas.Values.OrderBy(a => a.Casa, StringComparer.Ordinal).ThenBy(a => a.Nome, StringComparer.Ordinal).ThenBy(a => a.Id, StringComparer.Ordinal).ToList();
    }

    sealed class DiaDeVotacao
    {
        public int Total, Faltou, Justificadas;
        public List<string> Itens { get; } = new();
        public string? Url;
    }

    static int Ordem(string tipo) => tipo switch { "gasto" => 0, "ausencia" => 1, _ => 2 };

    static string Assunto(Votacao v, IReadOnlyDictionary<string, string> titulos)
    {
        var t = v.Proposicoes.Select(p => titulos.GetValueOrDefault(p)).FirstOrDefault(x => x != null);
        if (t != null) return t.Length > 160 ? t[..157] + "…" : t;
        if (v.Proposicoes.Count > 0) return string.Join(", ", v.Proposicoes.Select(Legivel));
        var d = v.Descricao ?? v.Id;
        return d.Length > 160 ? d[..157] + "…" : d;
    }

    /// <summary>"PL-2334-2019" → "PL 2334/2019".</summary>
    public static string Legivel(string id)
    {
        var p = id.Split('-');
        return p.Length == 3 ? $"{p[0]} {p[1]}/{p[2]}" : id;
    }

    static string Rotulo(string voto) => voto switch
    {
        "sim" => "SIM", "nao" => "NÃO", "abstencao" => "ABSTENÇÃO", "obstrucao" => "OBSTRUÇÃO", _ => voto.ToUpperInvariant(),
    };

    public static string Reais(decimal v) => v.ToString("C2", PtBr).Replace(' ', ' ');

    static string Mes(DateOnly m) => m.ToString("MMMM 'de' yyyy", PtBr);
}
