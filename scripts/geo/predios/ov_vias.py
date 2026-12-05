# Ruas reais do centro de cada capital e cidade grande (Overture Maps, tema transportation, segmentos "road").
# Sai um arquivo binário por lugar em predios/v/<id>.bin, que o site só baixa quando a câmera chega perto.
# Formato: Int16 little-endian, uma via depois da outra: [classe, n, dx1, dy1, ..., dxn, dyn], com dx/dy em
# 1e-5 grau a partir do centro do lugar (o mesmo de predios/<UF>.json ou predios/m/<código>.json).
# Rodar: python ov_vias.py capitais.json cidades100k.json ../../../web/public/predios/v
import json, re, sys, os, concurrent.futures as cf, numpy as np
import pyarrow.parquet as pq, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ov_scan_lib import Remoto, B, S

caps = json.load(open(sys.argv[1])); cids = json.load(open(sys.argv[2])); saida = sys.argv[3]
os.makedirs(saida, exist_ok=True)
RELEASE = "release/2026-11-18.0/theme=transportation/type=segment/"
# raio em graus: capitais ~4,4 km, outras cidades ~3,3 km (cobre o nível rua e parte do bairro)
LUGARES = [(c[0], c[2], c[3], 0.04) for c in caps] + [(c[5], c[2], c[3], 0.03) for c in cids]
# classes que entram, na ordem do código gravado (0 = via expressa ... 6 = rua local); trilhas, calçadas e acessos internos ficam de fora
CLASSES = ["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "living_street"]
COD = {c: min(i, 6) for i, c in enumerate(CLASSES)}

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
    t = pq.ParquetFile(Remoto(B + key, int(tam))).read_row_groups(grupos, columns=["bbox", "subtype", "class", "geometry"])
    sub = np.array(t.column("subtype").to_pylist(), dtype=object); cls = np.array(t.column("class").to_pylist(), dtype=object)
    ok = (sub == "road") & np.isin(cls, CLASSES)
    bb = t.column("bbox").combine_chunks()
    f = lambda n: bb.field(n).to_numpy(zero_copy_only=False)
    cx, cy = (f("xmin") + f("xmax")) / 2, (f("ymin") + f("ymax")) / 2
    geo = t.column("geometry")
    res = []
    for id_, la, lo, r in LUGARES:
        m = np.flatnonzero(ok & (np.abs(cx - lo) < r) & (np.abs(cy - la) < r))
        if not len(m): continue
        linhas = shapely.simplify(shapely.from_wkb(np.array(geo.take(m).to_pylist(), dtype=object)), 1.5e-5)
        vias = []
        for c, ln in zip(cls[m], linhas):
            if ln is None or ln.geom_type != "LineString": continue
            xy = np.asarray(ln.coords)
            d = np.round((xy - (lo, la)) * 1e5).astype(np.int64)
            vias.append((COD[c], np.clip(d, -32768, 32767)))
        res.append((id_, vias))
    return res

if __name__ == "__main__":
    with cf.ThreadPoolExecutor(24) as ex: hits = [x for x in ex.map(varre, chaves()) if x[2]]
    print("row groups:", sum(len(h) for _, _, h in hits), file=sys.stderr, flush=True)
    acc = {}
    with cf.ThreadPoolExecutor(12) as ex:
        for q, res in enumerate(ex.map(extrai, hits)):
            for id_, vias in res: acc.setdefault(id_, []).extend(vias)
            print(q, file=sys.stderr, end=" ", flush=True)
    for id_, vias in acc.items():
        vias.sort(key=lambda v: v[0])  # vias grandes primeiro
        partes = []
        for c, d in vias:
            partes.append(np.array([c, len(d)], dtype=np.int64)); partes.append(d.reshape(-1))
        np.concatenate(partes).astype("<i2").tofile(f"{saida}/{id_}.bin")
        print(id_, len(vias), file=sys.stderr)
    json.dump({"fonte": "Overture Maps Foundation, transportation 2026-11-18.0 (ODbL; inclui © colaboradores do OpenStreetMap)",
               "formato": "Int16 little-endian; por via: classe, n, depois n pares dx dy em 1e-5 grau a partir do centro do lugar",
               "classes": ["via expressa", "tronco", "primária", "secundária", "terciária", "sem classe", "local"]},
              open(f"{saida}/LEIAME.json", "w"), ensure_ascii=False, indent=1)
