using System.Globalization;
using YamlDotNet.Serialization;
using YamlDotNet.Serialization.NamingConventions;

namespace Plenario.Core.Config;

/// <summary>
/// Lê um cenário YAML, resolve a herança (<c>extends</c>) e aplica sobrescritas da linha de comando.
/// Mapas são mesclados chave a chave; listas de objetos com <c>id</c> são mescladas pelo id
/// (um item com <c>remover: true</c> sai da lista); as demais listas são substituídas.
/// </summary>
public static class CarregadorCenario
{
    public static readonly IDeserializer Yaml = new DeserializerBuilder()
        .WithNamingConvention(UnderscoredNamingConvention.Instance)
        .Build();

    private static readonly ISerializer YamlOut = new SerializerBuilder()
        .WithNamingConvention(UnderscoredNamingConvention.Instance)
        .Build();

    private static readonly IDeserializer YamlBruto = new DeserializerBuilder().Build();

    public static Cenario Carregar(string caminho, IEnumerable<string>? sobrescritas = null, bool calibrado = true)
    {
        var arvore = CarregarArvore(Path.GetFullPath(caminho), new HashSet<string>());
        arvore.Remove("extends");
        foreach (var s in sobrescritas ?? Array.Empty<string>())
            AplicarSobrescrita(arvore, s);
        var texto = YamlOut.Serialize(arvore);
        var cenario = Yaml.Deserialize<Cenario>(texto);
        if (cenario.Hoje is { } hoje && cenario.HorizonteMeses > 0)
            cenario.Fim = hoje.AddMonths(cenario.HorizonteMeses);
        if (calibrado && ArquivoCalibracao(caminho, cenario.Calibracao) is { } cal)
            Plenario.Core.Simulacao.Calibrador.Aplicar(cenario,
                Yaml.Deserialize<Plenario.Core.Simulacao.CalibracaoArquivo>(File.ReadAllText(cal)));
        Validar(cenario);
        return cenario;
    }

