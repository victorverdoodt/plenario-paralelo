-- Plenário Paralelo: participação (ADR-4). Nenhum e-mail, nome ou id do Google é guardado em claro:
-- a identidade é um HMAC do e-mail verificado com um segredo que só o servidor conhece.

CREATE TABLE IF NOT EXISTS usuarios (
  id TEXT PRIMARY KEY,                 -- aleatório
  identidade TEXT UNIQUE NOT NULL,     -- HMAC-SHA256(segredo, "email:" + e-mail minúsculo)
  metodo TEXT NOT NULL,                -- google | email (o primeiro usado)
  criado_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessoes (
  token_hash TEXT PRIMARY KEY,         -- SHA-256 do cookie; o cookie em si nunca é guardado
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  expira_em TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS links_email (
  token_hash TEXT PRIMARY KEY,
  identidade TEXT NOT NULL,
  expira_em TEXT NOT NULL,
  usado INTEGER NOT NULL DEFAULT 0,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS links_email_identidade ON links_email(identidade, criado_em);

-- Um voto por pessoa e proposição; pode trocar até a Câmara votar.
CREATE TABLE IF NOT EXISTS votos (
  usuario_id TEXT NOT NULL REFERENCES usuarios(id),
  proposicao TEXT NOT NULL,
  voto TEXT NOT NULL CHECK (voto IN ('sim', 'nao', 'abstencao')),
  atualizado_em TEXT NOT NULL,
  PRIMARY KEY (usuario_id, proposicao)
);
CREATE INDEX IF NOT EXISTS votos_proposicao ON votos(proposicao);
