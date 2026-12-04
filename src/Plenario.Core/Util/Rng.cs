namespace Plenario.Core.Util;

/// <summary>
/// Gerador pseudoaleatório xoshiro256** com semente explícita.
/// Não usamos System.Random porque a implementação dele pode mudar entre versões do .NET,
/// e a simulação precisa dar o mesmo resultado para a mesma entrada em qualquer máquina.
/// </summary>
public sealed class Rng
{
    private ulong _s0, _s1, _s2, _s3;

    public Rng(ulong semente)
    {
        var sm = semente;
        _s0 = SplitMix(ref sm); _s1 = SplitMix(ref sm); _s2 = SplitMix(ref sm); _s3 = SplitMix(ref sm);
    }

    /// <summary>Cria um fluxo independente e estável a partir da semente e de um nome (ex.: "populacao", "voto:PL-1/2025").</summary>
    public static Rng Fluxo(ulong semente, string nome) => new(semente ^ HashEstavel.Fnv1a64(nome));

    private static ulong SplitMix(ref ulong x)
    {
        ulong z = x += 0x9E3779B97F4A7C15UL;
        z = (z ^ (z >> 30)) * 0xBF58476D1CE4E5B9UL;
        z = (z ^ (z >> 27)) * 0x94D049BB133111EBUL;
        return z ^ (z >> 31);
    }

    private static ulong Rotl(ulong x, int k) => (x << k) | (x >> (64 - k));

    public ulong ProximoU64()
    {
        ulong resultado = Rotl(_s1 * 5, 7) * 9;
        ulong t = _s1 << 17;
        _s2 ^= _s0; _s3 ^= _s1; _s1 ^= _s2; _s0 ^= _s3;
        _s2 ^= t;
        _s3 = Rotl(_s3, 45);
        return resultado;
    }

    /// <summary>Uniforme em [0, 1).</summary>
    public double Proximo() => (ProximoU64() >> 11) * (1.0 / (1UL << 53));

    /// <summary>Normal padrão por Box-Muller.</summary>
    public double Normal(double media = 0, double desvio = 1)
    {
        double u1 = 1.0 - Proximo();
        double u2 = Proximo();
        return media + desvio * Math.Sqrt(-2.0 * Math.Log(u1)) * Math.Cos(2.0 * Math.PI * u2);
    }

    /// <summary>Escolhe um índice segundo pesos não negativos.</summary>
    public int Escolher(IReadOnlyList<double> pesos)
    {
        double total = 0;
        for (int i = 0; i < pesos.Count; i++) total += pesos[i];
        double alvo = Proximo() * total;
        double acc = 0;
        for (int i = 0; i < pesos.Count; i++)
        {
            acc += pesos[i];
            if (alvo < acc) return i;
        }
        return pesos.Count - 1;
    }
}

public static class HashEstavel
{
    public static ulong Fnv1a64(string texto)
    {
        ulong h = 0xcbf29ce484222325UL;
        foreach (char c in texto)
        {
            h ^= c;
            h *= 0x100000001b3UL;
        }
        return h;
    }
}
