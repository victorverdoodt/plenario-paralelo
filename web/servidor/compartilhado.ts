// Página do link compartilhado de uma proposição (/p/<id>): traz título e descrição próprios para a prévia no
// WhatsApp, X e Telegram, e manda a pessoa para o site já com a proposição aberta (/?proposicao=<id>).
// O link não identifica quem compartilhou nem como votou (ADR-4): é o mesmo para todo mundo.

export interface ProposicaoLink {
  id: string; sigla: string; titulo: string | null; ementa: string | null; resumo: string | null;
  estado: "aberta" | "encerrada"; aprovadaNaCamara: boolean | null;
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const corta = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1).trimEnd() + "…" : s);

/** HTML da página de prévia. Sem a proposição (id desconhecido), usa o título do site e manda para a pauta. */
export function paginaProposicao(id: string, a: ProposicaoLink | null, origem: string): string {
  const destino = `${origem}/?proposicao=${encodeURIComponent(id)}`;
  const titulo = a ? corta(`${a.sigla}: ${a.titulo ?? a.ementa ?? a.id}`, 110) : "Plenário Paralelo";
  const chamada = !a ? "Vote nas proposições da Câmara antes dos deputados."
    : a.estado === "aberta" ? "Em votação no Plenário Paralelo: vote antes dos deputados."
    : `A Câmara ${a.aprovadaNaCamara ? "aprovou" : "rejeitou"}. Veja como votou quem participa do Plenário Paralelo.`;
  const texto = a?.resumo ?? (a?.titulo ? a.ementa : null);
  const descricao = corta(texto ? `${chamada} ${texto}` : chamada, 240);
  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8" />
<title>${esc(titulo)}</title>
<meta name="description" content="${esc(descricao)}" />
<meta property="og:type" content="website" />
<meta property="og:site_name" content="Plenário Paralelo" />
<meta property="og:title" content="${esc(titulo)}" />
<meta property="og:description" content="${esc(descricao)}" />
<meta property="og:url" content="${esc(`${origem}/p/${encodeURIComponent(id)}`)}" />
<meta property="og:image" content="${esc(`${origem}/og.png`)}" />
<meta property="og:image:width" content="1200" />
<meta property="og:image:height" content="630" />
<meta name="twitter:card" content="summary_large_image" />
<link rel="canonical" href="${esc(destino)}" />
<meta http-equiv="refresh" content="0; url=${esc(destino)}" />
</head>
<body>
<p><a href="${esc(destino)}">${esc(titulo)}</a></p>
<script>location.replace(${JSON.stringify(destino).replace(/</g, "\\u003c")});</script>
</body>
</html>
`;
}
