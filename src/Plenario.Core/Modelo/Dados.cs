namespace Plenario.Core.Modelo;

/// <summary>Um efeito de uma lei ou de um choque externo sobre um indicador.</summary>
public sealed class Efeito
{
    public string Indicador { get; set; } = "";
    /// <summary>absoluto: soma o valor; relativo: multiplica pelo valor inicial do indicador (0.02 = +2%).</summary>
    public string Tipo { get; set; } = "absoluto";
    /// <summary>Mudança total, distribuída ao longo da duração.</summary>
    public double Valor { get; set; }
    /// <summary>Dias entre a decisão e o começo do efeito.</summary>
    public int DefasagemDias { get; set; }
    /// <summary>Dias em que o efeito se distribui (0 = de uma vez).</summary>
    public int DuracaoDias { get; set; }
    /// <summary>Se verdadeiro, a mudança também desloca a tendência (mudança estrutural, não some com o tempo).</summary>
    public bool Persistente { get; set; }
}

/// <summary>
/// Uma proposição legislativa modelada: o que ela muda se for aprovada e onde ela fica no espectro político.
/// O arquivo é curado (pode começar como rascunho de um LLM) e versionado, para a simulação ser reprodutível.
/// </summary>
public sealed class Proposicao
{
    public string Id { get; set; } = "";
    public string Titulo { get; set; } = "";
    public string? Ementa { get; set; }
    /// <summary>Votações reais que decidem a proposição. A sociedade indireta aprova se todas aprovarem.</summary>
    public List<string> Votacoes { get; set; } = new();
    /// <summary>Posição de aprovar a proposição em cada eixo ideológico (-1 a 1).</summary>
    public Dictionary<string, double> Posicao { get; set; } = new();
    public List<Efeito> Efeitos { get; set; } = new();
    /// <summary>De onde vieram os efeitos (ex.: "rascunho LLM revisado em 2026-12-04", "estudo X").</summary>
    public string? Fonte { get; set; }
    public string Status { get; set; } = "rascunho";
}

/// <summary>Um choque externo (notícia, crise, safra) que atinge as três sociedades igualmente.</summary>
public sealed class Choque
{
    public string Id { get; set; } = "";
    public DateOnly Data { get; set; }
    public string Titulo { get; set; } = "";
    public string? Fonte { get; set; }
    public List<Efeito> Efeitos { get; set; } = new();
}

public sealed class Placar
{
    public int Sim { get; set; }
    public int Nao { get; set; }
    public int Abstencao { get; set; }
    public int Outros { get; set; }
}

public sealed class VotoParlamentar
{
    public string Parlamentar { get; set; } = "";
    public string Nome { get; set; } = "";
    public string? Partido { get; set; }
    public string? Uf { get; set; }
    /// <summary>sim, nao, abstencao, obstrucao, ausente, outro.</summary>
    public string Voto { get; set; } = "";
}

/// <summary>Uma votação real da Câmara ou do Senado, já normalizada.</summary>
public sealed class Votacao
{
    public string Id { get; set; } = "";
    public string Casa { get; set; } = "";
    public DateOnly Data { get; set; }
    /// <summary>Proposições a que a votação se refere, no formato SIGLA-NUMERO-ANO.</summary>
    public List<string> Proposicoes { get; set; } = new();
    public string? Descricao { get; set; }
    public bool? Aprovada { get; set; }
    public Placar Placar { get; set; } = new();
    public List<VotoParlamentar> Nominais { get; set; } = new();
}

/// <summary>
/// Votos da plataforma já agregados e anonimizados: cada linha é um grupo de pessoas com o mesmo voto,
/// os mesmos atributos amplos e a mesma faixa de score. Nunca há identificador de pessoa.
/// A exportação junta grupos com menos de k pessoas antes de publicar (ver ADR de privacidade).
/// </summary>
public sealed class VotoCidadao
{
    public string Voto { get; set; } = "";
    public int Quantidade { get; set; } = 1;
    public Dictionary<string, string> Atributos { get; set; } = new();
    /// <summary>Centro da faixa de cada score (ex.: 0.65 para a faixa 0.6-0.7).</summary>
    public Dictionary<string, double> Scores { get; set; } = new();
}

public static class IdProposicao
{
    /// <summary>Normaliza "PL 1087/2025" ou ("PL", 1087, 2025) para "PL-1087-2025".</summary>
    public static string Normalizar(string sigla, string numero, int ano) =>
        $"{sigla.Trim().ToUpperInvariant()}-{numero.Trim().TrimStart('0')}-{ano}";

    public static string? DeIdentificacao(string identificacao)
    {
        // "PEC 18/2025"
        var partes = identificacao.Trim().Split(' ', 2);
        if (partes.Length != 2) return null;
        var numAno = partes[1].Split('/');
        if (numAno.Length != 2 || !int.TryParse(numAno[1], out var ano)) return null;
        return Normalizar(partes[0], numAno[0], ano);
    }
}
