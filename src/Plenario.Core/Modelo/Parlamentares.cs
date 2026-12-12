namespace Plenario.Core.Modelo;

/// <summary>Deputado ou senador em exercício, como a Casa publica (dado público de agente público).</summary>
public sealed class Parlamentar
{
    /// <summary>"camara:204554" ou "senado:5672", o mesmo id dos votos nominais.</summary>
    public string Id { get; set; } = "";
    public string Casa { get; set; } = "";
    public string Nome { get; set; } = "";
    public string? Partido { get; set; }
    public string? Uf { get; set; }
    public string? Foto { get; set; }
    /// <summary>Página oficial do parlamentar na Casa.</summary>
    public string? Url { get; set; }
}

/// <summary>
/// Gastos de um parlamentar num mês com a cota parlamentar (CEAP na Câmara, CEAPS no Senado), já resumidos:
/// total, total por tipo de despesa e as maiores despesas, com o link do documento quando a Casa publica.
/// </summary>
public sealed class GastoMensal
{
    public string Parlamentar { get; set; } = "";
    public string Nome { get; set; } = "";
    /// <summary>AAAA-MM.</summary>
    public string Mes { get; set; } = "";
    public decimal Total { get; set; }
    public int Documentos { get; set; }
    public Dictionary<string, decimal> PorTipo { get; set; } = new();
    public List<Despesa> Maiores { get; set; } = new();
    /// <summary>Data do documento mais recente do mês (as Casas publicam com atraso).</summary>
    public DateOnly? Ultima { get; set; }
}

public sealed class Despesa
{
    public DateOnly? Data { get; set; }
    public string Tipo { get; set; } = "";
    public string? Fornecedor { get; set; }
    public decimal Valor { get; set; }
    public string? Url { get; set; }
}
