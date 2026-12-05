// Tempo agora nas 27 capitais, direto do navegador para a Open-Meteo (gratuita, sem chave, CC BY 4.0).
// Nada do visitante vai junto: o pedido só leva as coordenadas fixas das capitais.
import { UFS } from "../dados/geografia";

export interface TempoCapital {
  uf: string;
  capital: string;
  temperatura: number;
  /** mm na última hora. */
  chuva: number;
  nuvens: number;
  codigo: number;
  dia: boolean;
}

const URL_BASE = "https://api.open-meteo.com/v1/forecast";

/** Códigos WMO resumidos em palavras e ícone. */
export function descreverTempo(t: TempoCapital): { icone: string; texto: string } {
  const c = t.codigo;
  if (c >= 95) return { icone: "⛈️", texto: "trovoada" };
  if (c >= 80 || (c >= 61 && c <= 67)) return { icone: "🌧️", texto: "chuva" };
  if (c >= 51 && c <= 57) return { icone: "🌦️", texto: "garoa" };
  if (c === 45 || c === 48) return { icone: "🌫️", texto: "neblina" };
  if (c >= 2) return { icone: t.dia ? "⛅" : "☁️", texto: "nublado" };
  return { icone: t.dia ? "☀️" : "🌙", texto: t.dia ? "céu limpo" : "noite limpa" };
}

export async function buscarTempo(): Promise<TempoCapital[]> {
  const q = new URLSearchParams({
    latitude: UFS.map((u) => u.capitalPos[0]).join(","),
    longitude: UFS.map((u) => u.capitalPos[1]).join(","),
    current: "temperature_2m,precipitation,cloud_cover,weather_code,is_day",
    timezone: "America/Sao_Paulo",
  });
  const r = await fetch(`${URL_BASE}?${q}`);
  if (!r.ok) throw new Error(`Open-Meteo respondeu ${r.status}`);
  const json = await r.json();
  const lista = (Array.isArray(json) ? json : [json]) as { current: Record<string, number> }[];
  return lista.map((x, i) => ({
    uf: UFS[i].uf,
    capital: UFS[i].capital,
    temperatura: x.current.temperature_2m,
    chuva: x.current.precipitation ?? 0,
    nuvens: x.current.cloud_cover ?? 0,
    codigo: x.current.weather_code ?? 0,
    dia: x.current.is_day === 1,
  }));
}

const URL_AR = "https://air-quality-api.open-meteo.com/v1/air-quality";

/** Partículas finas (PM2,5, µg/m³) agora nas capitais, pelo modelo CAMS do Copernicus via Open-Meteo (sem chave). */
export async function buscarAr(): Promise<Map<string, number>> {
  const q = new URLSearchParams({
    latitude: UFS.map((u) => u.capitalPos[0]).join(","),
    longitude: UFS.map((u) => u.capitalPos[1]).join(","),
    current: "pm2_5",
    timezone: "America/Sao_Paulo",
  });
  const r = await fetch(`${URL_AR}?${q}`);
  if (!r.ok) throw new Error(`Open-Meteo (ar) respondeu ${r.status}`);
  const json = await r.json();
  const lista = (Array.isArray(json) ? json : [json]) as { current?: Record<string, number | null> }[];
  const m = new Map<string, number>();
  lista.forEach((x, i) => {
    const v = x.current?.pm2_5;
    if (typeof v === "number" && Number.isFinite(v)) m.set(UFS[i].uf, v);
  });
  return m;
}
