using System.Security.Cryptography;
using System.Text;
using Plenario.Core.Config;
using Plenario.Core.Decisao;
using Plenario.Core.Modelo;

namespace Plenario.Core.Simulacao;

/// <summary>
/// Roda as sociedades lado a lado, dia a dia. Todas começam iguais e recebem os mesmos choques;
/// a única diferença entre elas é quem decide cada proposição.
/// </summary>
public sealed class Motor
{
    public const string Versao = "0.1.0";

    private readonly Cenario _cenario;
    private readonly RepositorioDados _dados;
    private readonly string _cenarioResolvido;

    public Motor(Cenario cenario, RepositorioDados dados, string cenarioResolvido)
    {
        _cenario = cenario;
        _dados = dados;
        _cenarioResolvido = cenarioResolvido;
    }

    /// <summary>Material para o site recalcular sociedades com outras regras (preenchido por Rodar).</summary>
    public Urna? Urna { get; private set; }

    public ResultadoSimulacao Rodar()
    {
        var agentes = GeradorPopulacao.Gerar(_cenario, _dados.PopulacaoUf);
        var bemEstar = new ModeloBemEstar(_cenario, agentes);
        var eleitorado = new EleitoradoSintetico(_cenario, agentes, bemEstar);
        var sociedades = _cenario.Sociedades.Where(s => s.Ativa).ToList();
        var estados = sociedades.ToDictionary(s => s.Id, _ => new EstadoSociedade(_cenario.Indicadores));
        var composicoes = sociedades.Where(s => s.PosEstratificacao.Count > 0)
            .ToDictionary(s => s.Id, s => Decisor.Composicao(s.PosEstratificacao, agentes));

        var resultado = new ResultadoSimulacao
        {
            Cenario = _cenario.Id,
            NomeCenario = _cenario.Nome,
            HashEntrada = CalcularHash(),
            Inicio = _cenario.Inicio,
            Fim = _cenario.Fim,
            Hoje = _cenario.Hoje,
            Incerteza = new Dictionary<string, double>(_cenario.Incerteza.Select(kv => KeyValuePair.Create(kv.Key, Math.Round(kv.Value, 4)))),
            Agentes = agentes.Count,
            Indicadores = _cenario.Indicadores.Select(i => new IndicadorInfo(i.Id, i.Nome, i.Unidade, i.Inicial, i.Sentido)).ToList(),
            Sociedades = sociedades.Select(s => new SerieSociedade { Id = s.Id, Nome = s.Nome, Metodo = s.Metodo.ToString().ToLowerInvariant() }).ToList(),
        };

        var eventos = MontarEventos(resultado.Pendencias);
        var choquesPorData = _dados.Choques.Where(c => c.Data >= _cenario.Inicio && c.Data <= _cenario.Fim)
            .GroupBy(c => c.Data).ToDictionary(g => g.Key, g => g.ToList());
        var grupos = GruposBemEstar(agentes);
        var urna = MontadorUrna.Iniciar(_cenario, agentes, bemEstar, grupos.Keys, g => grupos[g]);
        var semLeis = new EstadoSociedade(_cenario.Indicadores);

        int totalDias = _cenario.Fim.DayNumber - _cenario.Inicio.DayNumber;
        for (int dia = 0; dia <= totalDias; dia++)
        {
            var data = _cenario.Inicio.AddDays(dia);

            if (choquesPorData.TryGetValue(data, out var choques))
                foreach (var ch in choques)
                {
                    foreach (var est in estados.Values)
                        est.Agendar(ch.Efeitos, dia, bemEstar.Indice, "choque:" + ch.Id);
                    semLeis.Agendar(ch.Efeitos, dia, bemEstar.Indice, "choque:" + ch.Id);
                    if (ch.Oculto) continue;
                    var ev = new Evento
                    {
                        Data = data, Tipo = "choque", Id = ch.Id, Titulo = ch.Titulo, Descricao = ch.Descricao,
                        Locais = ch.Locais.ToList(),
                        Fontes = ch.Fontes.Select(f => new FonteEvento(f.Titulo, f.Url))
                            .Concat(ch.Fonte is { } fo ? new[] { new FonteEvento(fo, null) } : Array.Empty<FonteEvento>()).ToList(),
                    };
                    foreach (var s in sociedades) ev.PorSociedade[s.Id] = Mudanca(true, ch.Efeitos);
                    resultado.Eventos.Add(ev);
                }

            if (eventos.TryGetValue(data, out var props))
            {
                foreach (var (prop, votacoes, ato) in props)
                {
                    var indireta = ato != null
                        ? new ResultadoDecisao(true, 0, 0, 0, "ato:" + ato.Id)
                        : Decisor.Indireta(votacoes);
                    var (cedulas, origem) = Cedulas(prop, eleitorado);
                    urna.Proposicoes.Add(MontadorUrna.Proposicao(_cenario, prop, data, dia, indireta.Aprovada, origem, cedulas, _dados.AreasPorTema));
                    var dec = new DecisaoComparada { Data = data, Proposicao = prop.Id, Titulo = prop.Titulo };
                    var evento = new Evento
                    {
                        Data = data, Tipo = ato != null ? "ato" : "lei", Id = prop.Id, Titulo = prop.Titulo, Descricao = prop.Ementa,
                        Locais = prop.Locais.ToList(),
                        Fontes = (ato != null
                                ? new[] { new FonteEvento($"{ato.Tipo} {ato.Numero}: {ato.Ementa}", ato.Url) }
                                : votacoes.Select(v => new FonteEvento(DescreverVotacao(v), v.Url)))
                            .Concat(prop.Fontes.Select(f => new FonteEvento(f.Titulo, f.Url))).ToList(),
                    };
                    foreach (var s in sociedades)
                    {
                        var r = s.Metodo == MetodoDecisao.Indireta
                            ? indireta
                            : Decisor.Direta(s, cedulas, composicoes.GetValueOrDefault(s.Id), origem);
                        dec.PorSociedade[s.Id] = new ResultadoSociedade(r.Aprovada, Math.Round(r.ProporcaoSim, 4),
                            Math.Round(r.PesoSim, 2), Math.Round(r.PesoNao, 2), r.Participantes, r.Origem);
                        if (r.Aprovada) estados[s.Id].Agendar(prop.Efeitos, dia, bemEstar.Indice, "lei:" + prop.Id);
                        evento.PorSociedade[s.Id] = Mudanca(r.Aprovada, prop.Efeitos);
                    }
                    resultado.Decisoes.Add(dec);
                    resultado.Eventos.Add(evento);
                }
            }

            foreach (var est in estados.Values) est.Avancar(dia);
            semLeis.Avancar(dia);

            if (dia % Math.Max(1, _cenario.Saida.IntervaloDias) == 0 || dia == totalDias)
            {
                foreach (var serie in resultado.Sociedades)
                    serie.Serie.Add(Ponto(data, estados[serie.Id], agentes, bemEstar, grupos));
                urna.Base.Add(new PontoBase(data, dia, semLeis.Valores.Select(v => Math.Round(v, 9)).ToArray()));
            }
        }
        Urna = urna;
        return resultado;
    }

