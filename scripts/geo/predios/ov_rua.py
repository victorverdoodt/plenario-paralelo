# Nível "rua" com os prédios de verdade: TODOS os prédios do centro de cada capital e cidade grande, cada um com o
# retângulo orientado do contorno real (comprimento, largura e direção) e a altura do Overture (ou andares x 3 m).
# Antes o nível rua guardava só os maiores prédios, como caixas quadradas do tamanho do envelope.
# Sai um arquivo binário por lugar em predios/r/<id>.bin (Int16 little-endian, 6 por prédio, na ordem de "colunas"
# abaixo; mais perto do centro primeiro), que o site só baixa quando a câmera chega bem perto. O centro é o do
# arquivo do lugar em predios/ (capital) ou predios/m/ (cidade). Em binário fica ~2,5x menor que em JSON.
# Rodar: python ov_rua.py capitais.json cidades100k.json ../../../web/public/predios/r
#   capitais.json: [[uf, nome, lat, lon], ...]; cidades100k.json: [[uf, nome, lat, lon, pop, codigo_ibge], ...]
import json, math, sys, os, concurrent.futures as cf, numpy as np
import pyarrow.parquet as pq, shapely
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from ov_scan_lib import Remoto, B, chaves

caps = json.load(open(sys.argv[1])); cids = json.load(open(sys.argv[2])); saida = sys.argv[3]
os.makedirs(saida, exist_ok=True)
# (id, lat, lon, raio em graus): capitais com ~1,6 km de raio, as outras com ~1,1 km
LUGARES = [(c[0], c[2], c[3], 0.015) for c in caps] + [(c[5], c[2], c[3], 0.01) for c in cids]
MAX = 20000  # teto por lugar (os mais perto do centro), para o celular aguentar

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
    t = pq.ParquetFile(Remoto(B + key, int(tam))).read_row_groups(grupos, columns=["bbox", "geometry", "height", "num_floors"])
    bb = t.column("bbox").combine_chunks()
    f = lambda n: bb.field(n).to_numpy(zero_copy_only=False)
    cx, cy = (f("xmin") + f("xmax")) / 2, (f("ymin") + f("ymax")) / 2
    h = t.column("height").to_numpy(zero_copy_only=False).astype(float)
    nf = t.column("num_floors").to_numpy(zero_copy_only=False).astype(float)
    alt = np.where(np.isnan(h), nf * 3.0, h)
    geo = t.column("geometry")
    res = []
    for id_, la, lo, r in LUGARES:
        m = np.flatnonzero((np.abs(cx - lo) < r) & (np.abs(cy - la) < r))
        if not len(m): continue
        polis = shapely.from_wkb(np.array(geo.take(m).to_pylist(), dtype=object))
        res.append((id_, la, lo, cx[m] - lo, cy[m] - la, polis, alt[m]))
    return res

def retangulos(la, dx, dy, polis, alt):
    """Para cada polígono: [dx 1e-5 grau, dy 1e-5 grau, comprimento m, largura m, ângulo em graus, altura m]."""
    kx, ky = 111320 * math.cos(math.radians(la)), 110540
    env = shapely.oriented_envelope(polis)
    out = []
    for q, e in enumerate(env):
        cs = np.asarray(e.exterior.coords) if e.geom_type == "Polygon" else None
        if cs is None or len(cs) < 4: continue
        v1 = (cs[1] - cs[0]) * (kx, ky); v2 = (cs[2] - cs[1]) * (kx, ky)
        c, l = np.hypot(*v1), np.hypot(*v2)
        if c < l: v1, c, l = v2, l, c
        if c < 2 or l < 2: continue
        ang = math.degrees(math.atan2(v1[1], v1[0])) % 180
        out.append([int(round(dx[q] * 1e5)), int(round(dy[q] * 1e5)), int(round(c)), int(round(l)), int(round(ang)),
                    0 if np.isnan(alt[q]) else int(round(alt[q]))])
    return out

if __name__ == "__main__":
    with cf.ThreadPoolExecutor(24) as ex: hits = [x for x in ex.map(varre, chaves()) if x[2]]
    print("row groups:", sum(len(h) for _, _, h in hits), file=sys.stderr, flush=True)
    acc = {}
    with cf.ThreadPoolExecutor(12) as ex:
        for q, res in enumerate(ex.map(extrai, hits)):
            for id_, la, lo, dx, dy, polis, alt in res:
                acc.setdefault(id_, (la, lo, []))[2].extend(retangulos(la, dx, dy, polis, alt))
            print(q, file=sys.stderr, end=" ", flush=True)
    COLUNAS = ["dx_1e5_grau", "dy_1e5_grau", "comprimento_m", "largura_m", "angulo_graus", "altura_m"]
    for id_, (la, lo, pr) in acc.items():
        pr.sort(key=lambda p: p[0] ** 2 + p[1] ** 2)
        a = np.clip(np.array(pr[:MAX], dtype=np.int64).reshape(-1, 6), -32768, 32767).astype("<i2")
        a.tofile(f"{saida}/{id_}.bin")
        print(id_, len(pr), file=sys.stderr)
    json.dump({"fonte": "Overture Maps Foundation, buildings 2026-11-18.0 (ODbL; inclui © colaboradores do OpenStreetMap, Microsoft e Google)",
               "formato": "Int16 little-endian, 6 valores por prédio", "colunas": COLUNAS, "max_por_lugar": MAX},
              open(f"{saida}/LEIAME.json", "w"), ensure_ascii=False, indent=1)
