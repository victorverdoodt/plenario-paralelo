"""
Gera web/src/dados/hexes.json: o Brasil em hexágonos com dados reais em cada um.

Fontes (todas abertas):
- Estados, rios, lagos e rodovias: Natural Earth 1:10m (domínio público).
- Relevo: Copernicus DEM GLO-90 (ESA, licença aberta com atribuição), lido direto do S3 público.
- Cobertura do solo: ESA WorldCover 2021 10 m (CC BY 4.0), lido direto do S3 público.

Uso:
    pip install -r scripts/geo/requirements.txt
    python scripts/geo/gerar_hexes.py --cache /tmp/geo

Leva alguns minutos: lê só pontos de amostra dos rasters (pelas visões reduzidas dos COGs), sem baixar os arquivos.
O MapBiomas seria a fonte ideal de cobertura do solo no Brasil; a troca está anotada em docs/pesquisa/geografia.md.
"""
from __future__ import annotations

import argparse
import io
import json
import math
import os
import sys
import urllib.request
import zipfile
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import rasterio
import shapefile
from shapely.geometry import LineString, Point, shape
from shapely.ops import unary_union
from shapely.prepared import prep

RAIO_HEX = 0.3  # graus; o mesmo do site
UFS = ["AC", "AL", "AM", "AP", "BA", "CE", "DF", "ES", "GO", "MA", "MG", "MS", "MT", "PA",
       "PB", "PE", "PI", "PR", "RJ", "RN", "RO", "RR", "RS", "SC", "SE", "SP", "TO"]

NE = "https://naturalearth.s3.amazonaws.com"
DEM = "https://copernicus-dem-90m.s3.amazonaws.com/Copernicus_DSM_COG_30_{ns}{lat:02d}_00_{ew}{lon:03d}_00_DEM/Copernicus_DSM_COG_30_{ns}{lat:02d}_00_{ew}{lon:03d}_00_DEM.tif"
WORLDCOVER = "https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/map/ESA_WorldCover_10m_2021_v200_{ns}{lat:02d}{ew}{lon:03d}_Map.tif"

# Classes do WorldCover agrupadas no que o diorama desenha.
GRUPOS = {10: "floresta", 95: "floresta", 20: "arbusto", 30: "campo", 40: "agro", 50: "urbano",
          60: "solo", 80: "agua", 90: "alagado", 100: "campo", 70: "solo"}
ORDEM = ["floresta", "arbusto", "campo", "agro", "urbano", "solo", "agua", "alagado"]

os.environ.setdefault("GDAL_DISABLE_READDIR_ON_OPEN", "EMPTY_DIR")
os.environ.setdefault("CPL_VSIL_CURL_ALLOWED_EXTENSIONS", ".tif")
os.environ.setdefault("GDAL_HTTP_MAX_RETRY", "3")
os.environ.setdefault("VSI_CACHE", "TRUE")


def baixar_ne(cache: Path, caminho: str) -> shapefile.Reader:
    nome = caminho.split("/")[-1]
    destino = cache / nome
    if not destino.exists():
        destino.mkdir(parents=True)
        with urllib.request.urlopen(f"{NE}/{caminho}.zip", timeout=300) as r:
            zipfile.ZipFile(io.BytesIO(r.read())).extractall(destino)
    return shapefile.Reader(str(destino / f"{nome}.shp"), encoding="utf-8")


def grade_hex(estados: dict[str, object]):
    larg = math.sqrt(3) * RAIO_HEX
    passo = 1.5 * RAIO_HEX
    brasil = prep(unary_union(list(estados.values())))
    prep_uf = {uf: prep(g) for uf, g in estados.items()}
    hexes = []
    linha = 0
    lat = 5.5
    while lat > -34:
        lon = -74 + (larg / 2 if linha % 2 else 0)
        while lon < -34:
            p = Point(lon, lat)
            if brasil.contains(p):
                uf = next((u for u, g in prep_uf.items() if g.contains(p)), None)
                if uf is None:  # ponto na fronteira entre dois estados
                    uf = min(estados, key=lambda u: estados[u].distance(p))
                hexes.append({"lat": round(lat, 4), "lon": round(lon, 4), "uf": uf})
            lon += larg
        lat -= passo
        linha += 1
    return hexes


def amostras(h, n_anel: int, raio: float):
    pts = [(h["lat"], h["lon"])]
    for anel in range(1, n_anel + 1):
        r = raio * anel / n_anel
        k = 6 * anel
        for i in range(k):
            a = 2 * math.pi * i / k
            pts.append((h["lat"] + r * math.sin(a), h["lon"] + r * math.cos(a)))
    return pts


def ler_raster(url: str, pontos: list[tuple[float, float]], nivel: int | None):
    try:
        with rasterio.open("/vsicurl/" + url, overview_level=nivel) as src:
            return [v[0] for v in src.sample([(lon, lat) for lat, lon in pontos])], src.nodata
    except rasterio.errors.RasterioIOError:
        return None, None  # tile no mar: não existe


def tile_dem(lat, lon):
    la, lo = math.floor(lat), math.floor(lon)
    return DEM.format(ns="N" if la >= 0 else "S", lat=abs(la), ew="E" if lo >= 0 else "W", lon=abs(lo))