    private MudancaSociedade Mudanca(bool emVigor, IEnumerable<Efeito> efeitos)
    {
        var m = new MudancaSociedade { EmVigor = emVigor };
        if (!emVigor) return m;
        foreach (var e in efeitos)
        {
            var ind = _cenario.Indicadores.FirstOrDefault(i => i.Id == e.Indicador);
            if (ind is null) continue;
            double delta = e.Tipo == "relativo" ? e.Valor * ind.Inicial : e.Valor;
            m.Indicadores[e.Indicador] = Math.Round(m.Indicadores.GetValueOrDefault(e.Indicador) + delta, 6);
        }
        return m;
    }

    private (List<Cedula>, string) Cedulas(Proposicao prop, EleitoradoSintetico eleitorado)
    {
        var fonte = _cenario.Eleitorado.Fonte;
        bool temReais = _dados.VotosCidadaos.TryGetValue(prop.Id, out var reais) && reais.Count > 0;
        if (fonte == "real" || (fonte == "misto" && temReais))
            return (temReais ? EleitoradoSintetico.DeVotosReais(reais!) : new List<Cedula>(), temReais ? "plataforma" : "sem-votos");
        return (eleitorado.Votar(prop), "sintetico");
    }

    /// <summary>
    /// Data de decisão de cada proposição. Com ato do Executivo, é a data do primeiro ato (a proposição entra em vigor
    /// sem votação). Senão, é a da última votação real que a decide.
    /// </summary>
    private Dictionary<DateOnly, List<(Proposicao, List<Votacao>, AtoExecutivo?)>> MontarEventos(List<Pendencia> pendencias)
    {
        var r = new Dictionary<DateOnly, List<(Proposicao, List<Votacao>, AtoExecutivo?)>>();
        void Add(DateOnly data, Proposicao p, List<Votacao> v, AtoExecutivo? ato)
        {
            if (data < _cenario.Inicio || data > _cenario.Fim) { pendencias.Add(new(p.Id, $"decidida em {data:yyyy-MM-dd}, fora do período do cenário")); return; }
            if (!r.TryGetValue(data, out var lista)) r[data] = lista = new();
            lista.Add((p, v, ato));
        }
        foreach (var prop in _dados.Proposicoes.Values.OrderBy(p => p.Id, StringComparer.Ordinal))
        {
            if (prop.Atos.Count > 0)
            {
                var faltandoAtos = prop.Atos.Where(a => !_dados.Atos.ContainsKey(a)).ToList();
                if (faltandoAtos.Count > 0) { pendencias.Add(new(prop.Id, "atos ainda não ingeridos: " + string.Join(", ", faltandoAtos))); continue; }
                var primeiro = prop.Atos.Select(a => _dados.Atos[a]).OrderBy(a => a.Data).ThenBy(a => a.Id, StringComparer.Ordinal).First();
                Add(primeiro.Data, prop, new List<Votacao>(), primeiro);
                continue;
            }
            if (prop.Votacoes.Count == 0) { pendencias.Add(new(prop.Id, "nenhuma votação ou ato associado")); continue; }
            var faltando = prop.Votacoes.Where(v => !_dados.Votacoes.ContainsKey(v)).ToList();
            if (faltando.Count > 0) { pendencias.Add(new(prop.Id, "votações ainda não ingeridas: " + string.Join(", ", faltando))); continue; }
            var votacoes = prop.Votacoes.Select(v => _dados.Votacoes[v]).OrderBy(v => v.Data).ThenBy(v => v.Id, StringComparer.Ordinal).ToList();
            var sem = votacoes.Where(v => v.Aprovada is null).Select(v => v.Id).ToList();
            if (sem.Count > 0) { pendencias.Add(new(prop.Id, "votação sem resultado: " + string.Join(", ", sem))); continue; }
            Add(votacoes[^1].Data, prop, votacoes, null);
        }
        return r;
    }

