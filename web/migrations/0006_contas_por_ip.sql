-- Plenário Paralelo: limite de contas novas por IP (ADR-8). O IP nunca é guardado: só um HMAC com o dia como sal,
-- então o mesmo IP em dias diferentes não se liga. Linhas com mais de 24 horas são apagadas a cada conta nova.
-- Não tem usuario_id: nada aqui se liga a uma conta nem a um voto.
CREATE TABLE IF NOT EXISTS contas_por_ip (
  ip_hash TEXT NOT NULL,
  criado_em TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS contas_por_ip_hash ON contas_por_ip(ip_hash, criado_em);
