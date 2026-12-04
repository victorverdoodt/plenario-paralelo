namespace Plenario.Core.Tests;

internal static class Ajuda
{
    /// <summary>Raiz do repositório (onde está o .sln), para os testes lerem cenários e exemplos de verdade.</summary>
    public static string Raiz
    {
        get
        {
            var d = new DirectoryInfo(AppContext.BaseDirectory);
            while (d != null && !File.Exists(Path.Combine(d.FullName, "PlenarioParalelo.sln"))) d = d.Parent;
            return d?.FullName ?? throw new InvalidOperationException("raiz do repositório não encontrada");
        }
    }

    public static string Em(string rel) => Path.Combine(Raiz, rel);
}
