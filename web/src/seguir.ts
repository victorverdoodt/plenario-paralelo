// Seguir parlamentares: regras puras (sem DOM), usadas pelo site, pela API e pelo envio diário das notificações push.
// Os dados vêm de out/parlamentares (comando exportar-parlamentares): só dado público publicado pela Câmara e pelo Senado.

export type TipoEvento = "voto" | "ausencia" | "gasto";
export const TIPOS: readonly TipoEvento[] = ["voto", "ausencia", "gasto"];
export const ROTULO_TIPO: Record<TipoEvento, string> = { voto: "Votos", ausencia: "Ausências", gasto: "Gastos" };

export interface Evento {
  id: string; tipo: TipoEvento; data: string; titulo: string; texto?: string; url?: string;
  /** Muda quando o evento muda (ex. o total do mês com despesas novas): volta a contar como novo. */
  assinatura?: string; voto?: string; justificada?: boolean;
}

export interface Resumo { votacoes: number; votou: number; ausente: number; justificadas: number; gastos: number }

export interface ItemIndice {
  id: string; casa: "camara" | "senado"; nome: string; partido?: string; uf?: string; foto?: string; url?: string;
  resumo: Resumo; ultimo?: string;
}

export interface Atividade extends Omit<ItemIndice, "ultimo"> { desde: string; ate: string; eventos: Evento[] }

/** Quantos parlamentares uma pessoa pode seguir (limite também na API das notificações push). */
export const MAX_SEGUINDO = 60;

const ID = /^(camara|senado):\d{1,9}$/;
export const idValido = (id: unknown): id is string => typeof id === "string" && ID.test(id);

/** "camara:204554" → "camara-204554.json", o arquivo da atividade em parlamentares/. */
export const arquivoDe = (id: string) => id.replace(":", "-") + ".json";

/** Marca de lido de um evento: o id e a assinatura (vazia para eventos que não mudam). */
export const marca = (e: Evento) => e.assinatura ?? "";

/** Eventos ainda não vistos (ou que mudaram desde que foram vistos), só dos tipos escolhidos. */
export function naoVistos(eventos: Evento[], vistos: Record<string, string>, tipos: readonly TipoEvento[] = TIPOS): Evento[] {
  return eventos.filter((e) => tipos.includes(e.tipo) && vistos[e.id] !== marca(e));
}

/**
 * Notificação push do dia para uma inscrição: os eventos novos dos parlamentares seguidos desde o último envio.
 * `enviados` guarda id → assinatura do que já foi avisado; `desde` (AAAA-MM-DD) corta o que é anterior à inscrição.
 * Devolve null quando não há nada novo, e sempre a lista do que entra em `enviados` a partir de agora.
 */
export function montarPush(
  atividades: Pick<Atividade, "id" | "nome" | "eventos">[], tipos: readonly TipoEvento[], enviados: Record<string, string>, desde: string,
): { mensagem: { titulo: string; corpo: string; url: string; tag: string } | null; enviados: Record<string, string> } {
  const novos: { nome: string; eventos: Evento[] }[] = [];
  const proximos: Record<string, string> = {};
  for (const a of atividades) {
    // só a última semana: o que é mais antigo já foi avisado ou não interessa mais
    const recentes = a.eventos.filter((e) => e.data >= desde);
    for (const e of recentes) proximos[`${a.id}|${e.id}`] = marca(e);
    const n = recentes.filter((e) => tipos.includes(e.tipo) && enviados[`${a.id}|${e.id}`] !== marca(e));
    if (n.length) novos.push({ nome: a.nome, eventos: n });
  }
  if (!novos.length) return { mensagem: null, enviados: proximos };
  const linha = (x: { nome: string; eventos: Evento[] }) => `${x.nome}: ${contar(x.eventos)}`;
  const total = novos.reduce((s, x) => s + x.eventos.length, 0);
  const titulo = novos.length === 1
    ? (novos[0].eventos.length === 1 ? `${novos[0].nome}: ${novos[0].eventos[0].titulo}` : `Novidades de ${novos[0].nome}`)
    : `Novidades de ${novos.length} parlamentares que você segue`;
  const corpo = novos.length === 1 && novos[0].eventos.length === 1
    ? novos[0].eventos[0].texto ?? ""
    : novos.slice(0, 4).map(linha).join("\n") + (novos.length > 4 ? `\ne mais ${novos.length - 4}` : "");
  return { mensagem: { titulo: corta(titulo, 120), corpo: corta(corpo, 400), url: "/?seguindo", tag: `seguindo-${total}` }, enviados: proximos };
}

/** "3 votos, 1 dia com ausência, gastos" */
export function contar(eventos: Evento[]): string {
  const n = (t: TipoEvento) => eventos.filter((e) => e.tipo === t).length;
  const partes: string[] = [];
  if (n("voto")) partes.push(`${n("voto")} ${n("voto") === 1 ? "voto" : "votos"}`);
  if (n("ausencia")) partes.push(`${n("ausencia")} ${n("ausencia") === 1 ? "dia com ausência" : "dias com ausência"}`);
  const g = eventos.find((e) => e.tipo === "gasto");
  if (g) partes.push(g.titulo.replace(/^Cota parlamentar de /, "cota de "));
  return partes.join(", ");
}

const corta = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + "…" : s);
