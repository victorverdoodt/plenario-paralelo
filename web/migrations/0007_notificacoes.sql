-- Plenário Paralelo: avisos no aparelho (web push) de quem segue deputados e senadores.
-- Não tem usuario_id: a inscrição não se liga a conta, e-mail nem voto. Seguir parlamentares indica opinião política
-- (LGPD, art. 5º, II), então a lista de quem a pessoa segue só sai do navegador se ela ligar os avisos, e some quando
-- desliga (POST /api/notificacoes/cancelar) ou quando o serviço de push diz que a inscrição expirou (404/410).
CREATE TABLE IF NOT EXISTS inscricoes_push (
  endpoint TEXT PRIMARY KEY,          -- URL do serviço de push do navegador (FCM, Mozilla, Apple, Windows)
  p256dh TEXT NOT NULL,               -- chave pública da inscrição (criptografia da mensagem, RFC 8291)
  auth TEXT NOT NULL,
  seguindo TEXT NOT NULL,             -- JSON ["camara:204554", "senado:5672"]
  tipos TEXT NOT NULL,                -- JSON ["voto", "ausencia", "gasto"]
  enviados TEXT NOT NULL DEFAULT '{}',-- JSON {"camara:1|voto:camara:2-3": assinatura} do que já foi avisado na última semana
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  ultimo_envio TEXT
);
