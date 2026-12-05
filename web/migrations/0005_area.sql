-- Plenário Paralelo: área de atuação ou formação no perfil, para a Tecnocracia por área (config/tecnocracia.yaml).
-- Só a categoria de uma lista fechada (src/sim/areas.ts), nunca empresa, cargo ou texto livre. Autodeclarada.
-- Não é dado sensível na LGPD, mas sai só agregada (mínimo de 10 por célula) e é o primeiro atributo cortado.
ALTER TABLE perfis ADD COLUMN area TEXT;
