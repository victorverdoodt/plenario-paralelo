using Plenario.Core.Config;
using Plenario.Core.Decisao;
using Plenario.Core.Modelo;

namespace Plenario.Core.Simulacao;

/// <summary>Arquivo de calibração (data/calibracao/&lt;cenario&gt;.yaml), gerado pelo comando calibrar.</summary>
public sealed class CalibracaoArquivo
{
    public string? GeradoEm { get; set; }
    public string? Motor { get; set; }
    public string? Metodo { get; set; }
    public string? Inicio { get; set; }
    public string? Fim { get; set; }
    public string? CorteValidacao { get; set; }
    public Dictionary<string, CalibracaoIndicador> Indicadores { get; set; } = new();
}

public sealed class CalibracaoIndicador
{
    /// <summary>Série real usada como alvo (id em data/fontes/series.yaml).</summary>
    public string? Serie { get; set; }
    /// <summary>Para onde o indicador anda quando nada o empurra: a parte que o modelo ainda não explica.</summary>
    public double Tendencia { get; set; }
    public double Reversao { get; set; }
    /// <summary>Multiplica as elasticidades de todas as exógenas que mexem neste indicador.</summary>
    public double EscalaExogenas { get; set; } = 1;
    public int Pontos { get; set; }
    /// <summary>Erro médio (raiz do erro quadrático, na unidade do indicador) com os parâmetros do cenário, antes de calibrar.</summary>
    public double ErroAntes { get; set; }
    /// <summary>Erro médio com os parâmetros calibrados, em todo o período.</summary>
    public double ErroDepois { get; set; }
    /// <summary>Erro nos últimos meses, calibrando só com os meses anteriores: mostra se o ajuste prevê ou só decora.</summary>
    public double? ErroValidacao { get; set; }
    public int PontosValidacao { get; set; }
    public double? FinalSimulado { get; set; }
    public double? FinalReal { get; set; }
    public string? DataFinal { get; set; }
}

/// <summary>
/// Ajusta, para cada indicador com série real, três números: a tendência, a velocidade de reversão e uma escala
/// sobre as elasticidades das exógenas. A trajetória comparada é a da sociedade indireta, que é o Brasil real:
/// mesmos choques e as leis que o Congresso de fato aprovou. A busca é determinística (grade + mínimos quadrados),
/// com uma penalidade leve que puxa a escala para 1 e a tendência para o valor inicial, para não decorar ruído.
/// </summary>
public static class Calibrador
{
    public static readonly double[] Reversoes = { 0, 0.0005, 0.001, 0.002, 0.003, 0.005, 0.0075, 0.01, 0.015, 0.02, 0.03 };
    public const double PenalidadeEscala = 0.02;
    public const double PenalidadeTendencia = 0.02;
    public const int MesesValidacao = 6;
    /// <summary>O erro de validação mede a distância depois de MesesValidacao meses sem olhar o dado: é a base da faixa de incerteza.</summary>

    /// <summary>
    /// Alvo para um índice sem estatística oficial própria (ex.: segurança 0-100), medido por uma série real que o
    /// cenário já liga a ele como exógena relativa (ex.: homicídios do Sinesp). O índice "real" do mês é
    /// inicial + elasticidade × (soma da janela / soma da janela no início − 1): a mesma regra do cenário
    /// (+10% de homicídios = −3 pontos), só que pelo nível da série e não pela soma das variações mês a mês.
    /// Cada ponto fica no primeiro dia do mês seguinte, quando o dado do mês passa a existir (como nas exógenas).
    /// </summary>
    public static List<PontoReal> AlvoDerivado(ExogenaConfig e, IEnumerable<PontoReal> serie, double inicial, DateOnly inicio)
    {
        var mensal = serie.OrderBy(p => p.Data)
            .GroupBy(p => (p.Data.Year, p.Data.Month))
            .Select(g => (Mes: new DateOnly(g.Key.Year, g.Key.Month, 1), Valor: g.Last().Valor))
            .ToList();
        int n = Math.Max(1, e.JanelaMeses);
        var somas = new List<(DateOnly Quando, double Soma)>();
        for (int i = n - 1; i < mensal.Count; i++)
        {
            double s = 0;
            for (int k = 0; k < n; k++) s += mensal[i - k].Valor;
            somas.Add((mensal[i].Mes.AddMonths(1), s));
        }
        // referência: a última janela já conhecida no início do cenário
        var anteriores = somas.Where(x => x.Quando <= inicio).ToList();
        if (anteriores.Count == 0 || anteriores[^1].Soma <= 0) return new();
        double referencia = anteriores[^1].Soma;
        return somas.Where(x => x.Quando >= inicio)
            .Select(x => new PontoReal(x.Quando, Math.Round(inicial + e.Elasticidade * (x.Soma / referencia - 1), 4)))
            .ToList();
    }

