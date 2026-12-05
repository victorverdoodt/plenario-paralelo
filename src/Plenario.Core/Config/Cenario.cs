namespace Plenario.Core.Config;

/// <summary>
/// Um cenário é um arquivo YAML que define tudo o que a simulação usa: população, indicadores,
/// como o bem-estar é calculado, as sociedades e o método de decisão de cada uma.
/// Um cenário pode herdar de outro com <c>extends</c> e mudar só o que precisa.
/// </summary>
public sealed class Cenario
{
    public string Id { get; set; } = "";
    public string Nome { get; set; } = "";
    public string? Descricao { get; set; }
    public string? Extends { get; set; }
    public ulong Semente { get; set; } = 1;
    public DateOnly Inicio { get; set; }
    public DateOnly Fim { get; set; }
    /// <summary>
    /// Data de "hoje" da rodada (a rodada diária passa com --set hoje=AAAA-MM-DD). Daqui em diante não há dado
    /// real: o motor projeta com a tendência calibrada e as expectativas oficiais. Sem ela, vale o fim do arquivo.
    /// </summary>
    public DateOnly? Hoje { get; set; }
    /// <summary>Com hoje definido, o fim passa a ser hoje + este número de meses (0 = usa o fim do arquivo).</summary>
    public int HorizonteMeses { get; set; }
    /// <summary>Erro de validação da calibração por indicador (preenchido pela calibração; vai para a faixa de incerteza).</summary>
    [YamlDotNet.Serialization.YamlIgnore]
    public Dictionary<string, double> Incerteza { get; set; } = new();
    public PopulacaoConfig Populacao { get; set; } = new();
    public List<IndicadorConfig> Indicadores { get; set; } = new();
    public BemEstarConfig BemEstar { get; set; } = new();
    public List<SociedadeConfig> Sociedades { get; set; } = new();
    public EleitoradoConfig Eleitorado { get; set; } = new();
    public DadosConfig Dados { get; set; } = new();
    /// <summary>Séries reais que viram choques mensais (Selic, dólar, commodities, produção).</summary>
    public List<Plenario.Core.Modelo.ExogenaConfig> Exogenas { get; set; } = new();
    public SaidaConfig Saida { get; set; } = new();
    /// <summary>Arquivo gerado pelo comando calibrar (relativo ao cenário). Se existir, ajusta tendências e exógenas.</summary>
    public string? Calibracao { get; set; }
}

public sealed class PopulacaoConfig
{
    /// <summary>Quantos agentes representam o Brasil. Cada agente carrega o peso populacional correspondente.</summary>
    public int Agentes { get; set; } = 20000;
    /// <summary>Arquivo com a população por UF (Censo 2022 do IBGE).</summary>
    public string Ufs { get; set; } = "data/ibge/populacao-uf.yaml";
    /// <summary>Atributos categóricos sorteados para cada agente, com a distribuição (pode variar por região).</summary>
    public Dictionary<string, AtributoCategoricoConfig> Categoricos { get; set; } = new();
    /// <summary>Atributos contínuos (ideologia, scores), com média e desvio, e ajustes por categoria.</summary>
    public Dictionary<string, AtributoContinuoConfig> Continuos { get; set; } = new();
}

public sealed class AtributoCategoricoConfig
{
    /// <summary>Distribuição nacional: categoria → proporção.</summary>
    public Dictionary<string, double> Distribuicao { get; set; } = new();
    /// <summary>Distribuição por região (N, NE, CO, SE, S), quando difere da nacional.</summary>
    public Dictionary<string, Dictionary<string, double>> PorRegiao { get; set; } = new();
}

public sealed class AtributoContinuoConfig
{
    public double Media { get; set; }
    public double Desvio { get; set; } = 1;
    public double Min { get; set; } = double.NegativeInfinity;
    public double Max { get; set; } = double.PositiveInfinity;
    /// <summary>Deslocamento da média por categoria: atributo → categoria → delta. Ex.: escolaridade.superior: 0.1.</summary>
    public Dictionary<string, Dictionary<string, double>> Ajustes { get; set; } = new();
}