    /// <summary>Caminho do arquivo de calibração do cenário, se ele existir.</summary>
    public static string? ArquivoCalibracao(string caminhoCenario, string? calibracao)
    {
        if (string.IsNullOrWhiteSpace(calibracao)) return null;
        var p = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(Path.GetFullPath(caminhoCenario))!, calibracao));
        return File.Exists(p) ? p : null;
    }

    /// <summary>Versão mesclada do cenário em YAML, útil para conferir o que vai rodar.</summary>
    public static string Resolver(string caminho, IEnumerable<string>? sobrescritas = null, bool calibrado = true)
    {
        var arvore = CarregarArvore(Path.GetFullPath(caminho), new HashSet<string>());
        arvore.Remove("extends");
        foreach (var s in sobrescritas ?? Array.Empty<string>())
            AplicarSobrescrita(arvore, s);
        var texto = YamlOut.Serialize(arvore);
        // A calibração entra no texto resolvido (e portanto no hash da entrada), como um anexo comentado.
        if (calibrado && ArquivoCalibracao(caminho, arvore.TryGetValue("calibracao", out var c) ? c?.ToString() : null) is { } cal)
            texto += "\n# --- calibracao: " + Path.GetFileName(cal) + "\n" +
                     string.Join("\n", File.ReadAllText(cal).ReplaceLineEndings("\n").Split('\n').Select(l => "# " + l)) + "\n";
        return texto;
    }

    private static Dictionary<object, object?> CarregarArvore(string caminho, HashSet<string> visitados)
    {
        if (!visitados.Add(caminho))
            throw new InvalidOperationException($"Herança circular de cenários em {caminho}");
        if (!File.Exists(caminho))
            throw new FileNotFoundException($"Cenário não encontrado: {caminho}");

        var atual = YamlBruto.Deserialize<Dictionary<object, object?>>(File.ReadAllText(caminho))
                    ?? new Dictionary<object, object?>();
        if (atual.TryGetValue("extends", out var ext) && ext is string baseRel)
        {
            var baseCaminho = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(caminho)!, baseRel));
            var baseArvore = CarregarArvore(baseCaminho, visitados);
            return (Dictionary<object, object?>)Mesclar(baseArvore, atual)!;
        }
        return atual;
    }

    public static object? Mesclar(object? baseValor, object? novo)
    {
        if (baseValor is Dictionary<object, object?> bm && novo is Dictionary<object, object?> nm)
        {
            var r = new Dictionary<object, object?>(bm);
            foreach (var (k, v) in nm)
                r[k] = r.TryGetValue(k, out var bv) ? Mesclar(bv, v) : v;
            return r;
        }
        if (baseValor is List<object?> bl && novo is List<object?> nl && TodosComId(bl) && TodosComId(nl))
        {
            var r = bl.Select(x => (object?)x).ToList();
            foreach (var item in nl.Cast<Dictionary<object, object?>>())
            {
                var id = item["id"]?.ToString();
                var idx = r.FindIndex(x => ((Dictionary<object, object?>)x!)["id"]?.ToString() == id);
                bool remover = item.TryGetValue("remover", out var rem) && rem?.ToString() == "true";
                if (remover) { if (idx >= 0) r.RemoveAt(idx); continue; }
                if (idx >= 0) r[idx] = Mesclar(r[idx], item);
                else r.Add(item);
            }
            return r;
        }
        return novo;
    }

    private static bool TodosComId(List<object?> l) =>
        l.Count > 0 && l.All(x => x is Dictionary<object, object?> d && d.ContainsKey("id"));

    /// <summary>
    /// Aplica <c>caminho.do.valor=valor</c>. Em listas com id, o segmento é o id do item.
    /// Ex.: <c>sociedades.ponderada.peso.termos.raciocinio=2</c>.
    /// </summary>
    public static void AplicarSobrescrita(Dictionary<object, object?> arvore, string sobrescrita)
    {
        var eq = sobrescrita.IndexOf('=');
        if (eq <= 0) throw new ArgumentException($"Sobrescrita inválida (use caminho=valor): {sobrescrita}");
        var partes = sobrescrita[..eq].Split('.');
        var valor = InterpretarValor(sobrescrita[(eq + 1)..]);

        object atual = arvore;
        for (int i = 0; i < partes.Length; i++)
        {
            bool ultimo = i == partes.Length - 1;
            var p = partes[i];
            switch (atual)
            {
                case Dictionary<object, object?> d:
                    if (ultimo) { d[p] = valor; return; }
                    if (!d.TryGetValue(p, out var prox) || prox is null)
                        d[p] = prox = new Dictionary<object, object?>();
                    atual = prox;
                    break;
                case List<object?> l:
                    var item = l.OfType<Dictionary<object, object?>>()
                        .FirstOrDefault(x => x.TryGetValue("id", out var id) && id?.ToString() == p);
                    if (item is null && int.TryParse(p, out var idx) && idx < l.Count) item = l[idx] as Dictionary<object, object?>;
                    if (item is null) throw new ArgumentException($"Item '{p}' não encontrado em {sobrescrita[..eq]}");
                    if (ultimo) throw new ArgumentException($"Não dá para substituir um item de lista inteiro: {sobrescrita}");
                    atual = item;
                    break;
                default:
                    throw new ArgumentException($"Caminho inválido em {sobrescrita[..eq]}");
            }
        }
    }

    private static object InterpretarValor(string v)
    {
        // Valores YAML simples ou estruturados (ex.: [uf, renda] ou {a: 1}).
        if (v.StartsWith('[') || v.StartsWith('{'))
            return YamlBruto.Deserialize<object>(v)!;
        return v;
    }

    private static void Validar(Cenario c)
    {
        var erros = new List<string>();
        if (string.IsNullOrWhiteSpace(c.Id)) erros.Add("id é obrigatório");
        if (c.Fim < c.Inicio) erros.Add("fim antes do inicio");
        if (c.Hoje is { } h && (h < c.Inicio || h > c.Fim)) erros.Add("hoje fora do período do cenário");
        if (c.HorizonteMeses < 0 || c.HorizonteMeses > 120) erros.Add("horizonte_meses deve estar entre 0 e 120");
        var ids = c.Indicadores.Select(i => i.Id).ToHashSet();
        foreach (var k in c.BemEstar.Pesos.Keys.Where(k => !ids.Contains(k)))
            erros.Add($"bem_estar.pesos cita indicador inexistente: {k}");
        foreach (var s in c.Sociedades.Where(s => s.Metodo == MetodoDecisao.Ponderada && s.Peso is null))
            erros.Add($"sociedade {s.Id} é ponderada mas não tem 'peso'");
        foreach (var s in c.Sociedades.Where(s => s.Quorum <= 0 || s.Quorum >= 1))
            erros.Add($"sociedade {s.Id}: quorum deve estar entre 0 e 1");
        foreach (var (nome, attr) in c.Populacao.Categoricos)
            if (Math.Abs(attr.Distribuicao.Values.Sum() - 1) > 0.02)
                erros.Add($"populacao.categoricos.{nome}: proporções somam {attr.Distribuicao.Values.Sum().ToString(CultureInfo.InvariantCulture)}");
        if (erros.Count > 0)
            throw new InvalidOperationException("Cenário inválido:\n - " + string.Join("\n - ", erros));
    }
}
