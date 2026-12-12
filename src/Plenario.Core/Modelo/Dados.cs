namespace Plenario.Core.Modelo;

/// <summary>Uma fonte citável: notícia, estudo, página da votação.</summary>
public sealed class Fonte
{
    public string Titulo { get; set; } = "";
    public string? Url { get; set; }
}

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
    /// <summary>
    /// Atos do Executivo (decretos, MPs) que põem a proposição em vigor sem votação no Congresso.
    /// Na sociedade indireta, vale na data do ato; nas diretas, os cidadãos votam nessa mesma data.
    /// </summary>
    public List<string> Atos { get; set; } = new();
    /// <summary>Posição de aprovar a proposição em cada eixo ideológico (-1 a 1).</summary>
    public Dictionary<string, double> Posicao { get; set; } = new();
    public List<Efeito> Efeitos { get; set; } = new();
    /// <summary>De onde vieram os efeitos (ex.: "rascunho LLM revisado em 2026-12-04", "estudo X").</summary>
    public string? Fonte { get; set; }
    /// <summary>Links que sustentam o modelo: estudos, notas técnicas, notícias.</summary>
    public List<Fonte> Fontes { get; set; } = new();
    /// <summary>UFs mais afetadas, para marcar no mapa. Vazio = nacional.</summary>
    public List<string> Locais { get; set; } = new();
    /// <summary>Temas oficiais da Câmara (GET /proposicoes/{id}/temas), para a Tecnocracia por área.</summary>
    public List<string> Temas { get; set; } = new();
    public string Status { get; set; } = "rascunho";
    /// <summary>Resumo neutro do que a proposição faz, sem adjetivos.</summary>
    public string? Resumo { get; set; }
    public List<string> ArgumentosFavor { get; set; } = new();
    public List<string> ArgumentosContra { get; set; } = new();
    /// <summary>Preenchido quando o modelo foi gerado por IA: quem gerou, com que prompt e a partir de quê.</summary>
    public Auditoria? Auditoria { get; set; }
}

/// <summary>Trilha de um modelo gerado automaticamente, para qualquer pessoa refazer e conferir.</summary>
public sealed class Auditoria
{
    public string Gerador { get; set; } = "";
    public string Modelo { get; set; } = "";
    /// <summary>SHA-256 do arquivo de prompt usado (versionado em prompts/).</summary>
    public string PromptSha256 { get; set; } = "";
    public string Prompt { get; set; } = "";
    /// <summary>Data e hora UTC, ISO 8601.</summary>
    public string GeradoEm { get; set; } = "";
    /// <summary>SHA-256 do texto exato enviado ao modelo.</summary>
    public string EntradaSha256 { get; set; } = "";
    /// <summary>Confiança declarada pelo modelo (baixa, media, alta).</summary>
    public string? Confianca { get; set; }
    /// <summary>Ajustes feitos pela validação automática (valores cortados, indicadores descartados).</summary>
    public List<string> Ajustes { get; set; } = new();
}

/// <summary>Um choque externo (notícia, crise, safra) que atinge as três sociedades igualmente.</summary>
public sealed class Choque
{
    public string Id { get; set; } = "";
    public DateOnly Data { get; set; }
    public string Titulo { get; set; } = "";
    public string? Descricao { get; set; }
    public string? Fonte { get; set; }
    public List<Fonte> Fontes { get; set; } = new();
    /// <summary>UFs onde o fato aconteceu, para marcar no mapa. Vazio = nacional.</summary>
    public List<string> Locais { get; set; } = new();
    public List<Efeito> Efeitos { get; set; } = new();
    public Auditoria? Auditoria { get; set; }
    /// <summary>Aplicado na simulação mas fora da linha do tempo (ex. variação mensal pequena de uma série real).</summary>
    public bool Oculto { get; set; }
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
    /// <summary>sim, nao, abstencao, obstrucao, ausente, licenca (ausência justificada no Senado), presidente, outro.</summary>
    public string Voto { get; set; } = "";
}

/// <summary>Uma votação real da Câmara ou do Senado, já normalizada.</summary>
public sealed class Votacao
{
    public string Id { get; set; } = "";
    public string Casa { get; set; } = "";
    public DateOnly Data { get; set; }
    /// <summary>Página oficial da votação ou da matéria.</summary>
    public string? Url { get; set; }
    /// <summary>Proposições a que a votação se refere, no formato SIGLA-NUMERO-ANO.</summary>
    public List<string> Proposicoes { get; set; } = new();
    public string? Descricao { get; set; }
    public bool? Aprovada { get; set; }
    public Placar Placar { get; set; } = new();
    /// <summary>Votação de procedimento (retirada de pauta, adiamento, urgência...), que não decide o mérito.</summary>
    public bool Procedimental { get; set; }
    /// <summary>Orientação de cada bancada (inclui "Governo", "Oposição", "Maioria", "Minoria" quando a Casa publica).</summary>
    public Dictionary<string, string> Orientacoes { get; set; } = new();
    public List<VotoParlamentar> Nominais { get; set; } = new();
}

/// <summary>Um ato do Poder Executivo: decreto ou medida provisória.</summary>
public sealed class AtoExecutivo
{
    /// <summary>"decreto:13196-2026" ou "mpv:1300-2025".</summary>
    public string Id { get; set; } = "";
    public string Tipo { get; set; } = "";
    public string Numero { get; set; } = "";
    /// <summary>Data de assinatura (decreto) ou de publicação (MP), quando o ato passa a valer.</summary>
    public DateOnly Data { get; set; }
    public string? Ementa { get; set; }
    public string? Url { get; set; }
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
    /// <summary>Soma dos pesos por conta (ADR-8) das pessoas do grupo; sem ele, vale a quantidade.</summary>
    public double? Peso { get; set; }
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
