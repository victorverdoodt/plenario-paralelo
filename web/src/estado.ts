import type { EstadoDia, Evento, Resultado, SerieSociedade } from "./tipos";

export const DIA = 86_400_000;
export const data = (s: string) => new Date(s + "T12:00:00Z");

/** Estado de uma sociedade num dia: interpolação linear entre os dois pontos da série que cercam a data. */
export function estadoEm(serie: SerieSociedade, quando: Date): EstadoDia {
  const pts = serie.serie;
  const t = quando.getTime();
  let i = pts.findIndex((p) => data(p.data).getTime() >= t);
  if (i <= 0) {
    const p = pts[i === 0 ? 0 : pts.length - 1];
    return { data: quando, indicadores: { ...p.indicadores }, bemEstar: { ...p.bemEstar } };
  }
  const a = pts[i - 1], b = pts[i];
  const ta = data(a.data).getTime(), tb = data(b.data).getTime();
  const k = (t - ta) / Math.max(1, tb - ta);
  const mix = (x: Record<string, number>, y: Record<string, number>) =>
    Object.fromEntries(Object.keys(x).map((key) => [key, x[key] + ((y[key] ?? x[key]) - x[key]) * k]));
  return { data: quando, indicadores: mix(a.indicadores, b.indicadores), bemEstar: mix(a.bemEstar, b.bemEstar) };
}

export function eventosAte(r: Resultado, quando: Date): Evento[] {
  return r.eventos.filter((e) => data(e.data).getTime() <= quando.getTime());
}

export function eventosRecentes(r: Resultado, quando: Date, dias = 45): Evento[] {
  const t = quando.getTime();
  return r.eventos.filter((e) => {
    const te = data(e.data).getTime();
    return te <= t && t - te <= dias * DIA;
  });
}
