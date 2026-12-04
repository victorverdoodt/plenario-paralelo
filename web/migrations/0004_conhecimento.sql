-- Plenário Paralelo: faixa do teste de conhecimento político no perfil (ADR-9, ADR-5).
-- Só a faixa (inicial | intermediaria | avancada), nunca as respostas nem os acertos.
ALTER TABLE perfis ADD COLUMN conhecimento TEXT;
ALTER TABLE perfis ADD COLUMN versao_conhecimento INTEGER;