def tile_wc(lat, lon):
    la, lo = math.floor(lat / 3) * 3, math.floor(lon / 3) * 3
    return WORLDCOVER.format(ns="N" if la >= 0 else "S", lat=abs(la), ew="E" if lo >= 0 else "W", lon=abs(lo))


def amostrar(hexes, tile_de, n_anel, raio, nivel, nome):
    por_tile = defaultdict(list)
    for i, h in enumerate(hexes):
        for p in amostras(h, n_anel, raio):
            por_tile[tile_de(*p)].append((i, p))
    resultado = defaultdict(list)
    feitos = 0

    def trabalho(item):
        url, lista = item
        valores, nodata = ler_raster(url, [p for _, p in lista], nivel)
        return lista, valores, nodata

    with ThreadPoolExecutor(max_workers=24) as ex:
        for lista, valores, nodata in ex.map(trabalho, por_tile.items()):
            feitos += 1
            if feitos % 50 == 0:
                print(f"  {nome}: {feitos}/{len(por_tile)} tiles", file=sys.stderr)
            if valores is None:
                continue
            for (i, _), v in zip(lista, valores):
                if nodata is None or v != nodata:
                    resultado[i].append(float(v))
    return resultado


def linhas(reader, filtro, bbox, tolerancia):
    out = []
    for sr in reader.shapeRecords():
        if not filtro(sr.record):
            continue
        geo = shape(sr.shape.__geo_interface__)
        if not geo.intersects(bbox):
            continue
        geo = geo.intersection(bbox).simplify(tolerancia)
        partes = getattr(geo, "geoms", [geo])
        for g in partes:
            if isinstance(g, LineString) and len(g.coords) >= 2:
                out.append([[round(y, 3), round(x, 3)] for x, y in g.coords])
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", default="/tmp/geo")
    ap.add_argument("--saida", default=str(Path(__file__).resolve().parents[2] / "web/src/dados/hexes.json"))
    a = ap.parse_args()
    cache = Path(a.cache)
    cache.mkdir(parents=True, exist_ok=True)

    print("estados (Natural Earth)", file=sys.stderr)
    adm = baixar_ne(cache, "10m_cultural/ne_10m_admin_1_states_provinces")
    estados = {r.record["postal"]: shape(r.shape.__geo_interface__) for r in adm.shapeRecords() if r.record["iso_a2"] == "BR"}
    assert sorted(estados) == UFS, sorted(estados)
    hexes = grade_hex(estados)
    print(f"{len(hexes)} hexágonos", file=sys.stderr)

    print("relevo (Copernicus DEM 90 m)", file=sys.stderr)
    alt = amostrar(hexes, tile_dem, 1, RAIO_HEX * 0.6, None, "relevo")  # o DEM de 90 m não tem visões reduzidas fundas
    print("cobertura do solo (ESA WorldCover)", file=sys.stderr)
    cob = amostrar(hexes, tile_wc, 3, RAIO_HEX * 0.85, 3, "cobertura")

    saida_hex = []
    for i, h in enumerate(hexes):
        altitudes = alt.get(i, [])
        classes = defaultdict(int)
        for v in cob.get(i, []):
            g = GRUPOS.get(int(v))
            if g:
                classes[g] += 1
        total = sum(classes.values()) or 1
        fr = [round(100 * classes[g] / total) for g in ORDEM]
        saida_hex.append([h["lat"], h["lon"], UFS.index(h["uf"]),
                          round(sum(altitudes) / len(altitudes)) if altitudes else 0, *fr])

    print("rios, lagos e rodovias (Natural Earth)", file=sys.stderr)
    bbox = unary_union(list(estados.values())).buffer(0.2)
    rios = linhas(baixar_ne(cache, "10m_physical/ne_10m_rivers_lake_centerlines"),
                  lambda r: r["featurecla"].startswith("River") and r["scalerank"] <= 7, bbox, 0.05)
    estradas = linhas(baixar_ne(cache, "10m_cultural/ne_10m_roads"),
                      # na América do Sul o Natural Earth deixa sov_a3 vazio: o recorte pelo contorno do Brasil faz o filtro
                      lambda r: r["continent"] == "South America" and r["type"] in ("Major Highway", "Road"), bbox, 0.08)

    doc = {
        "fontes": {
            "estados, rios e rodovias": "Natural Earth 1:10m (domínio público)",
            "relevo": "Copernicus DEM GLO-90 © DLR e Airbus, fornecido pela ESA",
            "cobertura": "ESA WorldCover 2021 v200 (CC BY 4.0)",
        },
        "raio": RAIO_HEX,
        "ufs": UFS,
        "colunas": ["lat", "lon", "uf", "altitude_m", *[f"{g}_pct" for g in ORDEM]],
        "hexes": saida_hex,
        "rios": rios,
        "estradas": estradas,
    }
    Path(a.saida).write_text(json.dumps(doc, separators=(",", ":"), ensure_ascii=False))
    print(f"gravado {a.saida}: {len(saida_hex)} hexágonos, {len(rios)} rios, {len(estradas)} rodovias", file=sys.stderr)


if __name__ == "__main__":
    main()