public sealed class IndicadorConfig
{
    public string Id { get; set; } = "";
    public string Nome { get; set; } = "";
    public string? Unidade { get; set; }
    public double Inicial { get; set; }
    public double Min { get; set; } = double.NegativeInfinity;
    public double Max { get; set; } = double.PositiveInfinity;
    /// <summary>Valor para onde o indicador tende sem intervenção (por padrão, o inicial).</summary>
    public double? Tendencia { get; set; }
    /// <summary>Fração da distância até a tendência que o indicador anda por dia (0 = não volta).</summary>
    public double Reversao { get; set; }
    /// <summary>Se mais é melhor (+1) ou pior (-1), usado para normalizar o bem-estar.</summary>
    public int Sentido { get; set; } = 1;
}

public sealed class BemEstarConfig
{
    /// <summary>Peso de cada indicador no bem-estar de todos.</summary>
    public Dictionary<string, double> Pesos { get; set; } = new();
    /// <summary>Peso extra por grupo: atributo → categoria → indicador → peso somado ao geral.</summary>
    public Dictionary<string, Dictionary<string, Dictionary<string, double>>> PorGrupo { get; set; } = new();
    /// <summary>Atributos usados para agregar o bem-estar na saída.</summary>
    public List<string> Agregar { get; set; } = new() { "regiao" };
}

public enum MetodoDecisao { Indireta, Direta, Ponderada }

public sealed class SociedadeConfig
{
    public string Id { get; set; } = "";
    public string Nome { get; set; } = "";
    public MetodoDecisao Metodo { get; set; }
    public bool Ativa { get; set; } = true;
    /// <summary>Fração dos votos válidos necessária para aprovar (0.5 = maioria simples).</summary>
    public double Quorum { get; set; } = 0.5;
    /// <summary>Atributos para reponderar os votos pela composição da população (pós-estratificação).</summary>
    public List<string> PosEstratificacao { get; set; } = new();
    /// <summary>Só no método ponderado: como o score vira peso de voto.</summary>
    public PesoConfig? Peso { get; set; }
}

public sealed class PesoConfig
{
    public double Base { get; set; } = 1;
    /// <summary>Score → coeficiente. Os scores vão de 0 a 1.</summary>
    public Dictionary<string, double> Termos { get; set; } = new();
    public double Min { get; set; } = 0;
    public double Max { get; set; } = double.PositiveInfinity;
}

public sealed class EleitoradoConfig
{
    /// <summary>sintetico: os agentes votam por afinidade; real: só votos da plataforma; misto: reais quando houver.</summary>
    public string Fonte { get; set; } = "misto";
    /// <summary>Fração dos agentes que vota em cada proposição no eleitorado sintético.</summary>
    public double Participacao { get; set; } = 0.3;
    /// <summary>Multiplicador da chance de votar por categoria: atributo → categoria → fator.</summary>
    public Dictionary<string, Dictionary<string, double>> ViesParticipacao { get; set; } = new();
    /// <summary>Ruído no julgamento do agente (desvio da normal somada à afinidade).</summary>
    public double Ruido { get; set; } = 0.2;
    /// <summary>Quanto o agente pesa a própria situação (efeito previsto no seu bem-estar) contra a ideologia.</summary>
    public double PesoInteresse { get; set; } = 0.5;
}

public sealed class DadosConfig
{
    public string Proposicoes { get; set; } = "data/proposicoes";
    public string Votacoes { get; set; } = "data/votacoes";
    public string Choques { get; set; } = "data/choques";
    public string VotosCidadaos { get; set; } = "data/votos-cidadaos";
    public string Atos { get; set; } = "data/atos";
    /// <summary>Pauta do Plenário, para saber o que está aberto ao voto do cidadão.</summary>
    public string Pauta { get; set; } = "data/pauta";
    public string Series { get; set; } = "data/series";
    /// <summary>Tema oficial da Câmara → áreas especialistas, para a Tecnocracia por área. Sem o arquivo, nenhuma área.</summary>
    public string Tecnocracia { get; set; } = "config/tecnocracia.yaml";
}

public sealed class SaidaConfig
{
    /// <summary>De quantos em quantos dias a série de indicadores e bem-estar é gravada.</summary>
    public int IntervaloDias { get; set; } = 7;
}
