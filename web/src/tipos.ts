// Formato do JSON que o motor (src/Plenario.Core/Simulacao/Resultado.cs) publica.

export interface Resultado {
  cenario: string;
  nomeCenario: string;
  hashEntrada: string;
  versaoMotor: string;
  inicio: string;
  fim: string;
  /** Até aqui, dado real; depois, projeção. */
  hoje?: string | null;
  /** Erro típico da projeção por indicador depois de mesesIncerteza meses. */
  incerteza?: Record<string, number>;
  mesesIncerteza?: number;
  agentes: number;
  indicadores: IndicadorInfo[];
  sociedades: SerieSociedade[];
  decisoes: DecisaoComparada[];
  eventos: Evento[];
  pendencias: { proposicao: string; motivo: string }[];
}

/** Conferência das projeções guardadas contra o dado oficial (data/auditoria/<cenario>.json, comando auditar). */
export interface Auditoria {
  cenario: string;
  sociedade: string;
  geradoEm: string;
  fotos: number;
  safras: string[];
  indicadores: Record<string, {
    serie: string;
    comparacoes: {
      feitaEm: string; mes: string; horizonte: number; projetado: number; real: number; erro: number;
      p10?: number | null; p90?: number | null; dentro?: boolean | null;
    }[];
    resumo: { faixa: string; de: number; ate: number; n: number; erroMedio: number; vies: number; cobertura?: number | null }[];
  }>;
}

export interface IndicadorInfo {
  id: string;
  nome: string;
  unidade: string | null;
  inicial: number;
  sentido: number;
}

export interface SerieSociedade {
  id: string;
  nome: string;
  metodo: string;
  serie: PontoSerie[];
}

export interface PontoSerie {
  data: string;
  indicadores: Record<string, number>;
  bemEstar: Record<string, number>;
}

export interface ResultadoSociedade {
  aprovada: boolean;
  proporcaoSim: number;
  pesoSim: number;
  pesoNao: number;
  participantes: number;
  origem: string;
}

export interface DecisaoComparada {
  data: string;
  proposicao: string;
  titulo: string;
  porSociedade: Record<string, ResultadoSociedade>;
}

export interface Evento {
  data: string;
  tipo: "lei" | "ato" | "choque" | "dado";
  id: string;
  titulo: string;
  descricao: string | null;
  locais: string[];
  fontes: { titulo: string; url: string | null }[];
  porSociedade: Record<string, { emVigor: boolean; indicadores: Record<string, number> }>;
}

/** O estado de uma sociedade num dia, interpolado entre os pontos da série. */
export interface EstadoDia {
  data: Date;
  indicadores: Record<string, number>;
  bemEstar: Record<string, number>;
}
