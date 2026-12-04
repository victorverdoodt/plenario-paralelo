// Calibração da tendência do desmatamento pelo PRODES (INPE), a taxa oficial anual de corte raso.
// O ritmo de cada hexágono vem do satélite (Hansen, média 2020-2024), mas desde então o desmatamento caiu muito na
// Amazônia e no Cerrado. Para a projeção começar do ritmo de hoje, o ritmo de cada hex é multiplicado pela razão entre
// a taxa PRODES mais recente e a média PRODES de 2020 a 2024 do seu bioma.
// Fonte: INPE, apresentação do PRODES 2026 (estimativa), gov.br/mma; séries anuais em km².
import type { Bioma } from "./geografia";

export const PRODES = {
  fonte: "INPE/PRODES: taxas anuais 2020–2024 e estimativa 2026 (apresentação coletiva PRODES 2026)",
  amazonia: { anos: { 2020: 10851, 2021: 13038, 2022: 11594, 2023: 9064, 2024: 6518, 2025: 5731, 2026: 3335 } as Record<number, number> },
  cerrado: { anos: { 2020: 7340, 2021: 8531, 2022: 10689, 2023: 11011, 2024: 8174, 2026: 5517 } as Record<number, number> },
};

function razao(anos: Record<number, number>): number {
  const base = [2020, 2021, 2022, 2023, 2024].map((a) => anos[a]);
  const recente = anos[Math.max(...Object.keys(anos).map(Number))];
  return recente / (base.reduce((x, y) => x + y, 0) / base.length);
}

/** Quanto do ritmo 2020-2024 continua hoje, por bioma. Sem série PRODES recente, o ritmo fica como está (1). */
export const TENDENCIA_ATUAL: Record<Bioma, number> = {
  amazonia: razao(PRODES.amazonia.anos),
  cerrado: razao(PRODES.cerrado.anos),
  pantanal: 1, caatinga: 1, mata_atlantica: 1, pampa: 1,
};
