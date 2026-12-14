/**
 * Envio diário dos avisos de quem segue parlamentares (web push). Roda na rodada do GitHub Actions, depois da
 * publicação do site: lê as inscrições do D1, monta no máximo um aviso por inscrição com o que é novo desde o último
 * envio e devolve o SQL que atualiza o banco (o que já foi avisado, inscrições expiradas apagadas).
 * A parte de rede (web-push, wrangler) fica em scripts/enviar-notificacoes.ts; aqui é só a regra, testável.
 */
import { montarPush, TIPOS, type Atividade, type TipoEvento } from "../src/seguir.ts";

export interface LinhaInscricao {
  endpoint: string; p256dh: string; auth: string; seguindo: string; tipos: string; enviados: string; criado_em: string;
}

export interface Mensagem { titulo: string; corpo: string; url: string; tag: string }

/** Manda uma mensagem e devolve o status HTTP do serviço de push (201 entregue, 404/410 inscrição morta). */
export type Enviar = (i: { endpoint: string; keys: { p256dh: string; auth: string } }, m: Mensagem) => Promise<number>;

/** Quantos dias para trás um evento ainda vira aviso (a coleta refaz a última semana). */
export const DIAS_AVISO = 7;

const texto = (s: string) => `'${s.replace(/'/g, "''")}'`;
const json = <T>(s: string, padrao: T): T => { try { return JSON.parse(s) as T; } catch { return padrao; } };

export async function enviarTodas(linhas: LinhaInscricao[], atividade: (id: string) => Atividade | null, enviar: Enviar, agora: Date) {
  const hoje = agora.toISOString().slice(0, 10);
  const semana = new Date(agora.getTime() - DIAS_AVISO * 864e5).toISOString().slice(0, 10);
  const sql: string[] = [];
  const r = { avisos: 0, semNovidade: 0, expiradas: 0, falhas: 0 };
  for (const l of linhas) {
    const seguindo = json<string[]>(l.seguindo, []);
    const tipos = json<TipoEvento[]>(l.tipos, [...TIPOS]);
    const enviados = json<Record<string, string>>(l.enviados, {});
    // o que aconteceu antes de a pessoa ligar os avisos não vira aviso
    const desde = l.criado_em.slice(0, 10) > semana ? l.criado_em.slice(0, 10) : semana;
    const atividades = seguindo.map(atividade).filter((a): a is Atividade => a !== null);
    const { mensagem, enviados: proximos } = montarPush(atividades, tipos, enviados, desde);
    const onde = `WHERE endpoint = ${texto(l.endpoint)}`;
    if (!mensagem) {
      r.semNovidade++;
      if (JSON.stringify(proximos) !== JSON.stringify(enviados)) sql.push(`UPDATE inscricoes_push SET enviados = ${texto(JSON.stringify(proximos))} ${onde};`);
      continue;
    }
    let status: number;
    try { status = await enviar({ endpoint: l.endpoint, keys: { p256dh: l.p256dh, auth: l.auth } }, mensagem); }
    catch { status = 0; }
    if (status === 404 || status === 410) { r.expiradas++; sql.push(`DELETE FROM inscricoes_push ${onde};`); }
    else if (status >= 200 && status < 300) {
      r.avisos++;
      sql.push(`UPDATE inscricoes_push SET enviados = ${texto(JSON.stringify(proximos))}, ultimo_envio = ${texto(hoje)} ${onde};`);
    } else r.falhas++; // fica como está: amanhã tenta de novo com o mesmo conteúdo
  }
  return { sql, ...r };
}