    private Dictionary<string, List<Agente>> GruposBemEstar(List<Agente> agentes)
    {
        var g = new Dictionary<string, List<Agente>> { ["brasil"] = agentes };
        foreach (var attr in _cenario.BemEstar.Agregar)
            foreach (var grupo in agentes.GroupBy(a => a.Atributo(attr) ?? "?").OrderBy(x => x.Key, StringComparer.Ordinal))
                g[$"{attr}:{grupo.Key}"] = grupo.ToList();
        return g;
    }

    private PontoSerie Ponto(DateOnly data, EstadoSociedade est, List<Agente> agentes, ModeloBemEstar bem,
        Dictionary<string, List<Agente>> grupos)
    {
        var p = new PontoSerie { Data = data };
        for (int i = 0; i < _cenario.Indicadores.Count; i++)
            p.Indicadores[_cenario.Indicadores[i].Id] = Math.Round(est.Valores[i], 6);
        var porAgente = new double[agentes.Count];
        foreach (var a in agentes) porAgente[a.Id] = bem.BemEstar(a, est.Valores);
        foreach (var (nome, membros) in grupos)
        {
            double soma = 0, peso = 0;
            foreach (var a in membros) { soma += porAgente[a.Id] * a.Peso; peso += a.Peso; }
            p.BemEstar[nome] = Math.Round(peso == 0 ? 0 : soma / peso, 6);
        }
        return p;
    }

    private string CalcularHash()
    {
        using var sha = SHA256.Create();
        void Add(string s) { var b = Encoding.UTF8.GetBytes(s); sha.TransformBlock(b, 0, b.Length, null, 0); }
        Add("motor:" + Versao + "\n");
        Add(_cenarioResolvido);
        foreach (var f in _dados.ArquivosLidos)
        {
            Add("\n#" + Path.GetFileName(f) + "\n");
            Add(File.ReadAllText(f).ReplaceLineEndings("\n"));
        }
        sha.TransformFinalBlock(Array.Empty<byte>(), 0, 0);
        return Convert.ToHexString(sha.Hash!).ToLowerInvariant();
    }

    /// <summary>Texto da fonte de uma votação no feed; votação simbólica (placar 0 x 0) diz o resultado em vez do placar.</summary>
    public static string DescreverVotacao(Votacao v)
    {
        var casa = v.Casa == "camara" ? "na Câmara" : "no Senado";
        var data = v.Data.ToString("dd/MM/yyyy", System.Globalization.CultureInfo.InvariantCulture);
        if (v.Placar.Sim + v.Placar.Nao == 0)
            return $"Votação simbólica {casa} em {data}: " + (v.Aprovada switch
            {
                true => "aprovada",
                false => "rejeitada",
                _ => "resultado não informado",
            });
        return $"Votação {casa} em {data}: {v.Placar.Sim} sim, {v.Placar.Nao} não";
    }
}
