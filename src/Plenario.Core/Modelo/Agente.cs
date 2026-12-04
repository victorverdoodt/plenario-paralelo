namespace Plenario.Core.Modelo;

/// <summary>Um agente representa um pedaço da população brasileira (o peso diz quantas pessoas).</summary>
public sealed class Agente
{
    public int Id { get; init; }
    public string Uf { get; init; } = "";
    public string Regiao { get; init; } = "";
    public double Peso { get; init; }
    public Dictionary<string, string> Categoricos { get; init; } = new();
    public Dictionary<string, double> Continuos { get; init; } = new();

    public string? Atributo(string nome) => nome switch
    {
        "uf" => Uf,
        "regiao" => Regiao,
        _ => Categoricos.TryGetValue(nome, out var v) ? v : null
    };
}

public static class Regioes
{
    public static readonly IReadOnlyDictionary<string, string> PorUf = new Dictionary<string, string>
    {
        ["AC"] = "N", ["AM"] = "N", ["AP"] = "N", ["PA"] = "N", ["RO"] = "N", ["RR"] = "N", ["TO"] = "N",
        ["AL"] = "NE", ["BA"] = "NE", ["CE"] = "NE", ["MA"] = "NE", ["PB"] = "NE", ["PE"] = "NE", ["PI"] = "NE", ["RN"] = "NE", ["SE"] = "NE",
        ["DF"] = "CO", ["GO"] = "CO", ["MS"] = "CO", ["MT"] = "CO",
        ["ES"] = "SE", ["MG"] = "SE", ["RJ"] = "SE", ["SP"] = "SE",
        ["PR"] = "S", ["RS"] = "S", ["SC"] = "S",
    };
}
