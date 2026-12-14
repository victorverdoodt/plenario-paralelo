-- Plenário Paralelo: quem segue deputados e senadores (votos, ausências e gastos da cota) e os avisos no aparelho.

-- Com login, quem a pessoa segue fica na conta, para valer em qualquer aparelho em que ela entrar. Seguir um
-- parlamentar pode indicar opinião política (LGPD, art. 5º, II): fica ligado só ao id aleatório da conta, nunca ao
-- e-mail, sai inteiro em GET /api/meus-dados, e some ao apagar a conta. Nada daqui vai para o repositório nem para
-- a simulação. Sem login, a lista fica só no navegador (localStorage).
CREATE TABLE IF NOT EXISTS seguindo_conta (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios(id),
  seguindo TEXT NOT NULL,             -- JSON ["camara:204554", "senado:5672"]
  tipos TEXT NOT NULL,                -- JSON ["voto", "ausencia", "gasto"]: o que mostrar e avisar
  vistos TEXT NOT NULL DEFAULT '{}',  -- JSON {"voto:camara:1-2@camara:204554": assinatura}: o que já foi lido
  atualizado_em TEXT NOT NULL
);

-- Avisos no aparelho (web push): uma linha por navegador que ligou os avisos. Com login, a inscrição aponta para a
-- conta (usuario_id) e o envio usa a lista da conta, então seguir num aparelho já vale para os avisos de todos.
-- Sem login, guarda a própria lista. Some quando a pessoa desliga (POST /api/notificacoes/cancelar), quando apaga a
-- conta ou quando o serviço de push diz que a inscrição expirou (404/410).
CREATE TABLE IF NOT EXISTS inscricoes_push (
  endpoint TEXT PRIMARY KEY,          -- URL do serviço de push do navegador (FCM, Mozilla, Apple, Windows)
  p256dh TEXT NOT NULL,               -- chave pública da inscrição (criptografia da mensagem, RFC 8291)
  auth TEXT NOT NULL,
  usuario_id TEXT REFERENCES usuarios(id), -- nulo sem login
  seguindo TEXT NOT NULL,             -- JSON, usado só sem conta
  tipos TEXT NOT NULL,
  enviados TEXT NOT NULL DEFAULT '{}',-- JSON {"camara:1|voto:camara:2-3": assinatura} do que já foi avisado na última semana
  criado_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL,
  ultimo_envio TEXT
);
CREATE INDEX IF NOT EXISTS inscricoes_push_usuario ON inscricoes_push(usuario_id);