    public static CalibracaoArquivo Calibrar(Cenario cenario, RepositorioDados dados,
        IReadOnlyDictionary<string, (string Serie, List<PontoReal> Pontos)> alvos)
    {
        int totalDias = cenario.Fim.DayNumber - cenario.Inicio.DayNumber;
        var r = new CalibracaoArquivo
        {
            GeradoEm = DateTime.UtcNow.ToString("yyyy-MM-ddTHH:mm:ssZ"),
            Motor = Motor.Versao,
            Metodo = "grade de escala (0 a 3) e reversão, tendência por mínimos quadrados; penalidade leve para escala 1 e tendência inicial",
            Inicio = cenario.Inicio.ToString("yyyy-MM-dd"),
            Fim = cenario.Fim.ToString("yyyy-MM-dd"),
        };
        var (exo, fixo) = Agenda(cenario, dados, totalDias);

        foreach (var (indId, (serie, pontos)) in alvos.OrderBy(x => x.Key, StringComparer.Ordinal))
        {
            int idx = cenario.Indicadores.FindIndex(i => i.Id == indId);
            if (idx < 0) continue;
            var cfg = cenario.Indicadores[idx];
            var obs = Observacoes(pontos, cenario.Inicio, totalDias);
            if (obs.Count < 3) continue;

            var corte = obs[^1].Dia - 30 * MesesValidacao;
            var treino = obs.Where(o => o.Dia <= corte).ToList();
            var teste = obs.Where(o => o.Dia > corte).ToList();

            var ind = Ajustar(cfg, exo[idx], fixo[idx], obs);
            ind.Serie = serie;
            ind.Pontos = obs.Count;
            ind.ErroAntes = Erro(cfg, exo[idx], fixo[idx], obs, cfg.Tendencia ?? cfg.Inicial, cfg.Reversao, 1);
            ind.ErroDepois = Erro(cfg, exo[idx], fixo[idx], obs, ind.Tendencia, ind.Reversao, ind.EscalaExogenas);
            if (treino.Count >= 3 && teste.Count > 0)
            {
                var t = Ajustar(cfg, exo[idx], fixo[idx], treino);
                ind.ErroValidacao = Math.Round(Erro(cfg, exo[idx], fixo[idx], teste, t.Tendencia, t.Reversao, t.EscalaExogenas), 4);
                ind.PontosValidacao = teste.Count;
                r.CorteValidacao ??= cenario.Inicio.AddDays(corte).ToString("yyyy-MM-dd");
            }
            var traj = Trajetoria(cfg, exo[idx], fixo[idx], ind.Tendencia, ind.Reversao, ind.EscalaExogenas);
            var ultimo = obs[^1];
            ind.FinalSimulado = Math.Round(traj[ultimo.Dia], 4);
            ind.FinalReal = ultimo.Valor;
            ind.DataFinal = cenario.Inicio.AddDays(ultimo.Dia).ToString("yyyy-MM-dd");
            ind.ErroAntes = Math.Round(ind.ErroAntes, 4);
            ind.ErroDepois = Math.Round(ind.ErroDepois, 4);
            r.Indicadores[indId] = ind;
        }
        return r;
    }

