using System.Globalization;
using System.Text;

namespace Plenario.Ingest;

/// <summary>
/// Separa votações de procedimento (que não decidem o conteúdo) das de mérito.
/// Estudos de governismo (DIAP, Congresso em Foco) contam só as de mérito, e as de procedimento são analisadas à parte.
/// </summary>
public static class Classificacao
{
    private static readonly string[] Procedimento =
    {
        "requerimento", "retirada de pauta", "adiamento", "encerramento da discussao", "encerramento da votacao",
        "quebra de intersticio", "urgencia", "votacao por partes", "inversao de pauta", "preferencia",
        "dispensa de", "prorrogacao da sessao", "alteracao do regime de tramitacao",
    };

    // Termos que acompanham a votação da própria matéria num turno (comum em PEC no Senado:
    // "Primeiro turno ... com dispensa de interstício"). Com eles, só um pedido explícito conta como procedimento.
    private static readonly string[] Turno = { "primeiro turno", "segundo turno", "turno unico" };
    private static readonly string[] ProcedimentoForte = { "requerimento", "retirada de pauta", "adiamento", "urgencia", "inversao de pauta" };

    public static bool EhProcedimental(string? descricao)
    {
        var d = SemAcento(descricao ?? "").ToLowerInvariant();
        if (Turno.Any(d.Contains)) return ProcedimentoForte.Any(d.Contains);
        return Procedimento.Any(d.Contains);
    }

    public static string SemAcento(string s)
    {
        var n = s.Normalize(NormalizationForm.FormD);
        var sb = new StringBuilder(n.Length);
        foreach (var c in n)
            if (CharUnicodeInfo.GetUnicodeCategory(c) != UnicodeCategory.NonSpacingMark) sb.Append(c);
        return sb.ToString().Normalize(NormalizationForm.FormC);
    }
}
