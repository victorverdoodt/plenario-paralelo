/**
 * Avisos no aparelho (web push) de quem segue parlamentares: validação da inscrição que o navegador manda.
 * A inscrição não se liga a conta (ADR-4): só o endereço do serviço de push, as chaves dela e quem é seguido.
 */
import { idValido, MAX_SEGUINDO, TIPOS, type TipoEvento } from "../src/seguir.ts";

/**
 * Serviços de push dos navegadores. Só eles são aceitos: o envio diário faz um POST em cada endpoint, então um
 * endereço qualquer transformaria a rodada num disparador de pedidos para terceiros.
 */
export const HOSTS_PUSH = [
  /^fcm\.googleapis\.com$/, /^android\.googleapis\.com$/, // Chrome, Edge (Android), Opera, Samsung
  /^updates\.push\.services\.mozilla\.com$/, // Firefox
  /^web\.push\.apple\.com$/, /^[a-z0-9-]+\.push\.apple\.com$/, // Safari
  /^[a-z0-9-]+\.notify\.windows\.com$/, // Edge (Windows)
];

/** Inscrições guardadas no total: um teto contra quem tente encher o banco com inscrições falsas. */
export const MAX_INSCRICOES = 50_000;

export interface Inscricao { endpoint: string; p256dh: string; auth: string; seguindo: string[]; tipos: TipoEvento[] }

const B64URL = /^[A-Za-z0-9_-]+={0,2}$/;

export function endpointValido(e: unknown): e is string {
  if (typeof e !== "string" || e.length > 1000) return false;
  try {
    const u = new URL(e);
    return u.protocol === "https:" && !u.port && !u.username && HOSTS_PUSH.some((h) => h.test(u.hostname));
  } catch { return false; }
}

const CHAVE_VISTO = /^[a-z]+:[A-Za-z0-9:._-]{1,60}@(camara|senado):\d{1,9}$/;
/** Marcas de lido guardadas por conta (o suficiente para 60 parlamentares em 90 dias). */
export const MAX_VISTOS = 20_000;

export interface Preferencias { seguindo: string[]; tipos: TipoEvento[]; vistos: Record<string, string> }

/** Confere o corpo de POST /api/seguindo (o que a conta segue, os filtros e o que já foi lido). */
export function validarPreferencias(corpo: unknown): Preferencias | string {
  const c = (corpo ?? {}) as { seguindo?: unknown; tipos?: unknown; vistos?: unknown };
  if (!Array.isArray(c.seguindo) || c.seguindo.length > MAX_SEGUINDO || !c.seguindo.every(idValido)) return "lista de parlamentares inválida";
  if (!Array.isArray(c.tipos) || !c.tipos.every((t) => TIPOS.includes(t as TipoEvento))) return "tipo de aviso inválido";
  const vistos = c.vistos ?? {};
  if (typeof vistos !== "object" || Array.isArray(vistos)) return "marcas de lido inválidas";
  const pares = Object.entries(vistos as Record<string, unknown>);
  if (pares.length > MAX_VISTOS || !pares.every(([k, v]) => CHAVE_VISTO.test(k) && typeof v === "string" && v.length <= 24))
    return "marcas de lido inválidas";
  return { seguindo: [...new Set(c.seguindo as string[])], tipos: [...new Set(c.tipos as TipoEvento[])], vistos: vistos as Record<string, string> };
}

/** Confere o corpo de POST /api/notificacoes. Devolve a inscrição limpa ou a mensagem de erro. */
export function validarInscricao(corpo: unknown): Inscricao | string {
  const c = (corpo ?? {}) as { inscricao?: { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }; seguindo?: unknown; tipos?: unknown };
  const endpoint = c.inscricao?.endpoint;
  if (!endpointValido(endpoint)) return "inscrição de push inválida";
  const { p256dh, auth } = c.inscricao?.keys ?? {};
  if (typeof p256dh !== "string" || typeof auth !== "string" || !B64URL.test(p256dh) || !B64URL.test(auth)
    || p256dh.length > 200 || auth.length > 100) return "chaves da inscrição inválidas";
  if (!Array.isArray(c.seguindo) || c.seguindo.length > MAX_SEGUINDO || !c.seguindo.every(idValido)) return "lista de parlamentares inválida";
  const tipos = Array.isArray(c.tipos) ? c.tipos : [];
  if (!tipos.every((t) => TIPOS.includes(t as TipoEvento))) return "tipo de aviso inválido";
  return { endpoint, p256dh, auth, seguindo: [...new Set(c.seguindo as string[])], tipos: [...new Set(tipos as TipoEvento[])] };
}
