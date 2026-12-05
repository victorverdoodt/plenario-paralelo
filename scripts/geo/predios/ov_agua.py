# Marca a água (mar, rios, lagos e represas) na grade de relevo de cada lugar (predios/t/<id>.bin, de relevo.py).
# Fonte: Overture Maps, tema base, tipo water (polígonos; inclui © colaboradores do OpenStreetMap, ODbL).
# Convenção gravada: valor >= 0 é terra (altitude em metros); valor < 0 é água, com a superfície em (-valor - 1) metros.
# O mar sai do próprio relevo (altitude <= 0); rios e lagos, dos polígonos do Overture, na altitude do relevo ali.
# Rodar depois de relevo.py: python ov_agua.py ../../../web/public/predios <pasta com os .bin crus de relevo.py> <saída>
import glob, json, os, sys, concurrent.futures as cf, numpy as np
import pyarrow.parquet as pq, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ov_scan_lib import Remoto, B, S
import re

pasta, crus, saida = sys.argv[1], sys.argv[2], sys.argv[3]
os.makedirs(saida, exist_ok=True)
RELEASE = "release/2026-11-18.0/theme=base/type=water/"

LUGARES = []
for a in glob.glob(f"{pasta}/*.json") + glob.glob(f"{pasta}/m/*.json"):
    if a.endswith("indice.json"): continue
    id_ = os.path.basename(a)[:-5]
    if not os.path.exists(f"{crus}/{id_}.bin"): continue
    la, lo = json.load(open(a))["centro"]
    r = np.fromfile(f"{crus}/{id_}.bin", dtype="<i2", count=1)[0] / 1e4
    LUGARES.append((id_, la, lo, r))

def chaves():
    keys, tok = [], None
    while True:
        p = {"list-type": "2", "prefix": RELEASE}
        if tok: p["continuation-token"] = tok
        s = S.get(B, params=p, timeout=60).text
        keys += re.findall(r"<Key>(.*?)</Key>.*?<Size>(\d+)</Size>", s)
        m = re.search(r"<NextContinuationToken>(.*?)</NextContinuationToken>", s)
        if not m: return keys
        tok = m.group(1)

def varre(k):
    key, tam = k
    md = pq.ParquetFile(Remoto(B + key, int(tam))).metadata
    nomes = [md.schema.column(i).path for i in range(md.num_columns)]
    ix, iy, ax, ay = (nomes.index(n) for n in ("bbox.xmin", "bbox.ymin", "bbox.xmax", "bbox.ymax"))
    hits = []
    for g in range(md.num_row_groups):
        rg = md.row_group(g)
        sx, sy, tx, ty = (rg.column(i).statistics for i in (ix, iy, ax, ay))
        if not sx or not sx.has_min_max: continue
        if any(sx.min <= lo + r and tx.max >= lo - r and sy.min <= la + r and ty.max >= la - r for _, la, lo, r in LUGARES):
            hits.append(g)
    return key, tam, hits

def extrai(item):
    key, tam, grupos = item
    t = pq.ParquetFile(Remoto(B + key, int(tam))).read_row_groups(grupos, columns=["bbox", "geometry"])
    bb = t.column("bbox").combine_chunks()
    f = lambda n: bb.field(n).to_numpy(zero_copy_only=False)
    x0, x1, y0, y1 = f("xmin"), f("xmax"), f("ymin"), f("ymax")
    geo = t.column("geometry")
    res = {}
    for id_, la, lo, r in LUGARES:
        m = np.flatnonzero((x0 <= lo + r) & (x1 >= lo - r) & (y0 <= la + r) & (y1 >= la - r))
        if not len(m): continue
        gs = shapely.from_wkb(np.array(geo.take(m).to_pylist(), dtype=object))
        tipo = shapely.get_type_id(gs)
        pol = gs[(tipo == 3) | (tipo == 6)]  # só polígonos: córregos desenhados como linha são finos demais para a grade
        if len(pol): res[id_] = list(pol)
    return res

if __name__ == "__main__":
    ks = chaves()
    with cf.ThreadPoolExecutor(16) as ex: itens = [i for i in ex.map(varre, ks) if i[2]]
    print(len(itens), "arquivos com água perto", file=sys.stderr, flush=True)
    pols = {}
    with cf.ThreadPoolExecutor(8) as ex:
        for res in ex.map(extrai, itens):
            for id_, p in res.items(): pols.setdefault(id_, []).extend(p)
    for id_, la, lo, r in LUGARES:
        v = np.fromfile(f"{crus}/{id_}.bin", dtype="<i2")
        n = int(v[1]); m = v[2:].astype(np.int32).reshape(n, n)
        lats = np.linspace(la + r, la - r, n); lons = np.linspace(lo - r, lo + r, n)
        LO, LA = np.meshgrid(lons, lats)
        agua = m <= 0
        if id_ in pols:
            u = shapely.union_all(shapely.make_valid(np.array(pols[id_], dtype=object)))
            shapely.prepare(u)
            agua |= shapely.contains_xy(u, LO, LA)
        out = np.where(agua, -np.maximum(m, 0) - 1, np.maximum(m, 0))
        np.concatenate([v[:2], out.reshape(-1).astype("<i2")]).tofile(f"{saida}/{id_}.bin")
        print(id_, int(agua.sum()), file=sys.stderr, flush=True)
    leia = json.load(open(f"{crus}/LEIAME.json")) if os.path.exists(f"{crus}/LEIAME.json") else {}
    leia["agua"] = "Overture Maps, tema base, tipo water (polígonos; inclui © colaboradores do OpenStreetMap, ODbL). Mar: altitude <= 0 no relevo."
    leia["formato"] = ("Int16 LE: meio-lado em 1e-4 grau, N, depois N x N valores, do norte para o sul e do oeste para o leste. "
                       ">= 0: terra, altitude em metros. < 0: água, com a superfície em (-valor - 1) metros.")
    json.dump(leia, open(f"{saida}/LEIAME.json", "w"), ensure_ascii=False, indent=1)
