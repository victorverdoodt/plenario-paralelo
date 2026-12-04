"""
Gera web/src/dados/desmatamento.json: quanto de cada hexágono perdeu cobertura de árvores, ano a ano (2001 em diante).

Fonte: Hansen/UMD/Google/USGS/NASA, Global Forest Change v1.12 (CC BY 4.0), camada "lossyear" a ~30 m, lida direto
do armazenamento público. É perda de cobertura arbórea (inclui desmatamento, fogo e corte de plantações), não só o
desmatamento do PRODES; o site diz isso. Lê uma linha a cada PASSO_LINHAS do raster e uma coluna a cada PASSO_COLUNAS,
o que dá uma amostra de ~1 ponto a cada 1 km por 120 m, suficiente para a fração em hexágonos de ~60 km.

Uso:
    python scripts/geo/gerar_desmatamento.py
"""
from __future__ import annotations

import json
import math
import sys
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import numpy as np
import rasterio
from rasterio.windows import Window

RAIZ = Path(__file__).resolve().parents[2]
URL = "https://storage.googleapis.com/earthenginepartners-hansen/GFC-2024-v1.12/Hansen_GFC-2024-v1.12_lossyear_{lat}_{lon}.tif"
ANOS = list(range(2001, 2025))
PASSO_LINHAS = 40     # 40 × 0,00025° = 0,01°
PASSO_COLUNAS = 4

hexdoc = json.loads((RAIZ / "web/src/dados/hexes.json").read_text())
RAIO = hexdoc["raio"]
PASSO = 1.5 * RAIO
LARG = math.sqrt(3) * RAIO
indice = {}
for i, h in enumerate(hexdoc["hexes"]):
    k = round((5.5 - h[0]) / PASSO)
    off = LARG / 2 if k % 2 else 0
    j = round((h[1] + 74 - off) / LARG)
    indice[(k, j)] = i
N = len(hexdoc["hexes"])
total = np.zeros(N, dtype=np.int64)
perda = np.zeros((N, len(ANOS)), dtype=np.int64)


def hex_de(lat: float, lons: np.ndarray) -> np.ndarray:
    """Índice do hex mais próximo de cada (lat, lon), ou -1."""
    k0 = math.floor((5.5 - lat) / PASSO)
    melhor = np.full(lons.shape, -1, dtype=np.int64)
    dist = np.full(lons.shape, np.inf)
    for k in (k0, k0 + 1):
        clat = 5.5 - k * PASSO
        off = LARG / 2 if k % 2 else 0
        j = np.rint((lons + 74 - off) / LARG).astype(np.int64)
        clon = -74 + off + j * LARG
        d = (clat - lat) ** 2 + (clon - lons) ** 2
        idx = np.array([indice.get((k, int(x)), -1) for x in j]) if len(j) < 64 else None
        if idx is None:
            # vetorizado: monta o índice por coluna única de j
            uj = np.unique(j)
            mapa = {int(x): indice.get((k, int(x)), -1) for x in uj}
            idx = np.vectorize(mapa.get)(j)
        melhorar = (d < dist) & (idx >= 0)
        melhor[melhorar] = idx[melhorar]
        dist[melhorar] = d[melhorar]
    return melhor


def tiles():
    for lat in range(10, -40, -10):
        for lon in range(-80, -30, 10):
            # o tile cobre [lat-10, lat] × [lon, lon+10]
            if lat - 10 > 5.5 or lat < -34 or lon > -34 or lon + 10 < -74:
                continue
            yield (f"{abs(lat):02d}{'N' if lat >= 0 else 'S'}", f"{abs(lon):03d}{'W' if lon < 0 else 'E'}", lat, lon)


def linha(args):
    src_url, lat0, lon0, r = args
    try:
        with rasterio.open("/vsicurl/" + src_url) as s:
            a = s.read(1, window=Window(0, r, s.width, 1))[0, ::PASSO_COLUNAS]
            res = s.res[0]
    except rasterio.errors.RasterioIOError:
        return None
    lat = lat0 - (r + 0.5) * res
    lons = lon0 + (np.arange(a.size) * PASSO_COLUNAS + 0.5) * res
    return lat, lons, a


def main():
    trabalhos = []
    for tla, tlo, lat, lon in tiles():
        url = URL.format(lat=tla, lon=tlo)
        try:
            with rasterio.open("/vsicurl/" + url) as s:
                altura = s.height
        except rasterio.errors.RasterioIOError:
            continue
        for r in range(PASSO_LINHAS // 2, altura, PASSO_LINHAS):
            la = lat - r * 0.00025
            if -34 < la < 5.5:
                trabalhos.append((url, lat, lon, r))
    print(f"{len(trabalhos)} linhas para ler", file=sys.stderr)
    feitos = 0
    with ThreadPoolExecutor(max_workers=32) as ex:
        for res in ex.map(linha, trabalhos):
            feitos += 1
            if feitos % 2000 == 0:
                print(f"  {feitos}/{len(trabalhos)}", file=sys.stderr)
            if res is None:
                continue
            lat, lons, a = res
            dentro = (lons > -74.5) & (lons < -34)
            if not dentro.any():
                continue
            h = hex_de(lat, lons[dentro])
            v = a[dentro]
            ok = h >= 0
            np.add.at(total, h[ok], 1)
            perdidos = ok & (v > 0) & (v <= len(ANOS))
            np.add.at(perda, (h[perdidos], v[perdidos].astype(np.int64) - 1), 1)

    # saída: por hex, a perda de cada ano em décimos de milésimo da área (0,01%); hex sem perda fica [].
    por_hex = []
    for i in range(N):
        if total[i] == 0 or perda[i].sum() == 0:
            por_hex.append([])
        else:
            por_hex.append([int(round(10000 * x / total[i])) for x in perda[i]])
    doc = {
        "fonte": "Hansen/UMD/Google/USGS/NASA, Global Forest Change 2000-2024 v1.12 (CC BY 4.0)",
        "o_que_e": "perda de cobertura arbórea por ano, em centésimos de ponto percentual da área do hexágono",
        "anos": ANOS,
        "hexes": por_hex,
    }
    saida = RAIZ / "web/src/dados/desmatamento.json"
    saida.write_text(json.dumps(doc, separators=(",", ":")))
    com = sum(1 for p in por_hex if p)
    print(f"gravado {saida}: {com} de {N} hexágonos com perda", file=sys.stderr)


if __name__ == "__main__":
    main()
