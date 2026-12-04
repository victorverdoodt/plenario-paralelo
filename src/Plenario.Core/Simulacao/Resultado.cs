namespace Plenario.Core.Simulacao;

public sealed class ResultadoSimulacao
{
    public string Cenario { get; set; } = "";
    public string NomeCenario { get; set; } = "";
    /// <summary>SHA-256 do cenário resolvido e de todos os arquivos de dados. Mesmo hash, mesmo resultado.</summary>
    public string HashEntrada { get; set; } = "";
    public string VersaoMotor { get; set; } = Motor.Versao;
    public DateOnly Inicio { get; set; }
    public DateOnly Fim { get; set; }
    /// <summary>Até aqui, dado real; depois, projeção. Null quando o cenário não tem "hoje".</summary>
    public DateOnly? Hoje { get; set; }
    /// <summary>
    /// Erro típico da projeção por indicador depois de <see cref="MesesIncerteza"/> meses (raiz do erro quadrático
    /// na validação da calibração). A faixa no site cresce com a raiz do tempo desde hoje.
    /// </summary>
    public Dictionary<string, double> Incerteza { get; set; } = new();
    public int MesesIncerteza { get; set; } = Calibrador.MesesValidacao;
    public int Agentes { get; set; }
    public List<IndicadorInfo> Indicadores { get; set; } = new();
    public List<SerieSociedade> Sociedades { get; set; } = new();
    public List<DecisaoComparada> Decisoes { get; set; } = new();
    /// <summary>Linha do tempo: cada lei, ato e choque, com as fontes e o que mudou em cada sociedade.</summary>
    public List<Evento> Eventos { get; set; } = new();
    public List<Pendencia> Pendencias { get; set; } = new();
}

public sealed record IndicadorInfo(string Id, string Nome, string? Unidade, double Inicial, int Sentido);

public sealed class SerieSociedade
{
    public string Id { get; set; } = "";
    public string Nome { get; set; } = "";
    public string Metodo { get; set; } = "";
    public List<PontoSerie> Serie { get; set; } = new();
}

public sealed class PontoSerie
{
    public DateOnly Data { get; set; }
    public Dictionary<string, double> Indicadores { get; set; } = new();
    /// <summary>"brasil" e "atributo:categoria" (ex.: "regiao:NE", "renda_quintil:q1").</summary>
    public Dictionary<string, double> BemEstar { get; set; } = new();
}

public sealed class DecisaoComparada
{
    public DateOnly Data { get; set; }
    public string Proposicao { get; set; } = "";
    public string Titulo { get; set; } = "";
    public Dictionary<string, ResultadoSociedade> PorSociedade { get; set; } = new();
}

public sealed record ResultadoSociedade(bool Aprovada, double ProporcaoSim, double PesoSim, double PesoNao, int Participantes, string Origem);

public sealed record Pendencia(string Proposicao, string Motivo);

public sealed class Evento
{
    public DateOnly Data { get; set; }
    /// <summary>lei, ato ou choque.</summary>
    public string Tipo { get; set; } = "";
    public string Id { get; set; } = "";
    public string Titulo { get; set; } = "";
    public string? Descricao { get; set; }
    public List<string> Locais { get; set; } = new();
    public List<FonteEvento> Fontes { get; set; } = new();
    /// <summary>Por sociedade: se entrou em vigor e quanto cada indicador vai mudar no total.</summary>
    public Dictionary<string, MudancaSociedade> PorSociedade { get; set; } = new();
}

public sealed record FonteEvento(string Titulo, string? Url);

public sealed class MudancaSociedade
{
    public bool EmVigor { get; set; }
    public Dictionary<string, double> Indicadores { get; set; } = new();
}
