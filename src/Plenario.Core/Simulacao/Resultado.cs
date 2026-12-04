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
    public int Agentes { get; set; }
    public List<IndicadorInfo> Indicadores { get; set; } = new();
    public List<SerieSociedade> Sociedades { get; set; } = new();
    public List<DecisaoComparada> Decisoes { get; set; } = new();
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
