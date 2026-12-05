// Cloudflare Pages Functions: /p/<id> é o link compartilhado de uma proposição (servidor/compartilhado.ts).
import { paginaProposicao, type ProposicaoLink } from "../../servidor/compartilhado";

interface Contexto { request: Request; params: { id: string | string[] }; env: { ABERTAS_URL?: string } }

export const onRequest = async (ctx: Contexto) => {
  const url = new URL(ctx.request.url);
  const id = String(ctx.params.id);
  let a: ProposicaoLink | null = null;
  try {
    // Mesma lista que a API usa (servidor/api.ts): publicada com o site, ou onde ABERTAS_URL apontar.
    const r = await fetch(new URL(ctx.env.ABERTAS_URL ?? "/resultados/abertas.json", url.origin).toString());
    if (r.ok) a = ((await r.json()) as ProposicaoLink[]).find((x) => x.id === id) ?? null;
  } catch { /* sem a lista, a prévia usa o título do site */ }
  return new Response(paginaProposicao(id, a, url.origin), {
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=600",
    "X-Content-Type-Options": "nosniff", "Referrer-Policy": "strict-origin-when-cross-origin", "Content-Security-Policy": "frame-ancestors 'none'" },
  });
};
