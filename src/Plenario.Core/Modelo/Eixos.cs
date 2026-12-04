namespace Plenario.Core.Modelo;

/// <summary>
/// Os 12 eixos do teste (docs/adr/adr-7-teste-de-12-eixos.md). Mesma régua para os agentes (continuo "ideologia_&lt;id&gt;"),
/// para a posição de cada proposição (posicao.&lt;id&gt;) e para o teste do site (web/src/sim/eixos.ts).
/// Polo −1 e polo +1 na ordem da tabela; a ordem é só convenção.
/// </summary>
public static class Eixos
{
    public sealed record Eixo(string Id, string Nome, string PoloMenos, string PoloMais);

    public static readonly IReadOnlyList<Eixo> Todos = new Eixo[]
    {
        new("economica", "Economia", "Estado", "Mercado"),
        new("distribuicao", "Distribuição", "Igualdade", "Mérito"),
        new("social", "Costumes", "Progressista", "Tradicional"),
        new("liberdades", "Liberdades", "Liberdades individuais", "Ordem e autoridade"),
        new("seguranca", "Segurança", "Prevenção e direitos", "Punição"),
        new("ambiente", "Ambiente", "Preservação", "Produção"),
        new("federacao", "Federação", "União", "Estados e municípios"),
        new("mundo", "Mundo", "Integração global", "Soberania"),
        new("religiao", "Religião", "Laicidade", "Valores religiosos"),
        new("mudanca", "Mudança", "Reforma gradual", "Ruptura"),
        new("decisao", "Quem decide", "Participação direta", "Representação e especialistas"),
        new("orcamento", "Orçamento", "Gasto social", "Equilíbrio fiscal"),
    };

    public static IEnumerable<string> Ids => Todos.Select(e => e.Id);

    /// <summary>
    /// Afinidade do agente com aprovar a proposição: soma de ideologia × posição nos eixos que a proposição toca,
    /// dividida por max(1, √Σposição²). Com uma posição só, ou posições pequenas, é a soma simples de antes;
    /// com muitos eixos fortes, a norma não deixa a ideologia engolir o interesse próprio.
    /// </summary>
    public static double Afinidade(IReadOnlyDictionary<string, double> posicao, IReadOnlyDictionary<string, double> continuos)
    {
        double soma = 0, norma = 0;
        foreach (var (eixo, pos) in posicao)
        {
            if (pos == 0) continue;
            norma += pos * pos;
            if (continuos.TryGetValue("ideologia_" + eixo, out var ideol)) soma += ideol * pos;
        }
        return soma / Math.Max(1, Math.Sqrt(norma));
    }
}