    /// <summary>Aplica uma calibração ao cenário: tendência e reversão dos indicadores e escala das exógenas.</summary>
    public static void Aplicar(Cenario cenario, CalibracaoArquivo cal)
    {
        foreach (var (id, c) in cal.Indicadores)
        {
            var ind = cenario.Indicadores.FirstOrDefault(i => i.Id == id);
            if (ind is null) continue;
            ind.Tendencia = c.Tendencia;
            ind.Reversao = c.Reversao;
            // Erro fora da amostra (últimos meses) quando existe; senão, o erro do ajuste.
            var erro = c.ErroValidacao ?? c.ErroDepois;
            if (erro > 0) cenario.Incerteza[id] = erro;
            foreach (var e in cenario.Exogenas.Where(e => e.Indicador == id))
                e.Elasticidade = Math.Round(e.Elasticidade * c.EscalaExogenas, 6);
        }
    }

    // ---- interno ----

    private sealed record Obs(int Dia, double Valor);

    /// <summary>Por indicador e dia: quanto entra (por dia) e quanto desloca a tendência, separando exógenas do resto.</summary>
    private sealed class Fluxo
    {
        public double[] Valor = Array.Empty<double>();
        public double[] Tendencia = Array.Empty<double>();
    }

    private static (Fluxo[] Exo, Fluxo[] Fixo) Agenda(Cenario c, RepositorioDados dados, int totalDias)
    {
        int n = c.Indicadores.Count;
        Fluxo Novo() => new() { Valor = new double[totalDias + 1], Tendencia = new double[totalDias + 1] };
        var exo = Enumerable.Range(0, n).Select(_ => Novo()).ToArray();
        var fixo = Enumerable.Range(0, n).Select(_ => Novo()).ToArray();

        void Somar(Fluxo[] alvo, IEnumerable<Efeito> efeitos, int diaDecisao)
        {
            foreach (var e in efeitos)
            {
                int i = c.Indicadores.FindIndex(x => x.Id == e.Indicador);
                if (i < 0) continue;
                double total = e.Tipo == "relativo" ? e.Valor * c.Indicadores[i].Inicial : e.Valor;
                int dur = Math.Max(1, e.DuracaoDias);
                int ini = diaDecisao + Math.Max(0, e.DefasagemDias);
                for (int d = ini; d < ini + dur && d <= totalDias; d++)
                {
                    alvo[i].Valor[d] += total / dur;
                    if (e.Persistente) alvo[i].Tendencia[d] += total / dur;
                }
            }
        }

        foreach (var ch in dados.Choques.Where(ch => ch.Data >= c.Inicio && ch.Data <= c.Fim))
            Somar(ch.Id.StartsWith("exogena-", StringComparison.Ordinal) ? exo : fixo, ch.Efeitos, ch.Data.DayNumber - c.Inicio.DayNumber);

        // Leis e atos que de fato valeram no Brasil (sociedade indireta).
        foreach (var p in dados.Proposicoes.Values)
        {
            DateOnly? data = null;
            bool aprovada = false;
            if (p.Atos.Count > 0 && p.Atos.All(dados.Atos.ContainsKey))
            {
                data = p.Atos.Select(a => dados.Atos[a].Data).Min();
                aprovada = true;
            }
            else if (p.Votacoes.Count > 0 && p.Votacoes.All(dados.Votacoes.ContainsKey))
            {
                var vs = p.Votacoes.Select(v => dados.Votacoes[v]).OrderBy(v => v.Data).ToList();
                if (vs.Any(v => v.Aprovada is null)) continue;
                data = vs[^1].Data;
                aprovada = Decisor.Indireta(vs).Aprovada;
            }
            if (data is null || !aprovada || data < c.Inicio || data > c.Fim) continue;
            Somar(fixo, p.Efeitos, data.Value.DayNumber - c.Inicio.DayNumber);
        }
        return (exo, fixo);
    }

