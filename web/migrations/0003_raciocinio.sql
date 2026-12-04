-- Plenário Paralelo: faixa do teste de matrizes (raciocínio) no perfil (ADR-9, ADR-5).
-- Só a faixa (inicial | intermediaria | avancada), nunca as respostas nem o número de acertos.
-- Perfis antigos ficam com NULL e precisam fazer o teste antes de votar de novo.
ALTER TABLE perfis ADD COLUMN raciocinio TEXT;
ALTER TABLE perfis ADD COLUMN versao_matrizes INTEGER;
