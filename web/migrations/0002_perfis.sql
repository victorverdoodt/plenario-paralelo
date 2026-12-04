-- Plenário Paralelo: perfil de quem vota (ADR-9). Só faixas, nunca as respostas do teste.
-- Opinião política é dado pessoal sensível (LGPD, art. 5º, II e art. 11): só entra com consentimento
-- específico (consentimento_em) e a pessoa pode apagar tudo a qualquer momento (POST /api/apagar).
-- Ligado só ao id aleatório do usuário; nunca ao e-mail. Nada daqui sai sem agregação (mínimo de 10 por célula).

CREATE TABLE IF NOT EXISTS perfis (
  usuario_id TEXT PRIMARY KEY REFERENCES usuarios(id),
  uf TEXT NOT NULL,
  faixa_etaria TEXT NOT NULL,      -- 16_29 | 30_44 | 45_59 | 60_mais
  escolaridade TEXT NOT NULL,      -- ate_fundamental | medio | superior
  renda TEXT NOT NULL,             -- renda domiciliar por pessoa, em salários mínimos: ate_meio | meio_a_1 | 1_a_2 | 2_a_5 | mais_5 | nao_sei
  eixos TEXT NOT NULL,             -- JSON {eixo: faixa}, 3 faixas por eixo (ex. {"economica":"centro"})
  versao_teste INTEGER NOT NULL,
  consentimento_em TEXT NOT NULL,
  atualizado_em TEXT NOT NULL
);