    /// <summary>Séries mensais medem o mês inteiro: compara com o último dia do mês.</summary>
    private static List<Obs> Observacoes(List<PontoReal> pontos, DateOnly inicio, int totalDias) =>
        pontos.GroupBy(p => (p.Data.Year, p.Data.Month))
            .Select(g => (Data: new DateOnly(g.Key.Year, g.Key.Month, 1).AddMonths(1).AddDays(-1), Valor: g.OrderBy(p => p.Data).Last().Valor))
            .Select(x => new Obs(x.Data.DayNumber - inicio.DayNumber, x.Valor))
            .Where(o => o.Dia >= 0 && o.Dia <= totalDias)
            .OrderBy(o => o.Dia).ToList();

    /// <summary>Mesma conta de EstadoSociedade.Avancar, só para um indicador.</summary>
    private static double[] Trajetoria(IndicadorConfig cfg, Fluxo exo, Fluxo fixo, double tendencia, double reversao, double escala,
        bool limitar = true)
    {
        int n = exo.Valor.Length;
        var v = new double[n];
        double x = cfg.Inicial, t = tendencia;
        for (int d = 0; d < n; d++)
        {
            x += escala * exo.Valor[d] + fixo.Valor[d];
            t += escala * exo.Tendencia[d] + fixo.Tendencia[d];
            x += reversao * (t - x);
            if (limitar) x = Math.Clamp(x, cfg.Min, cfg.Max);
            v[d] = x;
        }
        return v;
    }

    private static double Erro(IndicadorConfig cfg, Fluxo exo, Fluxo fixo, List<Obs> obs, double tendencia, double reversao, double escala)
    {
        var traj = Trajetoria(cfg, exo, fixo, tendencia, reversao, escala);
        return Math.Sqrt(obs.Average(o => Math.Pow(traj[o.Dia] - o.Valor, 2)));
    }

    private static CalibracaoIndicador Ajustar(IndicadorConfig cfg, Fluxo exo, Fluxo fixo, List<Obs> obs)
    {
        double media = obs.Average(o => o.Valor);
        double dp = Math.Sqrt(obs.Average(o => Math.Pow(o.Valor - media, 2)));
        double escalaErro = Math.Max(dp, Math.Max(Math.Abs(cfg.Inicial) * 0.01, 1e-6));
        double v = escalaErro * escalaErro;
        bool temExo = exo.Valor.Any(x => x != 0);

        CalibracaoIndicador? melhor = null;
        double melhorPerda = double.PositiveInfinity;
        var escalas = temExo ? Enumerable.Range(0, 61).Select(k => k * 0.05).ToArray() : new[] { 1.0 };
        foreach (var s in escalas)
            foreach (var r in Reversoes)
            {
                // Sem os limites, o valor em cada dia é afim na tendência: x = a + b·T. Duas rodadas dão a e b.
                var a = Trajetoria(cfg, exo, fixo, 0, r, s, limitar: false);
                var ab = Trajetoria(cfg, exo, fixo, 1, r, s, limitar: false);
                double sbb = 0, sby = 0;
                foreach (var o in obs)
                {
                    double b = ab[o.Dia] - a[o.Dia];
                    sbb += b * b; sby += b * (o.Valor - a[o.Dia]);
                }
                int n = obs.Count;
                double lam = PenalidadeTendencia;
                double tend = (sby / n + lam * cfg.Inicial) / (sbb / n + lam);
                double perda = Math.Pow(Erro(cfg, exo, fixo, obs, tend, r, s), 2) / v
                               + PenalidadeEscala * Math.Pow(s - 1, 2)
                               + lam * Math.Pow(tend - cfg.Inicial, 2) / v;
                if (perda < melhorPerda - 1e-12)
                {
                    melhorPerda = perda;
                    melhor = new CalibracaoIndicador { Tendencia = Math.Round(tend, 4), Reversao = r, EscalaExogenas = Math.Round(s, 2) };
                }
            }
        return melhor!;
    }
}
